import postgres from 'postgres';

/* Conexión única por proceso, creada al primer uso: en tiempo de build no hay
   DATABASE_URL y el esquema lo aplican las migraciones numeradas antes de
   arrancar la aplicación. */
declare global {
  // eslint-disable-next-line no-var
  var __latex_db: postgres.Sql | undefined;
}

function crear(): postgres.Sql {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL no está definida. Revisa el .env de la instalación.');
  return postgres(url, { max: 10, idle_timeout: 20 });
}

function cliente(): postgres.Sql {
  if (!globalThis.__latex_db) globalThis.__latex_db = crear();
  return globalThis.__latex_db;
}

/* Proxy perezoso: la primera consulta (o propiedad) abre la conexión real.
   El objetivo del proxy ES una función, porque `db\`…\`` invoca al proxy y
   JavaScript solo deja llamar a proxies cuyo target es callable. */
export const db: postgres.Sql = new Proxy((() => undefined) as unknown as postgres.Sql, {
  get(_destino, propiedad) {
    const valor = Reflect.get(cliente(), propiedad);
    return typeof valor === 'function' ? valor.bind(cliente()) : valor;
  },
  apply(_destino, _este, argumentos) {
    return Reflect.apply(cliente() as unknown as (...a: unknown[]) => unknown, cliente(), argumentos);
  },
});
