CREATE TABLE reuniones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proyecto_id uuid NOT NULL REFERENCES proyectos(id) ON DELETE CASCADE,
  creador uuid NOT NULL REFERENCES usuarios(id),
  titulo text NOT NULL,
  config jsonb NOT NULL,
  fin timestamptz NOT NULL,
  estado text NOT NULL DEFAULT 'abierta' CHECK (estado IN ('abierta','confirmada','cancelada')),
  horario timestamptz,
  creado timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reuniones_activas ON reuniones(proyecto_id, fin);
CREATE TABLE reunion_respuestas (
  reunion_id uuid NOT NULL REFERENCES reuniones(id) ON DELETE CASCADE,
  usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  bloques jsonb,
  visto text,
  PRIMARY KEY(reunion_id,usuario_id)
);
