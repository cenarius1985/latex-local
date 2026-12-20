/* Funciones puras del árbol de archivos: armar el árbol con las carpetas del
   proyecto (también las vacías), planear una subida sin pisar nada en silencio
   y filtrar o resaltar por nombre sin distinguir mayúsculas ni acentos.

   Procedencia: el patrón de subir una carpeta (entrada oculta con webkitdirectory,
   la ruta relativa de cada archivo y un envío por archivo) se copió de
   MRI/estudio@856a708, frontend/src/app/documentos/page.tsx (subirCarpeta),
   licencia MIT. Ajustes: destino elegible, reemplazo avisado y con la revisión
   vigente, avisos SweetAlert2. Allí no tenía pruebas: aquí se cubren en
   tests/archivos.test.ts. */

export interface Entrada {
  name: string;
  path: string;
  size: number;
  /** Ausente en el listado plano, donde solo hay archivos. */
  type?: 'file' | 'dir';
}

export interface Nodo extends Entrada {
  hijos: Nodo[];
  carpeta: boolean;
}

const porNombre = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'es', { numeric: true });

/** Carpetas primero y después archivos, cada grupo por nombre. Las carpetas que
    el motor lista (aunque estén vacías) se conservan, y las que solo se deducen
    de la ruta de un archivo aparecen una sola vez. */
export function armarArbol(planos: Entrada[]): Nodo[] {
  const raiz: Nodo = { name: '', path: '', size: 0, carpeta: true, hijos: [] };
  const carpeta = (padre: Nodo, path: string, name: string): Nodo => {
    let nodo = padre.hijos.find((h) => h.path === path && h.carpeta);
    if (!nodo) {
      nodo = { name, path, size: 0, type: 'dir', carpeta: true, hijos: [] };
      padre.hijos.push(nodo);
    }
    return nodo;
  };
  for (const entrada of planos) {
    const partes = entrada.path.split('/');
    const ultima = entrada.type === 'dir' ? partes.length : partes.length - 1;
    let actual = raiz;
    for (let i = 0; i < ultima; i++) actual = carpeta(actual, partes.slice(0, i + 1).join('/'), partes[i]);
    if (entrada.type !== 'dir') actual.hijos.push({ ...entrada, type: 'file', carpeta: false, hijos: [] });
  }
  const ordenar = (nodos: Nodo[]): Nodo[] =>
    nodos
      .sort((a, b) => Number(b.carpeta) - Number(a.carpeta) || porNombre(a, b))
      .map((n) => ({ ...n, hijos: ordenar(n.hijos) }));
  return ordenar(raiz.hijos);
}

/** Lo que se abre al entrar al editor: el archivo principal si el proyecto lo tiene —puede
    estar en una subcarpeta, detrás de otros por orden alfabético— y si no, el primer archivo
    del listado; sin archivos, nada. El listado y la configuración llegan juntos: decidido con
    el principal todavía sin cargar (el provisional es main.tex), un proyecto real abría su
    primer archivo por nombre, aunque no fuera de texto. */
export function archivoInicial(entradas: Entrada[], principal?: string): string | undefined {
  const archivos = entradas.filter((e) => e.type !== 'dir');
  return archivos.some((e) => e.path === principal) ? principal : archivos[0]?.path;
}

/* Las mismas extensiones que admite el motor al subir. */
export const EXTENSIONES_ADIMITIDAS = [
  '.tex', '.ltx', '.bib', '.bbl', '.bst', '.cls', '.sty', '.clo', '.fd', '.def', '.dtx', '.ins', '.cfg', '.tikz',
  '.txt', '.md', '.json', '.csv',
  '.png', '.jpg', '.jpeg', '.pdf', '.svg', '.webp', '.eps',
];
export const MAX_PESO_ARCHIVO = 50 * 1024 * 1024;
export const MAX_ARCHIVOS_POR_SUBIDA = 500;

export interface ArchivoPorSubir {
  archivo: File;
  /** Ruta dentro de lo que se eligió: solo el nombre, o carpetas y nombre si vino de una carpeta. */
  relativa: string;
}

export interface ItemDeSubida {
  ruta: string;
  archivo: File;
}

export interface PlanDeSubida {
  nuevos: ItemDeSubida[];
  existentes: ItemDeSubida[];
  rechazados: { nombre: string; motivo: string }[];
  /** Hay más archivos válidos de los que se suben en una sola operación. */
  excede: boolean;
}

export function extensionAdmitida(nombre: string): boolean {
  const punto = nombre.lastIndexOf('.');
  return punto > 0 && EXTENSIONES_ADIMITIDAS.includes(nombre.slice(punto).toLowerCase());
}

/** Lo que el navegador trae al elegir una carpeta; al elegir archivos sueltos, el nombre. */
export function rutaRelativa(archivo: File): string {
  return (archivo as File & { webkitRelativePath?: string }).webkitRelativePath || archivo.name;
}

