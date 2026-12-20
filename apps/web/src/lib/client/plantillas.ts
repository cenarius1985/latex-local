/* Lo que la pantalla de Plantillas calcula en el navegador (PRD 00-25, RF-E3-22).
   Puro: sin React ni SweetAlert2, para poder probarlo aparte. */

export interface Diagnostico {
  file?: string;
  line?: number;
  message: string;
  severity: 'error' | 'warning';
}

/* Respuesta del motor a `POST …/plantillas/{id}/preview`. */
export interface ResultadoVistaPrevia {
  success: boolean;
  vista_previa: boolean;
  log: string;
  diagnostics?: Diagnostico[];
}

const LARGO_MENSAJE = 160;

/** Por qué no compila, en un texto legible: hasta tres errores con su archivo y
    línea, cada mensaje una sola vez. Si el motor no llegó a identificarlos, la
    cola del registro; nunca un aviso vacío. */
export function resumenDelFallo(resultado: Pick<ResultadoVistaPrevia, 'log' | 'diagnostics'>): string {
  const vistos = new Set<string>();
  const errores: string[] = [];
  for (const diagnostico of resultado.diagnostics ?? []) {
    const mensaje = diagnostico.message ?? '';
    if (diagnostico.severity !== 'error' || !mensaje || vistos.has(mensaje)) continue;
    vistos.add(mensaje);
    const texto = mensaje.length > LARGO_MENSAJE ? `${mensaje.slice(0, LARGO_MENSAJE - 1)}…` : mensaje;
    errores.push(diagnostico.file ? `${texto} (${diagnostico.file}${diagnostico.line ? `:${diagnostico.line}` : ''})` : texto);
    if (errores.length === 3) break;
  }
  if (errores.length) return errores.join(' · ');
  return resultado.log.trim().slice(-300) || 'El motor no entregó detalles del error.';
}

/** Nombre de proyecto sugerido a partir del de una plantilla: minúsculas, sin
    acentos ni espacios, porque es también el nombre de su carpeta. */
export function nombreDeProyectoSugerido(nombre: string): string {
  const base = nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return base || 'proyecto';
}
