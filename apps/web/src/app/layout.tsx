import React, { ReactNode } from 'react';
import type { Metadata } from 'next';
import AppWrappers from './AppWrappers';

export const metadata: Metadata = {
  title: {
    default: 'LaTeX Local',
    template: '%s · LaTeX Local',
  },
  description: 'Editor LaTeX en tu navegador, con tus documentos en tu carpeta y un motor de compilación propio.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <body id="root">
        <AppWrappers>{children}</AppWrappers>
      </body>
    </html>
  );
}
