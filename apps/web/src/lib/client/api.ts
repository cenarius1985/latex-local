'use client';

/* Cliente HTTP del navegador. Toda operación que cambia algo repite el token
   CSRF en la cabecera x-csrf; el servidor verifica la pareja cookie-cabecera. */
export function csrfToken(): string {
  const cookie = document.cookie.split('; ').find((c) => c.startsWith('latex_csrf='));
  return cookie ? decodeURIComponent(cookie).split('=')[1].split('.')[0] : '';
}

export async function api<T>(ruta: string, opciones: RequestInit = {}): Promise<T> {
  const respuesta = await fetch(ruta, {
    ...opciones,
    headers: {
      ...(opciones.headers as Record<string, string>),
      'Content-Type': 'application/json',
      'x-csrf': csrfToken(),
    },
  });
  const cuerpo = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) throw new Error(String(cuerpo.detail ?? `Error ${respuesta.status}`));
  return cuerpo as T;
}

export async function subirArchivo<T>(ruta: string, archivo: File): Promise<T> {
  const datos = new FormData();
  datos.append('file', archivo);
  const respuesta = await fetch(ruta, { method: 'POST', body: datos, headers: { 'x-csrf': csrfToken() } });
  const cuerpo = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) throw new Error(String(cuerpo.detail ?? `Error ${respuesta.status}`));
  return cuerpo as T;
}
