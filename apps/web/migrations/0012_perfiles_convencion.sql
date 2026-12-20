-- Perfiles de convención para la migración (PRD 00-24, RF-E8-09 y CP-E8-27):
-- la tabla rol -> carpeta se guarda con nombre para reutilizarla. Aditiva.
CREATE TABLE IF NOT EXISTS perfiles_convencion (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre text UNIQUE NOT NULL,
  perfil jsonb NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT now()
);
