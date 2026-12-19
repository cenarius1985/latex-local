'use client';

/* Cliente HTTP del navegador. Toda operación que cambia algo repite el token
   CSRF en la cabecera x-csrf; el servidor verifica la pareja cookie-cabecera.
   En la primera visita la cookie no existe: se pide a /api/sesion, que la
   entrega firmada, antes de cualquier mutación. */
export function csrfToken(): string {
  const cookie = document.cookie.split('; ').find((c) => c.startsWith('latex_csrf='));
  return cookie ? decodeURIComponent(cookie).split('=')[1].split('.')[0] : '';
}

let sembrando: Promise<void> | null = null;

export async function asegurarCsrfCliente(): Promise<void> {
  if (csrfToken()) return;
  if (!sembrando) {
    sembrando = fetch('/api/sesion')
      .then(() => undefined)
      .finally(() => {
        sembrando = null;
      });
  }
  await sembrando;
}

export async function api<T>(ruta: string, opciones: RequestInit = {}): Promise<T> {
  const muta = opciones.method && opciones.method !== 'GET';
  if (muta) await asegurarCsrfCliente();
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
  await asegurarCsrfCliente();
  const datos = new FormData();
  datos.append('file', archivo);
  const respuesta = await fetch(ruta, { method: 'POST', body: datos, headers: { 'x-csrf': csrfToken() } });
  const cuerpo = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) throw new Error(String(cuerpo.detail ?? `Error ${respuesta.status}`));
  return cuerpo as T;
}
