-- Ninguna clave existente recibe capacidades nuevas.
ALTER TABLE claves_api ADD COLUMN permisos text[] NOT NULL DEFAULT '{}',
  ADD CONSTRAINT permisos_mcp_validos CHECK (
    permisos <@ ARRAY['assets','delete','git_read','git_write','pr','merge']
    AND (lectura OR cardinality(permisos)=0)
    AND (NOT borrador OR permisos <@ ARRAY['assets','delete','pr'])
  );
