import React, { ReactNode } from 'react';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { IdiomaProvider } from '@/i18n/Idioma';
import { inicial, preferencia } from '@/i18n/idiomas';
import AppWrappers from './AppWrappers';

export const metadata: Metadata = {
  title: {
    default: 'LaTeX Local',
    template: '%s · LaTeX Local',
  },
  description: 'Editor LaTeX en tu navegador, con tus documentos en tu carpeta y un motor de compilación propio.',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const idioma = inicial((await cookies()).get(preferencia)?.value, process.env.LATEX_LANGUAGE);
  return (
    <html lang={idioma}>
      <body id="root">
        <IdiomaProvider inicial={idioma}><AppWrappers>{children}</AppWrappers></IdiomaProvider>
      </body>
    </html>
  );
}
