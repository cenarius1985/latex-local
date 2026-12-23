import { configDefaults, defineConfig } from 'vitest/config';

// El build standalone de Next incluye copias de los archivos de prueba.
export default defineConfig({
  test: { exclude: [...configDefaults.exclude, '**/.next/**'] },
});
