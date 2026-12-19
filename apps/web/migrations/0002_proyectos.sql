-- 0002_proyectos — registro propio de la aplicación (Etapa 1).
-- La carpeta y su .latex-local/ siguen siendo del motor; esta tabla señala.
CREATE TABLE IF NOT EXISTS proyectos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre text NOT NULL,
  carpeta text NOT NULL UNIQUE, -- relativa al volumen projects
  enlazada boolean NOT NULL DEFAULT false,
  archivo_principal text NOT NULL DEFAULT 'main.tex',
  motor text NOT NULL DEFAULT 'pdflatex'
    CHECK (motor IN ('pdflatex', 'xelatex', 'lualatex', 'latex-dvips')),
  archivado_en timestamptz,
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  ultimo_acceso_en timestamptz NOT NULL DEFAULT now(),
  auto_commit text NOT NULL DEFAULT 'apagado'
    CHECK (auto_commit IN ('apagado', 'por_cambios', 'por_minutos', 'al_cerrar')),
  nube_id uuid
);

CREATE INDEX IF NOT EXISTS proyectos_activos_idx ON proyectos (archivado_en);
