/* Lo que la vista de proyectos calcula en el navegador para la miniatura de cada
   tarjeta (PRD 00-25, RF-E1-46). Puro: sin React. */

export interface ProyectoConPdf {
  nombre: string;
  disponible: boolean;
  /** Fecha de modificación del PDF compilado (epoch); null si todavía no hay. */
  pdf: number | null;
}

/** Dirección de la miniatura de la primera página; null si no hay PDF o la carpeta
    del proyecto no está disponible. Lleva la fecha del PDF para que, tras
    compilar, nunca se muestre la imagen de la versión anterior. */
export function urlMiniatura(proyecto: ProyectoConPdf): string | null {
  if (!proyecto.disponible || proyecto.pdf === null) return null;
  return `/api/motor/projects/${encodeURIComponent(proyecto.nombre)}/miniatura?v=${proyecto.pdf}`;
}

/** Lo que dice el hueco de la tarjeta cuando no se muestra una miniatura: vacío
    cuando sí debería verse la imagen. */
export function textoSinMiniatura(proyecto: ProyectoConPdf, noSePudoLeer = false): string {
  if (!proyecto.disponible) return 'Carpeta no disponible';
  if (proyecto.pdf === null) return 'Sin PDF todavía';
  return noSePudoLeer ? 'No se pudo leer la vista previa' : '';
}
