-- 0007_asistente_ia — conversaciones, mensajes y contadores de gasto (Etapa 5).
CREATE TABLE IF NOT EXISTS conversaciones_ia (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proyecto_id uuid REFERENCES proyectos(id) ON DELETE CASCADE,
  titulo text NOT NULL DEFAULT 'Nueva conversación',
  proveedor_id uuid REFERENCES proveedores_ia(id) ON DELETE SET NULL,
  modelo text NOT NULL DEFAULT '',
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS conversaciones_ia_proyecto_idx ON conversaciones_ia (proyecto_id, actualizado_en DESC);

CREATE TABLE IF NOT EXISTS mensajes_ia (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversacion_id uuid NOT NULL REFERENCES conversaciones_ia(id) ON DELETE CASCADE,
  rol text NOT NULL CHECK (rol IN ('usuario', 'asistente', 'sistema')),
  contenido text NOT NULL,
  tokens_entrada integer,
  tokens_salida integer,
  costo_estimado_usd numeric(10, 6),
  envio_autorizado boolean NOT NULL DEFAULT false,
  creado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mensajes_ia_conversacion_idx ON mensajes_ia (conversacion_id, creado_en);

-- Contador del límite de gasto por proveedor y mes (RFC-E5 límite mensual).
CREATE TABLE IF NOT EXISTS uso_ia (
  proveedor_id uuid NOT NULL REFERENCES proveedores_ia(id) ON DELETE CASCADE,
  periodo text NOT NULL, -- AAAA-MM
  tokens_entrada bigint NOT NULL DEFAULT 0,
  tokens_salida bigint NOT NULL DEFAULT 0,
  costo_estimado_usd numeric(12, 6) NOT NULL DEFAULT 0,
  envios integer NOT NULL DEFAULT 0,
  PRIMARY KEY (proveedor_id, periodo)
);
