-- 0010_proveedores_ia_roles — proveedor principal y de respaldo, llamada sin
-- llave, catálogo vigente y estado de verificación (PRD 00-21).
-- Es aditiva: las instalaciones con los siete proveedores de la versión
-- anterior conservan sus filas, sus claves y su comportamiento.

-- El tipo admite Google Gemini (API generativelanguage). Se elimina la
-- restricción de tipo por su definición, no por su nombre generado.
DO $$
DECLARE
  restriccion text;
BEGIN
  FOR restriccion IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'proveedores_ia'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%tipo%'
  LOOP
    EXECUTE format('ALTER TABLE proveedores_ia DROP CONSTRAINT %I', restriccion);
  END LOOP;
END $$;
ALTER TABLE proveedores_ia ADD CONSTRAINT proveedores_ia_tipo_check
  CHECK (tipo IN ('anthropic', 'openai', 'openai_compatible', 'google'));

-- Un solo proveedor ocupa cada rol; los demás quedan en 'ninguno'.
ALTER TABLE proveedores_ia ADD COLUMN IF NOT EXISTS rol text NOT NULL DEFAULT 'ninguno'
  CHECK (rol IN ('ninguno', 'principal', 'respaldo'));
CREATE UNIQUE INDEX IF NOT EXISTS proveedores_ia_rol_unico_idx
  ON proveedores_ia (rol) WHERE rol <> 'ninguno';

-- Resultado de la última verificación (consulta al catálogo o prueba).
ALTER TABLE proveedores_ia ADD COLUMN IF NOT EXISTS estado text NOT NULL DEFAULT 'sin_probar'
  CHECK (estado IN ('sin_probar', 'ok', 'error'));
ALTER TABLE proveedores_ia ADD COLUMN IF NOT EXISTS ultimo_error text;
ALTER TABLE proveedores_ia ADD COLUMN IF NOT EXISTS ultima_prueba_en timestamptz;

-- Identifica a los proveedores preconfigurados para sembrar los nuevos una
-- sola vez. Los agregados a mano lo dejan en nulo y son los únicos que se
-- pueden eliminar.
ALTER TABLE proveedores_ia ADD COLUMN IF NOT EXISTS preset_clave text;
UPDATE proveedores_ia p SET preset_clave = s.clave
FROM (VALUES
  ('Anthropic (Claude)', 'anthropic'),
  ('OpenAI (GPT)', 'openai'),
  ('DeepSeek', 'deepseek'),
  ('Moonshot (Kimi)', 'moonshot'),
  ('Z.AI (GLM)', 'zai'),
  ('Ollama (local)', 'ollama'),
  ('LM Studio (local)', 'lmstudio')
) AS s(nombre, clave)
WHERE p.nombre = s.nombre
  AND p.creado_en = (SELECT min(q.creado_en) FROM proveedores_ia q WHERE q.nombre = p.nombre);
CREATE UNIQUE INDEX IF NOT EXISTS proveedores_ia_preset_clave_idx ON proveedores_ia (preset_clave);

-- Quién contestó cada mensaje del asistente.
ALTER TABLE mensajes_ia ADD COLUMN IF NOT EXISTS proveedor_id uuid REFERENCES proveedores_ia(id) ON DELETE SET NULL;
ALTER TABLE mensajes_ia ADD COLUMN IF NOT EXISTS rol_usado text
  CHECK (rol_usado IN ('principal', 'respaldo', 'elegido', 'automatico'));
