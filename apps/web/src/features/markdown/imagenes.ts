export const formatos = /\.(?:png|jpe?g|webp|svg)$/i;
export const aceptar = 'image/png,image/jpeg,image/webp';
export const posiciones = ['izquierda','centro','derecha'] as const;
export type Posicion = typeof posiciones[number];
export type Figura = { archivo: string; alt: string; ancho: number; posicion: Posicion };
export type Edicion = Figura & { desde: number; hasta: number };

export function enlaceImagen(proyecto: string, archivo: string) {
  return '/api/motor/projects/' + encodeURIComponent(proyecto) + '/raw/' +
    archivo.split('/').map(encodeURIComponent).join('/');
}

// Las referencias se calculan desde la carpeta del .md y nunca salen del proyecto.
export function resolverImagen(documento: string, destino: string): string | null {
  let ruta: string;
  try { ruta = decodeURIComponent(destino); } catch { return null; }
  if (!formatos.test(ruta) || ruta.startsWith('/') || /[:\\\x00-\x1f]/.test(ruta)) return null;
  const partes = documento.split('/').slice(0,-1);
  for (const p of ruta.split('/')) {
    if (p === '.') continue;
    if (p === '..') {
      if (!partes.length) return null;
      partes.pop();
    } else {
      if (!p || p.startsWith('.') || p !== p.trim()) return null;
      partes.push(p);
    }
  }
  return partes.join('/');
}

export function textoImagen(documento: string, f: Figura) {
  const carpeta = documento.split('/').slice(0,-1);
  const destino = f.archivo.split('/');
  while (carpeta.length && carpeta[0] === destino[0]) { carpeta.shift(); destino.shift(); }
  const ruta = '../'.repeat(carpeta.length) + destino.map(p => encodeURIComponent(p)
    .replaceAll('(', '%28').replaceAll(')', '%29')).join('/');
  const alt = f.alt.replace(/[\r\n]/g,' ').replace(/[\\\[\]]/g, '\\$&');
  return `![${alt}](${ruta} "${f.ancho}% · ${f.posicion}")`;
}

export function formatoImagen(titulo: string) {
  const m = /^(100|[1-9]\d?)% · (izquierda|centro|derecha)$/.exec(titulo);
  return m ? { ancho:Number(m[1]), posicion:m[2] as Posicion } : null;
}

export function imagenEnCursor(documento: string, linea: string, cursor: number): Edicion | null {
  for (const m of linea.matchAll(/!\[((?:\\.|[^\]\\])*)\]\(([^\s)]+)(?:\s+"([^"]*)")?\)/g)) {
    const desde = m.index!;
    const hasta = desde + m[0].length;
    if (cursor < desde || cursor > hasta) continue;
    const archivo = resolverImagen(documento,m[2]);
    if (archivo) return { archivo, desde, hasta, alt:m[1].replace(/\\(.)/g,'$1'),
      ...(formatoImagen(m[3]) ?? { ancho:100, posicion:'centro' }) };
  }
  return null;
}

export function nombreDisponible(nombre: string, existentes: string[]) {
  const extension = nombre.split('.').pop()!.toLowerCase();
  const base = nombre.slice(0,-extension.length-1).normalize('NFC')
    .replace(/[^\p{L}\p{N}_-]+/gu,'-').replace(/^-+|-+$/g,'').slice(0,90) || 'imagen';
  const usados = new Set(existentes.map(s => s.toLowerCase()));
  for (let i=1; ; i++) {
    const ruta = 'imagenes/' + base + (i === 1 ? '' : '-' + i) + '.' + extension;
    if (!usados.has(ruta.toLowerCase())) return ruta;
  }
}

export function validarImagen(file: File) {
  if (!/\.(png|jpe?g|webp)$/i.test(file.name) || (file.type && !aceptar.split(',').includes(file.type)))
    return 'Usa una imagen PNG, JPEG o WebP.';
  if (!file.size || file.size > 50000000) return 'La imagen debe tener contenido y pesar como máximo 50 MB.';
  return '';
}
