-- Las claves anteriores conservan sus permisos. Las nuevas requieren vencimiento.
ALTER TABLE claves_api
  ADD COLUMN lectura boolean NOT NULL DEFAULT true,
  ADD COLUMN escritura boolean NOT NULL DEFAULT true,
  ADD COLUMN compilar boolean NOT NULL DEFAULT true,
  ADD COLUMN vence_en timestamptz,
  ADD COLUMN borrador boolean NOT NULL DEFAULT false,
  ADD COLUMN aprobada_por uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  ADD COLUMN limite integer NOT NULL DEFAULT 60 CHECK (limite BETWEEN 1 AND 120),
  ADD COLUMN ventana timestamptz,
  ADD COLUMN solicitudes integer NOT NULL DEFAULT 0,
  ADD CONSTRAINT mcp_permisos CHECK (lectura OR (compilar AND NOT escritura));

CREATE INDEX claves_mcp_proyecto ON claves_api(proyecto_id, creado_en DESC);
CREATE TABLE auditoria_mcp (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  clave_id uuid NOT NULL REFERENCES claves_api(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES usuarios(id) ON DELETE SET NULL,
  accion text NOT NULL,
  archivo text,
  estado integer NOT NULL,
  fecha timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX auditoria_mcp_clave ON auditoria_mcp(clave_id, fecha DESC);
