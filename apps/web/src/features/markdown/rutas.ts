import { validarRutaProyecto } from '../../lib/client/archivos';

export function rutaMd(nombre: string) {
  const ruta = nombre.trim().replaceAll('\\', '/');
  return /\.md$/i.test(ruta) ? ruta : ruta + '.md';
}

export function validarMd(nombre: string, archivos: string[]) {
  const ruta = rutaMd(nombre);
  if (ruta.split('/').some(p => !p || p.startsWith('.') || p !== p.trim()) || /[\x00-\x1f:*?"<>|]/.test(ruta))
    return 'Escribe una ruta válida dentro del proyecto.';
  if (archivos.includes(ruta)) return 'Ya existe ese archivo. Ábrelo desde la lista.';
  return validarRutaProyecto(ruta);
}

export function listarMd(archivos: {path: string; type?: string}[]) {
  return archivos.filter(a => a.type !== 'dir' && /\.md$/i.test(a.path)).map(a => a.path)
    .sort((a,b) => a.localeCompare(b,'es',{numeric:true}));
}
