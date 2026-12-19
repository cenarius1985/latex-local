import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Imagen de producción mínima: solo .next/standalone, .next/static y public.
  output: 'standalone',
  outputFileTracingRoot: '../../',
  // Módulos nativos y de servidor que no deben empaquetarse en el bundle.
  serverExternalPackages: ['@node-rs/argon2', 'postgres'],
  // El visor PDF carga su worker desde el paquete; nada se sirve desde un CDN.
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Referrer-Policy', value: 'same-origin' },
        ],
      },
    ];
  },
};

export default nextConfig;
