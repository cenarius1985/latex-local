import type DOMPurify from 'dompurify';
import { enlaceImagen, formatoImagen, resolverImagen } from './imagenes';

export function vistaPrevia(html: string, proyecto: string, ruta: string, purify: typeof DOMPurify) {
  // El contenido de template es inerte. Nunca insertar en la página una URL tomada del documento.
  const plantilla = document.createElement('template');
  plantilla.innerHTML = html;
  const archivos: string[] = [];
  for (const img of plantilla.content.querySelectorAll('img')) {
    const archivo = resolverImagen(ruta,img.getAttribute('src') ?? '');
    if (!archivo) {
      img.replaceWith(document.createTextNode('[Imagen no disponible · ' + (img.alt || 'ruta externa o inválida') + ']'));
      continue;
    }
    img.setAttribute('data-archivo', String(archivos.push(archivo)-1));
  }
  // Evitar que un segundo análisis del HTML intente descargar recursos antes del filtrado.
  for (const el of plantilla.content.querySelectorAll('[src],[srcset],[poster]')) {
    el.removeAttribute('src');
    el.removeAttribute('srcset');
    el.removeAttribute('poster');
  }
  const limpio = purify.sanitize(plantilla.content, {
    RETURN_DOM_FRAGMENT:true,
    ALLOWED_TAGS:['h1','h2','h3','h4','h5','h6','p','br','hr','em','strong','del','ul','ol','li',
      'blockquote','pre','code','table','thead','tbody','tr','td','th','a','input','img'],
    ALLOWED_ATTR:['href','title','type','checked','disabled','align','start','alt','data-archivo'],
    ALLOW_DATA_ATTR:false, ADD_URI_SAFE_ATTR:['data-archivo'], ALLOWED_URI_REGEXP:/^(?:https?:|mailto:|#)/i,
  });
  if (!limpio) return '';
  for (const img of limpio.querySelectorAll('img')) {
    const indice = img.getAttribute('data-archivo');
    const archivo = indice !== null ? archivos[Number(indice)] : undefined;
    if (!archivo) { img.remove(); continue; }
    img.removeAttribute('data-archivo');
    img.src = enlaceImagen(proyecto, archivo);
    img.loading = 'lazy';
    const formato = formatoImagen(img.title);
    if (formato) {
      img.style.width = formato.ancho + '%';
      img.className = 'imagen-' + formato.posicion;
    }
  }
  plantilla.content.replaceChildren(limpio);
  return plantilla.innerHTML;
}
