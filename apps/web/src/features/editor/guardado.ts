/* Lógica del guardado de archivos, separada del editor para poder probarla:
   interpreta la respuesta del motor, actualiza el estado de los documentos y
   mantiene un solo guardado en vuelo por archivo. */

export interface DocAbierto {
  contenido: string;
  revision: string;
  sucio: boolean;
}

/* Lo que deja un intento de guardado. En un conflicto se devuelve lo que hay
   en disco para que el editor lo muestre: nunca se sobrescribe solo. */
export type ResultadoGuardado =
  | { estado: 'guardado'; revision: string }
  | { estado: 'conflicto'; contenido: string; revision: string }
  | { estado: 'error'; mensaje: string };

export interface EstadoEnDisco {
  content: string;
  revision: string;
}

const mensajeDe = (error: unknown) => (error instanceof Error && error.message ? error.message : 'No se pudo guardar');

/* Convierte la petición PUT en un resultado. Ante un 409 consulta el estado
   en disco con `enDisco`; un fallo de red o del motor queda como error. */
export async function interpretarGuardado(
  peticion: Promise<Response>,
  enDisco: () => Promise<EstadoEnDisco>
): Promise<ResultadoGuardado> {
  try {
    const respuesta = await peticion;
    if (respuesta.status === 409) {
      const estado = await enDisco();
      return { estado: 'conflicto', contenido: estado.content, revision: estado.revision };
    }
    const cuerpo = await respuesta.json().catch(() => ({}));
    if (!respuesta.ok) return { estado: 'error', mensaje: String(cuerpo.detail ?? respuesta.status) };
    // Sin revisión nueva el archivo quedaría marcado como guardado sin poder
    // volver a guardarse: es un fallo, no un éxito.
    if (typeof cuerpo.revision !== 'string') return { estado: 'error', mensaje: 'El motor no devolvió la revisión del archivo guardado.' };
    return { estado: 'guardado', revision: cuerpo.revision };
  } catch (error) {
    return { estado: 'error', mensaje: mensajeDe(error) };
  }
}

/* Aplica un guardado correcto al registro de documentos. Si se siguió
   escribiendo mientras viajaba la petición, el texto nuevo no se toca: queda
   pendiente (sigue sucio) y solo avanza la revisión con la que se guardará. */
export function aplicarGuardado(
  docs: Record<string, DocAbierto>,
  ruta: string,
  contenidoEnviado: string,
  revision: string
): Record<string, DocAbierto> {
  const doc = docs[ruta];
  if (doc && doc.contenido !== contenidoEnviado) return { ...docs, [ruta]: { ...doc, revision } };
  return { ...docs, [ruta]: { contenido: contenidoEnviado, revision, sucio: false } };
}

interface GuardadoEnCurso {
  contenido: string;
  revision: string;
  promesa: Promise<ResultadoGuardado>;
}

export type ColaDeGuardado = Map<string, GuardadoEnCurso>;

export type EnviarGuardado = (ruta: string, contenido: string, revision: string) => Promise<ResultadoGuardado>;

/* Un guardado en vuelo por archivo. Dos peticiones con la misma revisión
   chocarían en el motor (409): el guardado automático y un Ctrl+S casi
   simultáneos comparten resultado, y si el texto cambió entre ambos, el
   segundo espera y usa la revisión que deje el primero. */
export function encolarGuardado(
  cola: ColaDeGuardado,
  ruta: string,
  contenido: string,
  revision: string,
  enviar: EnviarGuardado
): Promise<ResultadoGuardado> {
  const anterior = cola.get(ruta);
  if (anterior && anterior.contenido === contenido && anterior.revision === revision) return anterior.promesa;
  const entrada = { contenido, revision } as GuardadoEnCurso;
  entrada.promesa = (async (): Promise<ResultadoGuardado> => {
    let revisionFinal = revision;
    if (anterior) {
      const previo = await anterior.promesa;
      if (previo.estado === 'guardado') revisionFinal = previo.revision;
    }
    try {
      return await enviar(ruta, contenido, revisionFinal);
    } catch (error) {
      return { estado: 'error', mensaje: mensajeDe(error) };
    }
  })().finally(() => {
    if (cola.get(ruta) === entrada) cola.delete(ruta);
  });
  cola.set(ruta, entrada);
  return entrada.promesa;
}
