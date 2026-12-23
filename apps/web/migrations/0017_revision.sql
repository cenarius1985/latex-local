ALTER TABLE proyecto_miembros ADD COLUMN permiso text NOT NULL DEFAULT 'miembro'
  CHECK (permiso IN ('miembro','revisor','lector'));
