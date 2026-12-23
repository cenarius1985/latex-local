'use client';
import { useIdioma } from '@/i18n/Idioma';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, subirArchivo, subirArchivoA } from '@/lib/client/api';
import { descartado, rutaDentroDeCarpeta } from '@/lib/client/cargar';
import { avisoError } from '@/lib/client/avisos';
import SelectorPerfil from './SelectorPerfil';
import { PERFIL_DEFECTO, PerfilConvencion } from '@/lib/perfiles';
import type { PlanOrden } from '@/lib/tipos-orden';

/* Diálogo de «Nuevo proyecto» con los tres caminos del PRD 24: desde una
   plantilla (como siempre), cargar un proyecto existente (ZIP, carpeta del
   equipo o carpeta del servidor) y migrar y ordenar. La fuente solo se lee:
   los archivos quedan primero en la zona de espera del motor y el proyecto
   se crea cuando la persona confirma, ya con el archivo principal elegido. */

interface Analisis {
  token: string;
  origen: string;
  desdoblada?: boolean;
  archivos: string[];
  excluidos: { ruta: string; motivo: string }[];
  candidatos: string[];
  principal: string;
  motor: string;
  rutas: string[];
}

interface InformeCarga {
  origen?: string;
  archivo_principal?: string;
  motor?: string;
  archivos?: number;
  excluidos?: { ruta: string; motivo: string }[];
  candidatos?: string[];
  compilacion?: { success: boolean; paginas?: number; duracion?: number; diagnostics?: unknown[]; log?: string };
  compilacion_origen?: { success: boolean; paginas?: number; log?: string };
  paginas_distintas?: number[];
  motivo?: string;
  tipo?: string;
}

type Camino = 'plantilla' | 'existente' | 'migrar';

const ESTILO_ENTRADA =
  'mb-3 h-11 w-full rounded-xl border bg-white/0 p-3 text-sm text-navy-700 outline-none dark:bg-white/5 dark:text-white';
const ESTILO_ETIQUETA = 'mb-2 block text-sm font-medium text-navy-700 dark:text-white';

