-- Claves personales limitadas a un proyecto; solo se conserva SHA-256.
CREATE TABLE IF NOT EXISTS claves_api (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  proyecto_id uuid NOT NULL REFERENCES proyectos(id) ON DELETE CASCADE,
  nombre text NOT NULL,
  hash text NOT NULL UNIQUE,
  prefijo text NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT now(),
  ultimo_uso_en timestamptz,
  revocado_en timestamptz
);
CREATE INDEX IF NOT EXISTS claves_api_usuario_idx ON claves_api (usuario_id, revocado_en);
