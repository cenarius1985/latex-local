-- 0004_git — bitácora de operaciones de Git (Etapa 2).
CREATE TABLE IF NOT EXISTS git_operaciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proyecto_id uuid REFERENCES proyectos(id) ON DELETE CASCADE,
  usuario_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  tipo text NOT NULL CHECK (tipo IN ('commit', 'rama', 'etiqueta', 'restaurar', 'push', 'pull', 'merge', 'activar', 'clonar', 'deshacer')),
  referencia text NOT NULL DEFAULT '',
  mensaje text NOT NULL DEFAULT '',
  estado text NOT NULL DEFAULT 'ok' CHECK (estado IN ('ok', 'error', 'revertida')),
  detalle jsonb NOT NULL DEFAULT '{}'::jsonb,
  creado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS git_operaciones_proyecto_idx ON git_operaciones (proyecto_id, creado_en DESC);
