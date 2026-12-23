ALTER TABLE usuarios ADD COLUMN provisional_hasta timestamptz,
  ADD CONSTRAINT invitado_local CHECK (NOT invitado OR
    (rol_instalacion='miembro' AND debe_cambiar_clave=(provisional_hasta IS NOT NULL)));
