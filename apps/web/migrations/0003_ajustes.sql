-- 0003_ajustes — preferencias y credenciales cifradas de terceros (Etapas 1, 2, 5 y 6).
CREATE TABLE IF NOT EXISTS ajustes_generales (
  clave text PRIMARY KEY,
  valor jsonb NOT NULL,
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS conexiones_git (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proveedor text NOT NULL CHECK (proveedor IN ('local', 'github', 'gitea')),
  nombre text NOT NULL,
  url_base text NOT NULL DEFAULT '',
  usuario text NOT NULL DEFAULT '',
  token_cifrado text,
  creado_en timestamptz NOT NULL DEFAULT now(),
  ultimo_uso_en timestamptz
);

CREATE TABLE IF NOT EXISTS proveedores_ia (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre text NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('anthropic', 'openai', 'openai_compatible')),
  url_base text NOT NULL,
  es_local boolean NOT NULL DEFAULT false,
  credencial_cifrado text,
  modelo_predeterminado text NOT NULL DEFAULT '',
  limite_mensual_usd numeric(10, 2),
  autorizado_para_documentos boolean NOT NULL DEFAULT false,
  creado_en timestamptz NOT NULL DEFAULT now()
);

-- Conexión con la nube compartida: Neon o Supabase (Etapa 6).
-- cadena_cifrada guarda la cadena de conexión con su contraseña;
-- token_cifrado guarda el token de miembro asignado en la nube.
CREATE TABLE IF NOT EXISTS conexiones_nube (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proveedor text NOT NULL CHECK (proveedor IN ('neon', 'supabase')),
  nombre text NOT NULL DEFAULT 'Nube',
  cadena_cifrada text NOT NULL,
  token_cifrado text,
  miembro_id uuid,
  intervalo_sondeo_seg integer NOT NULL DEFAULT 5
    CHECK (intervalo_sondeo_seg BETWEEN 3 AND 60),
  ultimo_envio_en timestamptz,
  ultimo_pull_en timestamptz,
  ultimo_error text,
  ultimo_error_en timestamptz,
  creado_en timestamptz NOT NULL DEFAULT now()
);
