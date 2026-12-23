'use client';
import { useIdioma } from '@/i18n/Idioma';

import React, { useMemo, useRef, useState } from 'react';
import {
  MdClose,
  MdCreateNewFolder,
  MdDriveFolderUpload,
  MdFolder,
  MdFolderOpen,
  MdInsertDriveFile,
  MdMoreVert,
  MdSearch,
  MdUploadFile,
} from 'react-icons/md';
import { api, subirArchivo } from '@/lib/client/api';
import { avisoAtencion, avisoError, avisoExito, confirmarAccion, pedirTexto } from '@/lib/client/avisos';
import {
  armarArbol,
  EXTENSIONES_ADIMITIDAS,
  extensionAdmitida,
  filtrarArbol,
  MAX_ARCHIVOS_POR_SUBIDA,
  planificarSubida,
  resaltar,
  resumenDeSubida,
  rutaRelativa,
  textoDeMenciones,
  trasladarAbiertas,
  validarRutaProyecto,
  type ArchivoPorSubir,
  type Entrada,
  type ItemDeSubida,
  type Mencion,
  type Nodo,
  type NodoVisible,
} from '@/lib/client/archivos';

export type { Entrada } from '@/lib/client/archivos';

export interface Props {
  presencia?: (ruta: string) => React.ReactNode;
  proyecto: string;
  archivos: Entrada[];
  actual: string;
  mainFile: string;
  onAbrir: (ruta: string) => void;
  onRecargar: () => void | Promise<unknown>;
  /** Devuelve lo que respondió el motor (con `menciona`), o null si no se pudo. */
  renombrar: (de: string, a: string) => Promise<{ menciona?: Mencion[] } | null>;
  eliminar: (ruta: string) => Promise<boolean>;
  /** Cierra (o sigue hasta su ruta nueva) lo que estaba abierto bajo una carpeta movida o borrada. */
  olvidarRutas: (de: string, a?: string) => void;
  esTexto: (ruta: string) => boolean;
  onBuscar: () => void;
  /** Una subida reemplazó estos archivos en disco: lo que esté abierto y sin cambios propios se recarga. */
  onReemplazados?: (rutas: string[]) => void;
}

/* Leer una carpeta soltada se hace con las entradas del navegador (FileSystemEntry). No todos
   los entornos las exponen: sin ellas solo quedan los archivos sueltos (ver leerSoltados). */
function leerEntrada(entrada: FileSystemEntry, prefijo: string): Promise<ArchivoPorSubir[]> {
  return new Promise((resolver) => {
    if (entrada.isFile) {
      (entrada as FileSystemFileEntry).file((archivo) => resolver([{ archivo, relativa: prefijo + archivo.name }]), () => resolver([]));
      return;
    }
    if (!entrada.isDirectory) {
      resolver([]);
      return;
    }
    // readEntries devuelve la carpeta en tandas: se sigue pidiendo hasta que viene vacía.
    const lector = (entrada as FileSystemDirectoryEntry).createReader();
    const vistas: FileSystemEntry[] = [];
    const siguiente = () =>
      lector.readEntries(
        (tanda) => {
          if (tanda.length) {
            vistas.push(...tanda);
            siguiente();
            return;
          }
          void Promise.all(vistas.map((hija) => leerEntrada(hija, prefijo + entrada.name + '/'))).then((grupos) => resolver(grupos.flat()));
        },
        () => resolver([])
      );
    siguiente();
  });
}

/** Prefijo de carpeta para las rutas nuevas: la seleccionada, o la raíz del proyecto. */
const dentroDe = (seleccionada: string) => (seleccionada ? seleccionada + '/' : '');

const nombreSinExtension = (nombre: string) => nombre.replace(/\.[^.]+$/, '');

type Fila = Nodo | NodoVisible;
const nodoDe = (fila: Fila): Nodo => ('propio' in fila ? fila.nodo : fila);
const hijosDe = (fila: Fila): Fila[] => ('propio' in fila ? fila.hijos : fila.hijos);

