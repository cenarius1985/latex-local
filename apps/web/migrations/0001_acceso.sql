-- 0001_acceso — cuentas, sesiones, recuperación e invitaciones (Etapa 1).
CREATE TABLE IF NOT EXISTS usuarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  correo text NOT NULL UNIQUE,
  nombre text NOT NULL DEFAULT '',
  clave_hash text NOT NULL,
  rol_instalacion text NOT NULL DEFAULT 'miembro'
    CHECK (rol_instalacion IN ('dueno', 'miembro')),
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  desactivado_en timestamptz
);

CREATE TABLE IF NOT EXISTS sesiones (
  id text PRIMARY KEY, -- resumen SHA-256 del token; el token solo vive en la cookie
  usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  creado_en timestamptz NOT NULL DEFAULT now(),
  expira_en timestamptz NOT NULL,
  ultimo_uso_en timestamptz NOT NULL DEFAULT now(),
  agente text NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS sesiones_usuario_idx ON sesiones (usuario_id);
CREATE INDEX IF NOT EXISTS sesiones_expira_idx ON sesiones (expira_en);

CREATE TABLE IF NOT EXISTS claves_recuperacion (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  hash text NOT NULL,
  usada_en timestamptz,
  creada_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS claves_recuperacion_usuario_idx ON claves_recuperacion (usuario_id);

CREATE TABLE IF NOT EXISTS invitaciones (
  codigo_hash text PRIMARY KEY,
  creado_por uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  creado_en timestamptz NOT NULL DEFAULT now(),
  expira_en timestamptz NOT NULL,
  usado_por uuid REFERENCES usuarios(id),
  usado_en timestamptz
);

-- Bloqueo por intentos fallidos (RF-E1-04): 5 intentos en 15 minutos
-- bloquean 15 minutos, por cuenta y por dirección de origen.
CREATE TABLE IF NOT EXISTS bloqueos_login (
  clave text PRIMARY KEY, -- 'correo:normalizado' o 'ip:direccion'
  intentos integer NOT NULL DEFAULT 0,
  bloqueado_hasta timestamptz,
  ultimo_intento_en timestamptz NOT NULL DEFAULT now()
);