const segmentos = (ruta: string) => ruta.replace(/\\/g, '/').split('/').filter((p) => p && p !== '.');

/** Mensaje si una ruta escrita a mano no sirve para el proyecto; '' si vale.
    El motor vuelve a comprobarlo: esto solo evita un viaje inútil. */
export function validarRutaProyecto(ruta: string): string {
  const partes = segmentos(ruta.trim());
  if (/^[\\/]/.test(ruta.trim())) return 'Escribe una ruta dentro del proyecto, no absoluta.';
  if (!partes.length || partes.some((p) => p.startsWith('.'))) return 'Los nombres no pueden empezar por punto (ni salir de la carpeta del proyecto).';
  return '';
}

/** Separa lo que se sube de lo que ya existe (para preguntar una sola vez) y de lo
    que no se sube (con su motivo). Ningún archivo se descarta sin quedar anotado. */
export function planificarSubida(seleccion: ArchivoPorSubir[], destino: string, existentes: Set<string>): PlanDeSubida {
  const plan: PlanDeSubida = { nuevos: [], existentes: [], rechazados: [], excede: false };
  const base = segmentos(destino);
  const vistos = new Set<string>();
  for (const { archivo, relativa } of seleccion) {
    const partes = segmentos(relativa);
    let motivo = '';
    if (!partes.length) motivo = 'sin nombre';
    else if (partes.some((p) => p === '..')) motivo = 'sale de la carpeta elegida';
    else if (partes.some((p) => p.startsWith('.'))) motivo = 'oculto';
    else if (!extensionAdmitida(archivo.name)) motivo = 'formato no admitido';
    else if (archivo.size > MAX_PESO_ARCHIVO) motivo = 'pesa más de 50 MB';
    if (motivo) {
      plan.rechazados.push({ nombre: relativa, motivo });
      continue;
    }
    const item = { ruta: [...base, ...partes].join('/'), archivo };
    if (vistos.has(item.ruta)) {
      plan.rechazados.push({ nombre: relativa, motivo: 'repetido en esta subida' });
      continue;
    }
    vistos.add(item.ruta);
    (existentes.has(item.ruta) ? plan.existentes : plan.nuevos).push(item);
  }
  plan.excede = plan.nuevos.length + plan.existentes.length > MAX_ARCHIVOS_POR_SUBIDA;
  return plan;
}

const contarMotivos = (rechazados: { nombre: string; motivo: string }[]) => {
  const porMotivo = new Map<string, string[]>();
  for (const { nombre, motivo } of rechazados) porMotivo.set(motivo, [...(porMotivo.get(motivo) ?? []), nombre]);
  return [...porMotivo].map(([motivo, nombres]) => `${motivo} (${nombres.slice(0, 3).join(', ')}${nombres.length > 3 ? ', …' : ''})`);
};

/** Tras reemplazar archivos con una subida, qué abierto conviene recargar: el que no tiene
    cambios propios. El que tiene un borrador se conserva tal cual; al guardar aparecerá el
    conflicto con la versión subida y el usuario decide. */
export function abiertosARecargar(abiertos: Record<string, { sucio: boolean }>, reemplazados: string[]): string[] {
  return reemplazados.filter((ruta) => abiertos[ruta] && !abiertos[ruta].sucio);
}

/** Tras mover una carpeta, lo que estaba abierto dentro de ella sigue abierto, ahora bajo la
    ruta nueva. Un nombre que solo empieza igual no cuenta como contenido de la carpeta. */
export function trasladarAbiertas(abiertas: Iterable<string>, de: string, a: string): Set<string> {
  const siguientes = new Set<string>();
  for (const ruta of abiertas) siguientes.add(ruta === de || ruta.startsWith(de + '/') ? a + ruta.slice(de.length) : ruta);
  return siguientes;
}

/** Lo que se cuenta al terminar una subida: nada queda sin explicar. */
export function resumenDeSubida(
  destino: string,
  subidos: number,
  noReemplazados: number,
  rechazados: { nombre: string; motivo: string }[]
): string {
  const partes = [`${subidos} ${subidos === 1 ? 'archivo subido' : 'archivos subidos'} a ${destino || 'la raíz del proyecto'}.`];
  if (noReemplazados) partes.push(`${noReemplazados} ${noReemplazados === 1 ? 'ya existía y no se reemplazó' : 'ya existían y no se reemplazaron'}.`);
  if (rechazados.length) partes.push(`${rechazados.length} no ${rechazados.length === 1 ? 'se subió' : 'se subieron'}: ${contarMotivos(rechazados).join('; ')}.`);
  return partes.join(' ');
}

export interface Mencion {
  path: string;
  line: number;
  text: string;
  archivo?: string;
}