export default function ArbolArchivos(props: Props) {
  const { tr } = useIdioma();
  const { proyecto, archivos, actual, mainFile, onAbrir, onRecargar, renombrar, eliminar, olvidarRutas, esTexto, onBuscar, onReemplazados } = props;
  const base = `/api/motor/projects/${encodeURIComponent(proyecto)}`;
  const [expandidos, setExpandidos] = useState<Set<string>>(new Set());
  // Carpeta donde se guardan las subidas y las creaciones nuevas ('' es la raíz).
  const [seleccionada, setSeleccionada] = useState('');
  const [filtro, setFiltro] = useState('');
  const [menu, setMenu] = useState<string | null>(null);
  // Carpeta sobre la que hay un arrastre en curso; '' es la raíz.
  const [sobre, setSobre] = useState<string | null>(null);
  const [progreso, setProgreso] = useState<{ hechos: number; total: number; actual: string } | null>(null);
  const entradaArchivos = useRef<HTMLInputElement>(null);
  const entradaCarpeta = useRef<HTMLInputElement>(null);
  // Destino fijado al pulsar el botón. El navegador entrega los archivos más tarde, y para
  // entonces `seleccionada` pudo cambiar (un clic en otra parte del árbol vuelve a la raíz).
  const destinoPendiente = useRef('');
  const elegirArchivos = (destino: string) => {
    destinoPendiente.current = destino;
    entradaArchivos.current?.click();
  };
  const elegirCarpeta = (destino: string) => {
    destinoPendiente.current = destino;
    entradaCarpeta.current?.click();
  };

  const arbol = useMemo(() => armarArbol(archivos), [archivos]);
  const filtrados = useMemo(() => filtrarArbol(arbol, filtro), [arbol, filtro]);
  const rutasExistentes = useMemo(() => new Set(archivos.filter((a) => a.type !== 'dir').map((a) => a.path)), [archivos]);

  const bajo = (ruta: string, prefijo: string) => ruta === prefijo || ruta.startsWith(prefijo + '/');
  const carpetaDe = (ruta: string) => ruta.split('/').slice(0, -1).join('/');
  const archivosEn = (prefijo: string) => archivos.filter((a) => a.type !== 'dir' && (!prefijo || bajo(a.path, prefijo))).length;
  const fallo = (error: unknown, titulo: string) => avisoError(titulo, error instanceof Error ? error.message : tr("No se pudo completar."));

  function expandirHasta(rutas: string[]) {
    setExpandidos((prev) => {
      const siguiente = new Set(prev);
      for (const ruta of rutas) {
        const partes = ruta.split('/');
        for (let i = 1; i < partes.length; i++) siguiente.add(partes.slice(0, i).join('/'));
      }
      return siguiente;
    });
  }

  function alternar(ruta: string) {
    setExpandidos((prev) => {
      const siguiente = new Set(prev);
      if (siguiente.has(ruta)) siguiente.delete(ruta);
      else siguiente.add(ruta);
      return siguiente;
    });
  }

  async function nuevaCarpeta(destino: string) {
    const ruta = await pedirTexto(
      tr("Nueva carpeta"),
      destino
        ? tr("Dentro de {0}. Puedes crear varios niveles a la vez: teoria/resultados.", destino)
        : tr("En la raíz del proyecto. Puedes crear varios niveles a la vez: capitulos/teoria."),
      dentroDe(destino),
      tr("Crear"),
      validarRutaProyecto
    );
    if (!ruta) return;
    try {
      await api(`${base}/folders`, { method: 'POST', body: JSON.stringify({ path: ruta }) });
      await onRecargar();
      expandirHasta([ruta]);
      setSeleccionada(ruta);
      avisoExito(tr("Carpeta creada"), ruta);
    } catch (error) {
      fallo(error, tr("No se pudo crear la carpeta"));
    }
  }

  async function nuevoArchivo(destino: string) {
    const ruta = await pedirTexto(
      tr("Nuevo archivo"),
      `Escribe el nombre con su extensión, por ejemplo notas.md o texto.tex.${destino ? ` Dentro de ${destino}.` : ''}`,
      destino ? dentroDe(destino) : 'capitulos/',
      tr("Crear"),
      (valor) => validarRutaProyecto(valor) || (extensionAdmitida(valor) ? '' : tr("Ese formato no se admite en el proyecto."))
    );
    if (!ruta) return;
    try {
      await api(`${base}/files/${ruta.split('/').map(encodeURIComponent).join('/')}`, { method: 'POST' });
      await onRecargar();
      expandirHasta([ruta]);
      if (esTexto(ruta)) onAbrir(ruta);
      avisoExito(tr("Archivo creado"), ruta);
    } catch (error) {
      fallo(error, tr("No se pudo crear el archivo"));
    }
  }

  async function renombrarArchivo(nodo: Nodo) {
    const destino = await pedirTexto(
      tr("Renombrar o mover"),
      tr("Nombre nuevo o ruta completa: capitulos/teoria.tex lo lleva a esa carpeta."),
      nodo.path,
      tr("Renombrar"),
      validarRutaProyecto
    );
    if (!destino || destino === nodo.path) return;
    const respuesta = await renombrar(nodo.path, destino);
    if (!respuesta) return;
    expandirHasta([destino]);
    const aviso = textoDeMenciones(respuesta.menciona ?? [], nombreSinExtension(nodo.name));
    if (aviso) avisoAtencion(tr("Renombrado a {0}", destino), aviso);
    else avisoExito(tr("Renombrado"), `${nodo.path} → ${destino}`);
  }

  async function eliminarArchivo(nodo: Nodo) {
    if (!(await confirmarAccion(tr("Eliminar archivo"), tr("¿Eliminar {0}? Queda en el historial y se puede restaurar.", nodo.path), tr("Eliminar")))) return;
    if (await eliminar(nodo.path)) avisoExito(tr("Eliminado"), tr("{0} queda en el historial.", nodo.path));
  }

  async function renombrarCarpeta(nodo: Nodo) {
    const destino = await pedirTexto(
      tr("Mover o renombrar carpeta"),
      tr("Lo que contiene cambia de ruta con ella. Escribe la carpeta destino (por ejemplo capitulos/teoria)."),
      nodo.path,
      tr("Mover"),
      validarRutaProyecto
    );
    if (!destino || destino === nodo.path) return;
    try {
      const respuesta = await api<{ menciona: Mencion[] }>(`${base}/folders/move`, {
        method: 'POST',
        body: JSON.stringify({ from: nodo.path, to: destino, archivos: archivosEn(nodo.path) }),
      });
      olvidarRutas(nodo.path, destino);
      await onRecargar();
      // Lo que estaba abierto dentro de la carpeta sigue abierto, ahora bajo la ruta nueva.
      setExpandidos((prev) => trasladarAbiertas(prev, nodo.path, destino));
      setSeleccionada(destino);
      const aviso = textoDeMenciones(respuesta.menciona ?? [], nodo.name);
      if (aviso) avisoAtencion(tr("Carpeta movida a {0}", destino), aviso);
      else avisoExito(tr("Carpeta movida"), `${nodo.path} → ${destino}`);
    } catch (error) {
      fallo(error, tr("No se pudo mover la carpeta"));
    }
  }

  async function eliminarCarpeta(nodo: Nodo) {
    const cuantos = archivosEn(nodo.path);
    const detalle = cuantos
      ? tr("«{0}» contiene {1} {2}. Quedan en el historial y se pueden restaurar.", nodo.path, cuantos, cuantos === 1 ? 'archivo' : 'archivos')
      : tr("«{0}» está vacía.", nodo.path);
    if (!(await confirmarAccion(tr("Eliminar carpeta"), detalle, tr("Eliminar")))) return;
    try {
      await api(`${base}/folders?${new URLSearchParams({ path: nodo.path, archivos: String(cuantos) })}`, { method: 'DELETE' });
      olvidarRutas(nodo.path);
      await onRecargar();
      if (bajo(seleccionada, nodo.path)) setSeleccionada(carpetaDe(nodo.path));
      avisoExito(tr("Carpeta eliminada"), nodo.path);
    } catch (error) {
      fallo(error, tr("No se pudo eliminar la carpeta"));
    }
  }

  async function usarComoPrincipal(nodo: Nodo) {
    if (!(await confirmarAccion(tr("Usar como archivo principal"), tr("A partir de ahora «Compilar» usa {0} en vez de {1}.", nodo.path, mainFile), tr("Usar"), false))) return;
    try {
      await api(`${base}/config`, { method: 'PUT', body: JSON.stringify({ main_file: nodo.path }) });
      await onRecargar();
      avisoExito(tr("Archivo principal"), tr("Ahora se compila {0}.", nodo.path));
    } catch (error) {
      fallo(error, tr("No se pudo cambiar el archivo principal"));
    }
  }

  async function leerSoltados(datos: DataTransfer): Promise<ArchivoPorSubir[]> {
    const entradas = Array.from(datos.items ?? [])
      .filter((i) => i.kind === 'file')
      .map((i) => i.webkitGetAsEntry?.());
    if (entradas.length && entradas.every((e): e is FileSystemEntry => !!e)) {
      return (await Promise.all(entradas.map((entrada) => leerEntrada(entrada, '')))).flat();
    }
    // Sin la API de entradas solo quedan los archivos sueltos.
    return Array.from(datos.files ?? []).map((archivo) => ({ archivo, relativa: archivo.name }));
  }

  async function subir(seleccion: ArchivoPorSubir[], destino: string) {
    const plan = planificarSubida(seleccion, destino, rutasExistentes);
    if (plan.excede) {
      avisoError(tr("Demasiados archivos"), tr("Son {0}: se suben hasta {1} por operación.", plan.nuevos.length + plan.existentes.length, MAX_ARCHIVOS_POR_SUBIDA));
      return;
    }
    let aReemplazar = plan.existentes;
    if (aReemplazar.length) {
      // Una sola pregunta para todos: lo que ya existe no se pisa en silencio.
      const acepta = await confirmarAccion(
        tr("Reemplazar archivos"),
        tr("{0} {1} en el proyecto. ¿Reemplazarlos? La versión anterior queda en el historial.", aReemplazar.length, aReemplazar.length === 1 ? tr("archivo ya existe") : tr("archivos ya existen")),
        tr("Reemplazar")
      );
      if (!acepta) aReemplazar = [];
    }
    const pendientes: ItemDeSubida[] = [...plan.nuevos, ...aReemplazar];
    if (!pendientes.length) {
      // Se canceló el reemplazo y no había nada nuevo: se dice que los que ya existían se conservaron.
      if (plan.existentes.length || plan.rechazados.length) {
        const resumen = resumenDeSubida(destino, 0, plan.existentes.length, plan.rechazados);
        if (plan.rechazados.length) avisoAtencion(tr("Nada que subir"), resumen);
        else avisoExito(tr("Nada que subir"), resumen);
      }
      return;
    }
    const fallos: { ruta: string; mensaje: string }[] = [];
    const reemplazados: string[] = [];
    for (const [i, item] of pendientes.entries()) {
      setProgreso({ hechos: i, total: pendientes.length, actual: item.ruta });
      try {
        let consulta = `?path=${encodeURIComponent(item.ruta)}`;
        const reemplaza = aReemplazar.includes(item);
        if (reemplaza) {
          // Se reemplaza la versión que hay ahora; si cambió mientras tanto, el motor responde 409.
          const estado = await api<{ revision: string }>(`${base}/file-state?file=${encodeURIComponent(item.ruta)}`);
          consulta += `&revision=${encodeURIComponent(estado.revision)}`;
        }
        await subirArchivo(`${base}/assets${consulta}`, item.archivo);
        if (reemplaza) reemplazados.push(item.ruta);
      } catch (error) {
        fallos.push({ ruta: item.ruta, mensaje: error instanceof Error ? error.message : tr("no se pudo subir") });
      }
    }
    setProgreso(null);
    await onRecargar();
    expandirHasta(pendientes.map((p) => p.ruta));
    // Un archivo reemplazado que está abierto en el editor no puede seguir mostrando la versión anterior.
    if (reemplazados.length) onReemplazados?.(reemplazados);
    const resumen = resumenDeSubida(destino, pendientes.length - fallos.length, plan.existentes.length - aReemplazar.length, plan.rechazados);
    if (fallos.length) {
      const citados = fallos.slice(0, 4).map((f) => `${f.ruta} (${f.mensaje})`).join('; ');
      avisoError(tr("Subida con errores"), `${resumen} No se subieron bien: ${citados}${fallos.length > 4 ? '; …' : ''}.`);
    } else {
      avisoExito(tr("Subida terminada"), resumen);
    }
  }

  const entradasElegidas = (e: React.ChangeEvent<HTMLInputElement>) => {
    const seleccion = Array.from(e.target.files ?? []).map((archivo) => ({ archivo, relativa: rutaRelativa(archivo) }));
    const destino = destinoPendiente.current;
    e.target.value = '';
    if (seleccion.length) void subir(seleccion, destino);
  };

  const marca = (texto: string) =>
    resaltar(texto, filtro).map((t, i) =>
      t.marca ? (
        <mark key={i} className="rounded-sm bg-brand-200 text-inherit">
          {t.texto}
        </mark>
      ) : (
        <span key={i}>{t.texto}</span>
      )
    );

  const botonIcono = 'rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 disabled:opacity-40 dark:text-white/70 dark:hover:bg-white/10';
  const botonMenu =
    'rounded-lg border border-gray-200 px-2 py-1 text-xs font-medium text-navy-700 hover:bg-gray-100 dark:border-white/20 dark:text-white dark:hover:bg-white/10';

  const acciones = (nodo: Nodo, sangria: number) => (
    // El clic no llega a la zona del árbol (que vuelve a la raíz como carpeta elegida) y cierra el menú.
    <div
      className="my-1 flex flex-wrap gap-1 rounded-lg bg-gray-50 p-1.5 dark:bg-white/5"
      style={{ marginLeft: sangria + 22 }}
      onClick={(e) => {
        e.stopPropagation();
        setMenu(null);
      }}
    >
      {nodo.carpeta ? (
        <>
          <button className={botonMenu} onClick={() => elegirArchivos(nodo.path)} title={tr("Subir archivos sueltos a esta carpeta")}>
            {tr("Subir aquí")}
          </button>
          <button className={botonMenu} onClick={() => void nuevaCarpeta(nodo.path)}>
            {tr("Subcarpeta")}
          </button>
          <button className={botonMenu} onClick={() => elegirCarpeta(nodo.path)} title={tr("Subir una carpeta entera, con su estructura, dentro de esta")}>
            {tr("Subir carpeta")}
          </button>
        </>
      ) : nodo.path.toLowerCase().endsWith('.tex') && nodo.path !== mainFile ? (
        <button className={botonMenu} onClick={() => void usarComoPrincipal(nodo)} title={tr("Es el archivo que se compila")}>
          {tr("Usar como archivo principal")}
        </button>
      ) : null}
      <button className={botonMenu} onClick={() => void (nodo.carpeta ? renombrarCarpeta(nodo) : renombrarArchivo(nodo))}>
        {nodo.carpeta ? tr("Mover o renombrar") : tr("Renombrar o mover")}
      </button>
      <button className={`${botonMenu} text-error-600`} onClick={() => void (nodo.carpeta ? eliminarCarpeta(nodo) : eliminarArchivo(nodo))}>
        {tr("Eliminar")}
      </button>
    </div>
  );

  const fila = (entrada: Fila, profundidad: number): React.ReactNode => {
    const nodo = nodoDe(entrada);
    // Con el filtro activo el árbol ya viene reducido: se muestra entero y abierto.
    const filtrando = 'propio' in entrada;
    const activo = nodo.carpeta ? seleccionada === nodo.path : actual === nodo.path;
    const expandido = filtrando || expandidos.has(nodo.path);
    const sangria = 8 + profundidad * 14;
    return (
      <React.Fragment key={nodo.path}>
        <div
          className={`group flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1.5 hover:bg-gray-100 dark:hover:bg-white/10 ${
            activo ? 'bg-brand-50 dark:bg-white/10' : ''
          } ${nodo.carpeta && sobre === nodo.path ? 'ring-2 ring-brand-400' : ''}`}
          style={{ paddingLeft: sangria }}
          title={nodo.path === mainFile ? `${nodo.path} — archivo principal` : nodo.path}
          onClick={(e) => {
            e.stopPropagation();
            setMenu(null);
            if (nodo.carpeta) {
              alternar(nodo.path);
              setSeleccionada(nodo.path);
            } else onAbrir(nodo.path);
          }}
          onDragOver={(e) => {
            if (!nodo.carpeta) return;
            e.preventDefault();
            e.stopPropagation();
            setSobre(nodo.path);
          }}
          onDragLeave={() => setSobre((prev) => (prev === nodo.path ? null : prev))}
          onDrop={(e) => {
            if (!nodo.carpeta) return;
            e.preventDefault();
            e.stopPropagation();
            setSobre(null);
            if (e.dataTransfer.files?.length) void leerSoltados(e.dataTransfer).then((seleccion) => subir(seleccion, nodo.path));
          }}
        >
          <span className="text-gray-500 dark:text-white/70">
            {nodo.carpeta ? expandido ? <MdFolderOpen className="h-4 w-4" /> : <MdFolder className="h-4 w-4" /> : esTexto(nodo.path) ? '📄' : '🖼'}
          </span>
          <span className={`truncate text-sm ${activo ? 'font-semibold text-brand-500' : 'text-navy-700 dark:text-white/90'}`}>
            {filtrando ? marca(nodo.name) : nodo.name}
          </span>
          {props.presencia?.(nodo.path)}
          {nodo.path === mainFile ? (
            <span className="shrink-0 rounded bg-brand-500 px-1 text-[10px] font-semibold uppercase text-white" title={tr("Archivo principal: es el que se compila")}>
              {tr("principal")}
            </span>
          ) : null}
          <button
            title={tr("Más acciones")}
            aria-label={tr("Acciones de {0}", nodo.name)}
            aria-expanded={menu === nodo.path}
            className="ml-auto hidden rounded p-0.5 text-gray-400 hover:bg-gray-200 focus:block group-hover:block dark:hover:bg-white/20"
            onClick={(e) => {
              e.stopPropagation();
              // Las acciones de una carpeta (subir aquí, subcarpeta…) van a esa carpeta.
              if (nodo.carpeta) setSeleccionada(nodo.path);
              setMenu(menu === nodo.path ? null : nodo.path);
            }}
          >
            <MdMoreVert className="h-4 w-4" />
          </button>
        </div>
        {menu === nodo.path ? acciones(nodo, sangria) : null}
        {nodo.carpeta && expandido ? hijosDe(entrada).map((hija) => fila(hija, profundidad + 1)) : null}
      </React.Fragment>
    );
  };

  const raiz: Fila[] = filtrados ?? arbol;

  return (
    <div className="flex h-full flex-col">
      <div className="mb-1 flex items-center gap-0.5">
        <h4 className="mr-auto text-sm font-bold text-navy-700 dark:text-white">{tr("Archivos")}</h4>
        <button title={tr("Nuevo archivo")} aria-label={tr("Nuevo archivo")} disabled={!!progreso} onClick={() => void nuevoArchivo(seleccionada)} className={botonIcono}>
          <MdInsertDriveFile className="h-4 w-4" />
        </button>
        <button title={tr("Nueva carpeta")} aria-label={tr("Nueva carpeta")} disabled={!!progreso} onClick={() => void nuevaCarpeta(seleccionada)} className={botonIcono}>
          <MdCreateNewFolder className="h-4 w-4" />
        </button>
        <button title={tr("Subir archivos sueltos")} aria-label={tr("Subir archivos")} disabled={!!progreso} onClick={() => elegirArchivos(seleccionada)} className={botonIcono}>
          <MdUploadFile className="h-4 w-4" />
        </button>
        <button title={tr("Subir una carpeta entera, con su estructura")} aria-label={tr("Subir carpeta")} disabled={!!progreso} onClick={() => elegirCarpeta(seleccionada)} className={botonIcono}>
          <MdDriveFolderUpload className="h-4 w-4" />
        </button>
        <button title={tr("Buscar en todo el proyecto (Ctrl+Mayús+F)")} aria-label={tr("Buscar en el proyecto")} onClick={onBuscar} className={botonIcono}>
          <MdSearch className="h-4 w-4" />
        </button>
        <input
          ref={entradaArchivos}
          type="file"
          accept={EXTENSIONES_ADIMITIDAS.join(',')}
          multiple
          hidden
          aria-label={tr("Archivos para subir")}
          onChange={entradasElegidas}
        />
        <input
          ref={entradaCarpeta}
          type="file"
          multiple
          webkitdirectory=""
          hidden
          aria-label={tr("Carpeta para subir")}
          onChange={entradasElegidas}
        />
      </div>
      <input
        type="search"
        value={filtro}
        onChange={(e) => setFiltro(e.target.value)}
        placeholder={tr("Filtrar por nombre…")}
        aria-label={tr("Filtrar archivos por nombre")}
        className="mb-1 w-full rounded-lg border border-gray-300 bg-white px-2 py-1 text-sm text-navy-700 placeholder:text-gray-400 dark:border-white/20 dark:bg-navy-800 dark:text-white"
      />
      <div
        className="mb-1 flex items-center gap-1 px-1 text-xs text-gray-500 dark:text-white/60"
        title={tr("Carpeta donde se guardan las subidas y las creaciones nuevas. Elige otra con un clic en una carpeta del árbol.")}
      >
        <span className="truncate">
          {tr("En:")} <span className="font-medium">{seleccionada || tr("raíz del proyecto")}</span>
        </span>
        {seleccionada ? (
          <button title={tr("Volver a la raíz del proyecto")} aria-label={tr("Volver a la raíz")} onClick={() => setSeleccionada('')} className="rounded p-0.5 hover:bg-gray-100 dark:hover:bg-white/10">
            <MdClose className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>
      <div
        className={`flex-1 overflow-y-auto rounded-xl border border-dashed p-1 transition ${
          sobre === '' ? 'border-brand-400 bg-brand-50 dark:bg-white/10' : 'border-transparent'
        }`}
        onClick={() => {
          setMenu(null);
          setSeleccionada('');
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setSobre('');
        }}
        onDrop={(e) => {
          e.preventDefault();
          setSobre(null);
          // La zona vacía es la raíz, digan lo que digan las carpetas por las que pasó el arrastre.
          if (e.dataTransfer.files?.length) void leerSoltados(e.dataTransfer).then((seleccion) => subir(seleccion, ''));
        }}
      >
        {raiz.map((entrada) => fila(entrada, 0))}
        {archivos.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-gray-500">
            {tr("Sin archivos todavía. Sube archivos o una carpeta con los botones de arriba, o arrástralos hasta aquí.")}
          </p>
        ) : filtrados && !raiz.length ? (
          <p className="px-2 py-4 text-center text-xs text-gray-500">{tr("Nada coincide con «")}{filtro}».</p>
        ) : null}
      </div>
      {progreso ? (
        <p role="status" className="mt-1 truncate px-1 text-xs text-gray-500 dark:text-white/60">
          {tr("Subiendo")} {progreso.hechos}/{progreso.total}: {progreso.actual}
        </p>
      ) : null}
    </div>
  );
}
