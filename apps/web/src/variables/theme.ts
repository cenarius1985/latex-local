import { extendTheme, ThemeConfig } from '@chakra-ui/react';

/* Tema Chakra de Horizon UI (variante de DATA-TRACK, adaptada).
   La paleta y las fuentes son las de la interfaz original de Horizon. */
const config: ThemeConfig = {
  initialColorMode: 'system',
  useSystemColorMode: false,
};

const theme = extendTheme({
  config,
  colors: {
    brand: {
      50: '#EEDFFB',
      100: '#DCBFF7',
      200: '#B99FF3',
      300: '#977EEF',
      400: '#745EEB',
      500: '#422AFB',
      600: '#3311DB',
      700: '#02044A',
      800: '#010333',
      900: '#00021F',
    },
    navy: {
      50: '#d0dcfb',
      100: '#aac0fe',
      200: '#a3b9f8',
      300: '#728fea',
      400: '#3652ba',
      500: '#1b3bbb',
      600: '#24388f',
      700: '#1B254B',
      800: '#111c44',
      900: '#0b1437',
    },
    gray: {
      100: '#FAFCFE',
      700: '#431d1d',
    },
  },
  fonts: {
    heading: "'Poppins', sans-serif",
    body: "'DM Sans', sans-serif",
  },
});

export default theme;