export default function CargarProyecto({ abierto, cerrar, alTerminar }: { abierto: boolean; cerrar: () => void; alTerminar: () => void }) {
  const { tr } = useIdioma();
  const [camino, setCamino] = useState<Camino>('plantilla');
  const [origen, setOrigen] = useState<'zip' | 'equipo' | 'servidor'>('zip');
  const [paso, setPaso] = useState<'origen' | 'subiendo' | 'elegir' | 'plan' | 'resultado'>('origen');
  const [analisis, setAnalisis] = useState<Analisis | null>(null);
  const [principal, setPrincipal] = useState('');
  const [motor, setMotor] = useState('pdflatex');
  const [rutas, setRutas] = useState<string[]>([]);
  const [nombreCarga, setNombreCarga] = useState('');
  const [resultado, setResultado] = useState<InformeCarga | null>(null);
  const [nombreResultado, setNombreResultado] = useState('');
  const [progreso, setProgreso] = useState('');
  const [candidatosServidor, setCandidatosServidor] = useState<string[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // El tercer camino del PRD 24 dentro del paso de carga: casilla «Migrar y
  // ordenar», con vista previa del plan antes de aplicar (RF-E8-15).
  const [migrar, setMigrar] = useState(false);
  const [plan, setPlan] = useState<PlanOrden | null>(null);
  const [incluirSinUso, setIncluirSinUso] = useState<string[]>([]);
  const [falloMigracion, setFalloMigracion] = useState<InformeCarga | null>(null);
  const [perfilTabla, setPerfilTabla] = useState<PerfilConvencion>({ ...PERFIL_DEFECTO });
  const entradaZip = useRef<HTMLInputElement>(null);
  const entradaCarpeta = useRef<HTMLInputElement>(null);
  const router = useRouter();

  function limpiar() {
    setCamino('plantilla');
    setOrigen('zip');
    setPaso('origen');
    setMigrar(false);
    setPlan(null);
    setIncluirSinUso([]);
    setFalloMigracion(null);
    setAnalisis(null);
    setPrincipal('');
    setMotor('pdflatex');
    setRutas([]);
    setResultado(null);
    setNombreResultado('');
    setCandidatosServidor([]);
    setError(null);
  }

  function cerrarTodo() {
    limpiar();
    cerrar();
    alTerminar();
  }

  async function descartarZona(token: string) {
    await api(`/api/motor/cargar/${encodeURIComponent(token)}`, { method: 'DELETE', body: '{}' }).catch(() => undefined);
  }

  /* --- ZIP: una sola petición llega con todo y se analiza --- */
  async function cargarZip(archivo: File) {
    setOcupado(true);
    setError(null);
    setPaso('subiendo');
    setProgreso(tr("Subiendo el ZIP…"));
    try {
      const llegada = await subirArchivo<{ token: string; archivos: string[]; excluidos: { ruta: string; motivo: string }[]; desdoblada: boolean }>(
        '/api/motor/cargar/zip',
        archivo
      );
      const visto = await api<Analisis>(
        `/api/motor/cargar/${encodeURIComponent(llegada.token)}/analizar?origen=${encodeURIComponent('ZIP')}&desdoblada=${llegada.desdoblada}`,
        { method: 'POST', body: '{}' }
      );
      presentar(visto, archivo.name.replace(/\.zip$/i, ''));
    } catch (error_) {
      fallo(error_, tr("La carga del ZIP falló"));
    } finally {
      setOcupado(false);
    }
  }

  /* --- Carpeta del equipo: un archivo por petición, como en el árbol del editor --- */
  async function cargarCarpeta(lista: FileList) {
    const archivos = Array.from(lista).filter((f) => {
      const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
      return !descartado(rel) && Boolean(rutaDentroDeCarpeta(rel));
    });
    if (archivos.length === 0) {
      setError(tr("Esa carpeta no trae archivos que se puedan cargar (ocultos y generados se dejan fuera)."));
      return;
    }
    setOcupado(true);
    setError(null);
    setPaso('subiendo');
    try {
      const { token } = await api<{ token: string }>('/api/motor/cargar/iniciar', { method: 'POST', body: '{}' });
      for (let i = 0; i < archivos.length; i += 1) {
        const f = archivos[i];
        const rel = rutaDentroDeCarpeta((f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name);
        setProgreso(tr("Subiendo {0} de {1}: {2}", i + 1, archivos.length, rel));
        await subirArchivoA(`/api/motor/cargar/${encodeURIComponent(token)}/archivo`, f, rel);
      }
      const visto = await api<Analisis>(`/api/motor/cargar/${encodeURIComponent(token)}/analizar`, { method: 'POST', body: '{}' });
      const raizRelativa = archivos[0].webkitRelativePath?.split('/')[0] ?? '';
      presentar(visto, raizRelativa);
    } catch (error_) {
      fallo(error_, tr("La carga de la carpeta falló"));
    } finally {
      setOcupado(false);
    }
  }

  function presentar(visto: Analisis, nombrePropuesto: string) {
    if (visto.archivos.length === 0) {
      void descartarZona(visto.token);
      setError(tr("No hay archivos que cargar: todo el contenido se dejó fuera (generados, respaldos u ocultos)."));
      setPaso('origen');
      return;
    }
    const limpio = nombrePropuesto.replace(/[^\w\- ]/g, '').trim().replace(/\s+/g, '-');
    setNombreCarga(nombreCarga || limpio || 'proyecto-cargado');
    setAnalisis(visto);
    setPrincipal(visto.principal || visto.candidatos[0] || 'main.tex');
    setMotor(visto.motor);
    setRutas(visto.rutas);
    setPaso('elegir');
  }

  function fallo(error_: unknown, titulo: string) {
    setError(error_ instanceof Error ? error_.message : tr("Error inesperado"));
    avisoError(titulo, error_ instanceof Error ? error_.message : tr("Error inesperado"));
    setPaso('origen');
  }

  async function confirmarCarga() {
    if (!analisis) return;
    setOcupado(true);
    setError(null);
    try {
      const nombre = nombreCarga.trim() || 'proyecto-cargado';
      const respuesta = await api<{ ok: boolean; nombre: string; informe: InformeCarga }>('/api/proyectos', {
        method: 'POST',
        body: JSON.stringify({
          accion: 'cargar',
          nombre,
          token: analisis.token,
          main_file: principal,
          motor,
          rutas,
        }),
      });
      setNombreResultado(respuesta.nombre);
      setResultado(respuesta.informe ?? {});
      setPaso('resultado');
    } catch (error_) {
      setError(error_ instanceof Error ? error_.message : tr("La carga falló"));
    } finally {
      setOcupado(false);
    }
  }

  /* --- Vista previa y aplicación de la migración (PRD 24, etapa 3) --- */
  async function verPlan(incluir: string[] = incluirSinUso) {
    if (!analisis) return;
    setOcupado(true);
    setError(null);
    try {
      const visto = await api<PlanOrden>(`/api/motor/cargar/${encodeURIComponent(analisis.token)}/ordenar/vista`, { method: 'POST', body: JSON.stringify({ main_file: principal, incluir_sin_uso: incluir, perfil: perfilTabla }) });
      setPlan(visto);
      setIncluirSinUso(incluir);
      setPaso('plan');
    } catch (error_) {
      setError(error_ instanceof Error ? error_.message : tr("La vista previa falló"));
    } finally {
      setOcupado(false);
    }
  }

  async function migrarAhora() {
    if (!analisis || !plan) return;
    setOcupado(true);
    setError(null);
    try {
      const nombre = nombreCarga.trim() || 'proyecto-ordenado';
      const respuesta = await api<{ name: string; informe: InformeCarga }>(`/api/motor/cargar/${encodeURIComponent(analisis.token)}/ordenar`, { method: 'POST', body: JSON.stringify({ main_file: principal, nombre, engine: motor, incluir_sin_uso: incluirSinUso, perfil: perfilTabla }) });
      // La migración nace en el motor: se registra para asistente/tablero/git.
      await api('/api/proyectos', { method: 'POST', body: JSON.stringify({
        accion: 'registrar', nombre: respuesta.name,
        archivo_principal: respuesta.informe.archivo_principal, motor: respuesta.informe.motor,
      }) }).catch(() => undefined);
      setNombreResultado(respuesta.name);
      setResultado(respuesta.informe ?? {});
      setPaso('resultado');
    } catch (error_) {
      const fallo_ = error_ as Error & { informe?: InformeCarga };
      if (fallo_.informe) {
        // La compuerta no pasó: no se creó nada y la zona sigue viva para
        // «Cargar sin ordenar» (RF-E8-08).
        setFalloMigracion(fallo_.informe);
        setError(fallo_.message);
      } else {
        setError(fallo_.message);
      }
    } finally {
      setOcupado(false);
    }
  }

  /* --- Carpeta del servidor: vincular tal cual o copiar a un proyecto nuevo --- */
  async function cargarServidor(datos: FormData) {
    setOcupado(true);
    setError(null);
    setCandidatosServidor([]);
    try {
      const carpeta = String(datos.get('carpeta') ?? '').trim();
      const modo = String(datos.get('modo') ?? 'vincular');
      const elegido = String(datos.get('principal_servidor') ?? '');
      const cuerpo: Record<string, unknown> =
        modo === 'copiar'
          ? { accion: 'copiar', carpeta, nombre: String(datos.get('nombre') ?? ''), main_file: elegido, motor }
          : { accion: 'vincular', carpeta, main_file: elegido, motor };
      const respuesta = await api<{ ok: boolean; nombre: string; informe?: InformeCarga }>('/api/proyectos', {
        method: 'POST',
        body: JSON.stringify(cuerpo),
      });
      setNombreResultado(respuesta.nombre);
      setResultado(respuesta.informe ?? {});
      setPaso('resultado');
    } catch (error_) {
      const fallo_ = error_ as Error & { candidatos?: string[] };
      if (Array.isArray(fallo_.candidatos) && fallo_.candidatos.length > 0) {
        setCandidatosServidor(fallo_.candidatos);
        setError(tr("Hay varios candidatos a archivo principal: elige cuál es el de este proyecto."));
      } else {
        setError(fallo_.message);
      }
    } finally {
      setOcupado(false);
    }
  }

  async function crearDePlantilla(datos: FormData) {
    setOcupado(true);
    setError(null);
    try {
      const respuesta = await api<{ ok: boolean; nombre: string }>('/api/proyectos', {
        method: 'POST',
        body: JSON.stringify({
          accion: 'crear',
          nombre: String(datos.get('nombre')),
          plantilla: String(datos.get('plantilla')),
        }),
      });
      cerrarTodo();
      router.push(`/proyectos/${encodeURIComponent(respuesta.nombre)}/editor`);
    } catch (error_) {
      setError(error_ instanceof Error ? error_.message : tr("No se pudo crear el proyecto"));
      setOcupado(false);
    }
  }

  if (!abierto) return null;
  const exito = resultado?.compilacion?.success;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4" onClick={(e) => e.target === e.currentTarget && cerrarTodo()}>
      <div className="my-8 w-full max-w-2xl rounded-2xl bg-white p-6 shadow-2xl dark:!bg-navy-700">
        <h3 className="mb-4 text-xl font-bold text-navy-700 dark:text-white">{tr("Nuevo proyecto")}</h3>

        {paso !== 'resultado' ? (
          <div className="mb-4 flex flex-wrap gap-2">
            {(
              [
                ['plantilla', tr("Desde una plantilla")],
                ['existente', tr("Cargar un proyecto existente")],
                ['migrar', tr("Migrar y ordenar")],
              ] as [Camino, string][]
            ).map(([valor, texto]) => (
              <button
                key={valor}
                onClick={() => {
                  setCamino(valor);
                  setError(null);
                  setPaso('origen');
                }}
                className={`rounded-xl px-3 py-1.5 text-sm font-medium transition ${
                  camino === valor
                    ? 'bg-brand-500 text-white'
                    : 'border border-gray-300 text-navy-700 hover:bg-gray-100 dark:border-white/20 dark:text-white dark:hover:bg-white/10'
                }`}
              >
                {texto}
              </button>
            ))}
          </div>
        ) : null}

        {error ? <p className="mb-3 rounded-lg bg-error-100 px-3 py-2 text-sm text-error-600" role="alert">{error}</p> : null}

        {camino === 'plantilla' && paso !== 'resultado' ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              crearDePlantilla(new FormData(e.currentTarget));
            }}
          >
            <label className={ESTILO_ETIQUETA}>{tr("Nombre")}</label>
            <input name="nombre" required className={ESTILO_ENTRADA} placeholder={tr("MiTesis")} />
            <label className={ESTILO_ETIQUETA}>{tr("Plantilla")}</label>
            <select name="plantilla" className="mb-4 h-11 w-full rounded-xl border bg-white p-3 text-sm text-navy-700 outline-none dark:bg-navy-800 dark:text-white">
              <option value="basic">{tr("Básico")}</option>
              <option value="article">{tr("Artículo")}</option>
              <option value="beamer">{tr("Presentación (beamer)")}</option>
              <option value="blank">{tr("Vacío")}</option>
            </select>
            <Acciones onCancel={cerrarTodo} ocupado={ocupado} texto={tr("Crear")} />
          </form>
        ) : null}

        {camino === 'existente' && paso === 'origen' ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              cargarServidor(new FormData(e.currentTarget));
            }}
          >
            <label className={ESTILO_ETIQUETA}>{tr("Origen")}</label>
            <div className="mb-3 flex flex-wrap gap-2">
              {(
                [
                  ['zip', tr("Un ZIP")],
                  ['equipo', tr("Carpeta de mi equipo")],
                  ['servidor', tr("Carpeta del servidor")],
                ] as ['zip' | 'equipo' | 'servidor', string][]
              ).map(([valor, texto]) => (
                <button
                  type="button"
                  key={valor}
                  onClick={() => setOrigen(valor)}
                  className={`rounded-xl px-3 py-1.5 text-sm font-medium transition ${
                    origen === valor
                      ? 'bg-brand-500 text-white'
                      : 'border border-gray-300 text-navy-700 hover:bg-gray-100 dark:border-white/20 dark:text-white dark:hover:bg-white/10'
                  }`}
                >
                  {texto}
                </button>
              ))}
            </div>

            {origen === 'zip' ? (
              <p className="mb-3 text-xs text-gray-600 dark:text-gray-400">
                {tr("Se valida todo antes de escribir nada; los generados, respaldos y ocultos se dejan fuera y quedan anotados.")}
              </p>
            ) : null}
            {origen === 'equipo' ? (
              <p className="mb-3 text-xs text-gray-600 dark:text-gray-400">
                {tr("Se sube conservando las subcarpetas; la carpeta de tu equipo no se modifica.")}
              </p>
            ) : null}
            {origen === 'servidor' ? (
              <>
                <label className={ESTILO_ETIQUETA}>{tr("Carpeta dentro de projects/")}</label>
                <input name="carpeta" required className={ESTILO_ENTRADA} placeholder={tr("MiTesis")} />
                <p className="mb-3 text-xs text-gray-600 dark:text-gray-400">
                  {tr("Ruta relativa a la carpeta montada. Con «copiar» nace un proyecto nuevo y la carpeta queda intacta; con «vincular» se usa tal cual está.")}
                </p>
                <div className="mb-3 flex gap-4 text-sm text-navy-700 dark:text-white">
                  <label className="flex items-center gap-2">
                    <input type="radio" name="modo" value="vincular" defaultChecked /> {tr("Vincular")}
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="radio" name="modo" value="copiar" /> {tr("Copiar a un proyecto nuevo")}
                  </label>
                </div>
                <label className={ESTILO_ETIQUETA}>{tr("Nombre del proyecto nuevo (al copiar)")}</label>
                <input name="nombre" className={ESTILO_ENTRADA} placeholder={tr("MiTesis-ordenado")} />
                {candidatosServidor.length > 0 ? (
                  <>
                    <label className={ESTILO_ETIQUETA}>{tr("Archivo principal (")}{candidatosServidor.length} {tr("candidatos)")}</label>
                    <select name="principal_servidor" className="mb-3 h-11 w-full rounded-xl border bg-white p-3 text-sm text-navy-700 outline-none dark:bg-navy-800 dark:text-white">
                      {candidatosServidor.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </>
                ) : null}
              </>
            ) : null}
            <Acciones onCancel={cerrarTodo} ocupado={ocupado} texto={tr("Continuar")} />
            {origen === 'zip' ? (
              <input
                ref={entradaZip}
                type="file"
                accept=".zip"
                hidden
                onChange={(e) => {
                  const archivo = e.target.files?.[0];
                  if (archivo && !ocupado) void cargarZip(archivo);
                  e.target.value = '';
                }}
              />
            ) : null}
            {origen === 'equipo' ? (
              <input
                ref={entradaCarpeta}
                type="file"
                hidden
                multiple
                webkitdirectory=""
                onChange={(e) => {
                  const lista = e.target.files;
                  if (lista && lista.length > 0 && !ocupado) void cargarCarpeta(lista);
                  e.target.value = '';
                }}
              />
            ) : null}
            {origen !== 'servidor' ? (
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={ocupado}
                  onClick={() => (origen === 'zip' ? entradaZip.current?.click() : entradaCarpeta.current?.click())}
                  className="rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-60"
                >
                  {origen === 'zip' ? tr("Elegir ZIP…") : tr("Elegir carpeta…")}
                </button>
              </div>
            ) : null}
          </form>
        ) : null}

        {paso === 'subiendo' && progreso ? (
          <p className="mb-3 text-sm text-gray-600 dark:text-gray-400">{progreso}</p>
        ) : null}

        {camino === 'existente' && paso === 'elegir' && analisis ? (
          <div>
            <p className="mb-3 text-sm text-gray-600 dark:text-gray-400">
              {analisis.archivos.length} {tr("archivos en la zona de espera")}
              {analisis.desdoblada ? tr(" (la carpeta contenedora del ZIP se desdobló)") : ''} · {analisis.excluidos.length} {tr("dejados fuera (generados, respaldos u ocultos).")}
            </p>
            <label className={ESTILO_ETIQUETA}>{tr("Nombre del proyecto")}</label>
            <input
              value={nombreCarga}
              onChange={(e) => setNombreCarga(e.target.value)}
              required
              className={ESTILO_ENTRADA}
              placeholder={tr("mi-articulo")}
            />
            <label className={ESTILO_ETIQUETA}>
              {tr("Archivo principal")} {analisis.candidatos.length > 1 ? `(${analisis.candidatos.length} candidatos)` : ''}
            </label>
            <select
              value={principal}
              onChange={(e) => setPrincipal(e.target.value)}
              className="mb-3 h-11 w-full rounded-xl border bg-white p-3 text-sm text-navy-700 outline-none dark:bg-navy-800 dark:text-white"
            >
              {(analisis.candidatos.length > 0 ? analisis.candidatos : ['main.tex']).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <label className={ESTILO_ETIQUETA}>{tr("Motor")}</label>
            <select
              value={motor}
              onChange={(e) => setMotor(e.target.value)}
              className="mb-3 h-11 w-full rounded-xl border bg-white p-3 text-sm text-navy-700 outline-none dark:bg-navy-800 dark:text-white"
            >
              {['pdflatex', 'xelatex', 'lualatex', 'latex-dvips'].map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            {rutas.length > 0 ? (
              <p className="mb-3 text-xs text-gray-600 dark:text-gray-400">{tr("Rutas de búsqueda propuestas:")} {rutas.join(', ')}</p>
            ) : null}
            {analisis.excluidos.length > 0 ? (
              <details className="mb-3 text-sm text-gray-600 dark:text-gray-400">
                <summary className="cursor-pointer">{tr("Dejados fuera (")}{analisis.excluidos.length})</summary>
                <ul className="ml-4 mt-2 max-h-40 list-disc overflow-y-auto text-xs">
                  {analisis.excluidos.map((e) => (
                    <li key={e.ruta}>
                      <code>{e.ruta}</code> — {e.motivo}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
            <label className="mb-3 flex items-center gap-2 text-sm text-navy-700 dark:text-white">
              <input type="checkbox" checked={migrar} onChange={(e) => setMigrar(e.target.checked)} />
              {tr("Migrar y ordenar a la convención (con vista previa y verificación por compilación)")}
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={ocupado}
                onClick={() => {
                  void descartarZona(analisis.token);
                  setPaso('origen');
                  setAnalisis(null);
                }}
                className="rounded-xl border border-gray-300 px-4 py-2.5 text-sm text-navy-700 dark:border-white/20 dark:text-white"
              >
                {tr("Cancelar")}
              </button>
              <button
                type="button"
                disabled={ocupado}
                onClick={() => (migrar ? void verPlan() : void confirmarCarga())}
                className="rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-60"
              >
                {ocupado ? tr("Trabajando…") : migrar ? tr("Vista previa de la migración") : tr("Cargar proyecto")}
              </button>
            </div>
          </div>
        ) : null}

        {camino === 'existente' && paso === 'plan' && plan && analisis ? (
          <div>
            {plan.ya_ordenado ? (
              <p className="mb-3 text-sm text-navy-700 dark:text-white">
                {tr("El proyecto ya sigue la convención: no hay nada que cambiar (CP-E8-28).")}
              </p>
            ) : (
              <p className="mb-2 text-sm font-medium text-navy-700 dark:text-white">
                {tr("Se mueven")} {plan.movimientos.length} {tr("archivos · Se renombran")} {plan.movimientos.filter((m) => m.renombrado).length} {tr("· Se reescriben")} {plan.reescrituras.length} {tr("referencias · Dejan fuera")} {plan.sin_uso.reduce((n, s) => n + s.archivos.length, 0)} {tr("· Sin resolver")} {plan.no_resueltas.length} {tr("· Colisiones")} {plan.colisiones.length}
              </p>
            )}
            <details className="mb-3 text-sm text-gray-600 dark:text-gray-400" open>
              <summary className="cursor-pointer">{tr("Movimientos y cambios de nombre")}</summary>
              <ul className="ml-4 mt-2 max-h-40 list-disc overflow-y-auto text-xs">
                {plan.movimientos.slice(0, 60).map((m) => (
                  <li key={m.de}>
                    <code>{m.de}</code> → <code>{m.a}</code>
                    {m.renombrado ? ` (${m.renombrado})` : ''}
                  </li>
                ))}
              </ul>
            </details>
            {plan.reescrituras.length > 0 ? (
              <details className="mb-3 text-sm text-gray-600 dark:text-gray-400">
                <summary className="cursor-pointer">{tr("Referencias que se reescriben (")}{plan.reescrituras.length})</summary>
                <ul className="ml-4 mt-2 max-h-40 list-disc overflow-y-auto text-xs">
                  {plan.reescrituras.slice(0, 60).map((r, i) => (
                    <li key={`${r.archivo}-${r.linea}-${i}`}>
                      <code>{r.archivo}:{r.linea}</code> {r.despues}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
            {plan.no_resueltas.length > 0 ? (
              <details className="mb-3 text-sm text-gray-600 dark:text-gray-400">
                <summary className="cursor-pointer">{tr("Sin resolver (")}{plan.no_resueltas.length})</summary>
                <ul className="ml-4 mt-2 max-h-40 list-disc overflow-y-auto text-xs">
                  {plan.no_resueltas.map((n, i) => (
                    <li key={`${n.archivo}-${n.linea}-${i}`}>
                      <code>{n.archivo}:{n.linea}</code> {n.comando}{'{'}{n.ruta}{'}'}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
            <SelectorPerfil perfil={perfilTabla} alCambiar={setPerfilTabla} />
            {plan.sin_uso.length > 0 ? (
              <div className="mb-3 text-sm text-gray-600 dark:text-gray-400">
                <p className="mb-1">{tr("Se dejan fuera (el original lo conserva siempre):")}</p>
                {plan.sin_uso.map((s) => (
                  <label key={s.carpeta} className="ml-2 flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={incluirSinUso.includes(s.carpeta)}
                      onChange={(e) => {
                        const incluir = e.target.checked
                          ? [...incluirSinUso, s.carpeta]
                          : incluirSinUso.filter((c) => c !== s.carpeta);
                        setIncluirSinUso(incluir);
                        void verPlan(incluir);
                      }}
                      disabled={ocupado}
                    />
                    <code>{s.carpeta}/</code> ({s.archivos.length} {tr("archivos) — incluir en otros/")}
                  </label>
                ))}
              </div>
            ) : null}
            <p className="mb-3 text-xs text-gray-500 dark:text-white/60">
              {tr("Al confirmar se compilan el original (en una copia temporal) y el resultado con el mismo motor y se comparan página a página. El original no se modifica: el resultado es un proyecto nuevo.")}
            </p>
            {falloMigracion ? (
              <div className="mb-3 rounded-lg bg-error-100 px-3 py-2 text-sm text-error-600" role="alert">
                <p className="font-medium">{falloMigracion.motivo ?? error}</p>
                {falloMigracion.compilacion?.log ? (
                  <pre className="mt-2 max-h-32 overflow-auto text-xs">{falloMigracion.compilacion.log.slice(-800)}</pre>
                ) : null}
              </div>
            ) : null}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={ocupado}
                onClick={() => {
                  void descartarZona(analisis.token);
                  setPaso('origen');
                  setAnalisis(null);
                  setPlan(null);
                }}
                className="rounded-xl border border-gray-300 px-4 py-2.5 text-sm text-navy-700 dark:border-white/20 dark:text-white"
              >
                {tr("Cancelar")}
              </button>
              <button
                type="button"
                disabled={ocupado}
                onClick={() => void confirmarCarga()}
                className="rounded-xl border border-gray-300 px-4 py-2.5 text-sm text-navy-700 hover:bg-gray-100 dark:border-white/20 dark:text-white dark:hover:bg-white/10"
              >
                {tr("Cargar sin ordenar")}
              </button>
              <button
                type="button"
                disabled={ocupado || plan.ya_ordenado}
                onClick={() => void migrarAhora()}
                className="rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-60"
              >
                {ocupado ? tr("Migrando y verificando…") : tr("Migrar")}
              </button>
            </div>
          </div>
        ) : null}

        {camino === 'existente' && paso === 'resultado' && resultado ? (
          <div>
            <p className="mb-2 text-lg font-medium text-navy-700 dark:text-white">
              {resultado.tipo === 'migración'
                ? exito
                  ? tr("Migración verificada: original {0} página(s), ordenado {1} página(s)", resultado.compilacion_origen?.paginas ?? '?', resultado.compilacion?.paginas ?? '?')
                  : tr("La migración no pasó la verificación")
                : exito
                  ? tr("Compilado: {0} página(s) en {1} s", resultado.compilacion?.paginas ?? '?', resultado.compilacion?.duracion ?? '?')
                  : tr("El proyecto se cargó, pero la compilación falla")}
            </p>
            {resultado.tipo === 'migración' && (resultado.paginas_distintas?.length ?? 0) > 0 ? (
              <p className="mb-3 text-sm text-gray-600 dark:text-gray-400">
                {tr("Páginas con texto distinto del original (sin bloquear):")} {resultado.paginas_distintas?.join(', ')}
              </p>
            ) : null}
            <p className="mb-3 text-sm text-gray-600 dark:text-gray-400">
              {tr("Proyecto «")}{nombreResultado}{tr("» · principal")} <code>{resultado.archivo_principal}</code> {tr("· motor")} {resultado.motor} ·{' '}
              {resultado.archivos} {tr("archivos")}
              {resultado.excluidos && resultado.excluidos.length > 0 ? ` · ${resultado.excluidos.length} dejados fuera` : ''}{tr(". El informe quedó guardado con el proyecto.")}
            </p>
            {!exito && resultado.compilacion?.log ? (
              <pre className="mb-3 max-h-48 overflow-auto rounded-xl bg-gray-100 p-3 text-xs dark:bg-navy-800 dark:text-white/80">
                {resultado.compilacion.log.slice(-1500)}
              </pre>
            ) : null}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={cerrarTodo}
                className="rounded-xl border border-gray-300 px-4 py-2.5 text-sm text-navy-700 dark:border-white/20 dark:text-white"
              >
                {tr("Cerrar")}
              </button>
              <button
                type="button"
                onClick={() => router.push(`/proyectos/${encodeURIComponent(nombreResultado)}/editor`)}
                className="rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-medium text-white"
              >
                {tr("Abrir editor")}
              </button>
            </div>
          </div>
        ) : null}

        {camino === 'migrar' && paso !== 'resultado' ? (
          <p className="mb-3 text-sm text-gray-600 dark:text-gray-400">
            {tr("La migración con vista previa y verificación por compilación se activa al terminar las etapas 2 y 3 del PRD 24.")}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function Acciones({ onCancel, ocupado, texto }: { onCancel: () => void; ocupado: boolean; texto: string }) {
  const { tr } = useIdioma();
  return (
    <div className="flex justify-end gap-2">
      <button
        type="button"
        onClick={onCancel}
        className="rounded-xl border border-gray-300 px-4 py-2.5 text-sm text-navy-700 dark:border-white/20 dark:text-white"
      >
        {tr("Cancelar")}
      </button>
      <button type="submit" disabled={ocupado} className="rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-60">
        {ocupado ? tr("Trabajando…") : texto}
      </button>
    </div>
  );
}
