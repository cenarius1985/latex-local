CREATE TABLE reunion_correos (
  reunion_id uuid NOT NULL REFERENCES reuniones(id) ON DELETE CASCADE,
  usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  intentos integer NOT NULL DEFAULT 0,
  siguiente timestamptz NOT NULL DEFAULT now(),
  aceptado timestamptz,
  PRIMARY KEY (reunion_id,usuario_id)
);
CREATE INDEX reunion_correos_pendientes ON reunion_correos(siguiente)
  WHERE aceptado IS NULL AND intentos < 5;
