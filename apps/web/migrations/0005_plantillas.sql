-- 0005_plantillas — biblioteca de plantillas (Etapa 3).
-- Los archivos viven en el volumen de datos; aquí solo los metadatos.
CREATE TABLE IF NOT EXISTS plantillas (
  id text PRIMARY KEY, -- id de la carpeta en app-data/plantillas
  nombre text NOT NULL,
  descripcion text NOT NULL DEFAULT '',
  origen text NOT NULL DEFAULT 'overleaf' CHECK (origen IN ('overleaf', 'propia', 'demostracion')),
  licencia text NOT NULL DEFAULT '',
  etiquetas text[] NOT NULL DEFAULT '{}',
  archivo_principal text NOT NULL DEFAULT 'main.tex',
  motor text NOT NULL DEFAULT 'pdflatex',
  veces_usada integer NOT NULL DEFAULT 0,
  creado_en timestamptz NOT NULL DEFAULT now(),
  eliminado_en timestamptz
);
