-- Catálogo local, por equipo o MRI-US (identificadores de texto).
-- Los proyectos tienen UUID global y cada equipo los ve mediante su vista.
CREATE TABLE IF NOT EXISTS paper_proyectos (
  proyecto_id uuid NOT NULL REFERENCES proyectos(id) ON DELETE CASCADE,
  paper_id text NOT NULL,
  PRIMARY KEY (proyecto_id, paper_id)
);
CREATE INDEX IF NOT EXISTS paper_proyectos_paper_idx ON paper_proyectos(paper_id);
