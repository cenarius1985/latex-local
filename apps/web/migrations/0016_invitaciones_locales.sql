-- Los códigos generales conservan su alcance. Los de proyecto solo sirven para el correo indicado.
ALTER TABLE usuarios ADD COLUMN invitado boolean NOT NULL DEFAULT false;
ALTER TABLE invitaciones ADD COLUMN proyecto_id uuid REFERENCES proyectos(id) ON DELETE CASCADE,
  ADD COLUMN correo text,
  ADD CONSTRAINT destino_completo CHECK ((proyecto_id IS NULL) = (correo IS NULL));
