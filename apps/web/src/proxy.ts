import { NextRequest, NextResponse } from 'next/server';

/* Cortafuegos de rutas: sin cookie de sesión no se entra al área protegida.
   La validación real (y la renovación) ocurre en el servidor de la página,
   con los datos de la base; aquí solo se evita servir el esqueleto. */
const RUTAS_PROTEGIDAS = ['/markdown', '/reuniones', '/proyectos', '/ajustes', '/plantillas', '/cambiar-clave'];
const RUTAS_ACCESO = ['/registro', '/recuperar'];

export default function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const conCookie = Boolean(request.cookies.get('latex_session')?.value);
  const protegida = RUTAS_PROTEGIDAS.some((r) => pathname === r || pathname.startsWith(r + '/'));
  if (protegida && !conCookie) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.searchParams.set('siguiente', pathname + (['/reuniones', '/markdown'].includes(pathname) ? request.nextUrl.search : ''));
    return NextResponse.redirect(url);
  }
  if (conCookie && RUTAS_ACCESO.includes(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = '/proyectos';
    url.search = '';
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/markdown/:path*', '/reuniones/:path*', '/proyectos/:path*', '/ajustes/:path*', '/plantillas/:path*', '/cambiar-clave', '/login', '/registro', '/recuperar'],
};
