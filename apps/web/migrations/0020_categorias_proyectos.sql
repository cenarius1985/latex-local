CREATE TABLE categorias_proyectos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  nombre text NOT NULL CHECK (length(trim(nombre)) BETWEEN 1 AND 60)
);
CREATE UNIQUE INDEX categorias_proyectos_nombre ON categorias_proyectos(usuario_id,lower(nombre));

-- Clasificar no altera la carpeta física, los permisos ni el catálogo de papers.
CREATE TABLE proyectos_en_categoria (
  categoria_id uuid NOT NULL REFERENCES categorias_proyectos(id) ON DELETE CASCADE,
  proyecto_id uuid NOT NULL REFERENCES proyectos(id) ON DELETE CASCADE,
  PRIMARY KEY (categoria_id, proyecto_id)
);
CREATE INDEX categorias_por_proyecto ON proyectos_en_categoria(proyecto_id);
