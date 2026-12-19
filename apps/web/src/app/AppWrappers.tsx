'use client';

import React, { ReactNode } from 'react';
import { ChakraProvider } from '@chakra-ui/react';
import theme from '@/variables/theme';
// Fuentes autoalojadas: sin CDN, la aplicación funciona sin internet.
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/700.css';
import '@fontsource/poppins/500.css';
import '@fontsource/poppins/600.css';
import '@fontsource/poppins/700.css';
import 'styles/App.css';
import 'styles/index.css';

/* Marco de Horizon UI sobre Chakra UI (línea 2), igual que la base de
   DATA-TRACK. Se copió de src/app/AppWrappers.tsx de Datacef/DATA-TRACK
   (commit 9cfff89) y se simplificó: sin PWA ni proveedores de Supabase. */
export default function AppWrappers({ children }: { children: ReactNode }) {
  return (
    <ChakraProvider theme={theme} resetCSS={false}>
      {children}
    </ChakraProvider>
  );
}