/** Tras mover o renombrar: dónde se sigue nombrando el nombre anterior. */
export function textoDeMenciones(menciones: Mencion[], nombre: string): string {
  if (!menciones.length) return '';
  const sitios = [...new Set(menciones.map((m) => `${m.path}:${m.line}`))];
  const citados = sitios.slice(0, 6).join(', ') + (sitios.length > 6 ? `, … (${sitios.length} en total)` : '');
  return `${menciones.length} ${menciones.length === 1 ? 'línea sigue' : 'líneas siguen'} nombrando «${nombre}»: ${citados}. ` +
    'No se reescribe ningún archivo: revisa esas rutas (\\input, \\include, \\includegraphics) a mano.';
}

/* Resultados de la búsqueda en todo el proyecto (GET …/search). */

export interface ResultadoBusqueda {
  names: Array<{ path: string; size: number }>;
  lines: Array<{ path: string; line: number; text: string }>;
  truncated: boolean;
  files: number;
}

export interface Acierto {
  tipo: 'nombre' | 'linea';
  ruta: string;
  linea?: number;
  texto?: string;
}

/** Un solo orden para el teclado y el clic: primero los nombres, después las líneas. */
export function aplanarResultados(resultado: ResultadoBusqueda): Acierto[] {
  return [
    ...resultado.names.map((n) => ({ tipo: 'nombre' as const, ruta: n.path })),
    ...resultado.lines.map((l) => ({ tipo: 'linea' as const, ruta: l.path, linea: l.line, texto: l.text })),
  ];
}

/* Búsqueda y filtro: literal, sin mayúsculas ni acentos; varias palabras deben aparecer todas. */

export function normalizar(texto: string): string {
  return texto.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
}

const terminos = (consulta: string) => normalizar(consulta).split(/\s+/).filter(Boolean);

/** Una letra sola no filtra: habría demasiados aciertos. */
export const consultaUtil = (consulta: string) => terminos(consulta).join('').length >= 2;

export function contiene(texto: string, consulta: string): boolean {
  const palabras = terminos(consulta);
  const donde = normalizar(texto);
  return palabras.length > 0 && palabras.every((p) => donde.includes(p));
}

export interface Trozo {
  texto: string;
  marca: boolean;
}

/** El texto original en trozos, marcando las partes que coinciden con la consulta. */
export function resaltar(texto: string, consulta: string): Trozo[] {
  const plegado: string[] = [];
  // De cada carácter plegado, en qué carácter original empieza y dónde termina este.
  const inicio: number[] = [];
  const fin: number[] = [];
  let indice = 0;
  for (const caracter of texto) {
    const plegadoCaracter = normalizar(caracter);
    plegado.push(plegadoCaracter);
    for (let i = 0; i < plegadoCaracter.length; i++) {
      inicio.push(indice);
      fin.push(indice + caracter.length);
    }
    indice += caracter.length;
  }
  const todo = plegado.join('');
  const marcas = new Array<boolean>(texto.length).fill(false);
  for (const palabra of terminos(consulta)) {
    let desde = todo.indexOf(palabra);
    while (desde !== -1) {
      for (let i = inicio[desde]; i < fin[desde + palabra.length - 1]; i++) marcas[i] = true;
      desde = todo.indexOf(palabra, desde + 1);
    }
  }
  const trozos: Trozo[] = [];
  for (let i = 0; i < texto.length; ) {
    const marca = marcas[i];
    let j = i + 1;
    while (j < texto.length && marcas[j] === marca) j++;
    trozos.push({ texto: texto.slice(i, j), marca });
    i = j;
  }
  return trozos;
}

export interface NodoVisible {
  nodo: Nodo;
  /** Coincide por su propio nombre (si no, se muestra porque un descendiente coincide). */
  propio: boolean;
  hijos: NodoVisible[];
}

/** El árbol reducido a lo que coincide y a las carpetas que lo contienen; null si la
    consulta aún es demasiado corta y no hay nada que filtrar. */
export function filtrarArbol(nodos: Nodo[], consulta: string): NodoVisible[] | null {
  if (!consultaUtil(consulta)) return null;
  const completo = (nodo: Nodo): NodoVisible => ({ nodo, propio: false, hijos: nodo.hijos.map(completo) });
  const visitar = (nodo: Nodo): NodoVisible | null => {
    const propio = contiene(nodo.name, consulta);
    if (propio) return { nodo, propio: true, hijos: nodo.hijos.map(completo) };
    const hijos = nodo.carpeta ? nodo.hijos.map(visitar).filter((n): n is NodoVisible => n !== null) : [];
    return hijos.length ? { nodo, propio: false, hijos } : null;
  };
  return nodos.map(visitar).filter((n): n is NodoVisible => n !== null);
}
