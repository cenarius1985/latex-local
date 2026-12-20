-- Papers/artículos de investigación (módulo migrado de MRI-US, 2026-12-20):
-- catálogo bibliográfico del usuario, independiente de los proyectos LaTeX.
-- El PDF de cada paper NO va a la nube (capa gratuita, decisión de Fernando):
-- se guarda en la carpeta local data/papers del host; la base guarda solo el
-- nombre original del archivo. Esquema postgres llano, válido también si
-- DATABASE_URL apunta a Supabase o Neon según las configuraciones. Aditiva.
CREATE TABLE IF NOT EXISTS papers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero int NOT NULL UNIQUE,
  nombre text NOT NULL,
  anio int NOT NULL,
  titulo text NOT NULL,
  autores text[] NOT NULL DEFAULT '{}',
  resumen text,
  palabras_clave text[] NOT NULL DEFAULT '{}',
  url_articulo text,
  archivo_nombre text,
  revista text,
  volumen text,
  paginas text,
  doi text,
  fecha_publicacion text,
  categoria text NOT NULL,
  estado text NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

-- Ejemplo real: el primero de la página de papers de MRI-US (Majumdar 1997,
-- numero 1, leído de su base). Sin PDF adjunto: el archivo se sube localmente
-- desde la aplicación cuando se quiera (así no se baja nada de la nube).
INSERT INTO papers (numero, nombre, anio, titulo, autores, resumen, palabras_clave,
  url_articulo, revista, volumen, paginas, doi, fecha_publicacion, categoria, estado)
SELECT 1, 'S. MAJUMDAR', 1997,
  'Correlation of Trabecular Bone Structure with Age, Bone Mineral Density, and Osteoporotic Status: In Vivo Studies in the Distal Radius Using High Resolution Magnetic Resonance Imaging',
  ARRAY['S. MAJUMDAR','H.K. GENANT','S. GRAMPP','D.C. NEWITT','V.-H. TRUONG','J.C. LIN','and A. MATHUR'],
  $resumen$Se obtuvieron imágenes de resonancia magnética (RM) de alta resolución del radio distal a 1.5 Tesla en mujeres premenopáusicas normales, posmenopáusicas normales y posmenopáusicas osteoporóticas. La resolución de la imagen fue de 156 µm en el plano y 700 µm en la dirección del corte*; el tiempo total de adquisición de la imagen fue de aproximadamente 16 minutos. Se utilizó una técnica de umbralización basada en la intensidad para segmentar las imágenes en hueso trabecular y médula, respectivamente. Se emplearon extensiones de técnicas estereológicas estándar para derivar medidas de la estructura del hueso trabecular a partir de estas imágenes segmentadas.

Los parámetros calculados incluyeron medidas aparentes de la fracción de volumen de hueso trabecular, el grosor trabecular, el espaciado trabecular y el número trabecular. También se derivaron parámetros de textura basados en fractales, como la dimensión de conteo de cajas (box-counting). La densidad mineral ósea (DMO) trabecular y el contenido mineral óseo (CMO) cortical se midieron en el radio distal mediante tomografía cuantitativa computarizada periférica (pQCT). En un subconjunto de pacientes, se midió la DMO trabecular espinal mediante tomografía cuantitativa computarizada (QCT).

Se examinaron las correlaciones entre los índices de la estructura del hueso trabecular medidos a partir de estas imágenes de RM de alta resolución, la edad, la DMO y el estado de fractura osteoporótica. El CMO cortical y la DMO trabecular en el radio distal, la DMO espinal, la fracción de volumen de hueso trabecular, el grosor trabecular, el número trabecular y la dimensión fractal disminuyeron con la edad. El espaciado trabecular mostró el mayor cambio porcentual y aumentó con la edad. Además, se evidenciaron diferencias significativas en la DMO espinal, la DMO trabecular radial, la fracción de volumen de hueso trabecular y el espaciado trabecular, y el número trabecular entre las mujeres posmenopáusicas sin fractura y las posmenopáusicas osteoporóticas.

El espaciado trabecular y el número trabecular mostraron una correlación moderada con la DMO trabecular radial, pero se correlacionaron débilmente con el CMO cortical radial. Las imágenes de RM de alta resolución, una herramienta potencialmente útil para cuantificar la estructura trabecular in vivo, pueden tener aplicaciones para comprender y evaluar los cambios esqueléticos relacionados con la edad y la osteoporosis. (J Bone Miner Res 1997;12:111–118)$resumen$,
  ARRAY['Tomografía Cuantitativa Computarizada (QCT y pQCT)','Osteoporosis','Hueso trabecular'],
  'https://pubmed.ncbi.nlm.nih.gov/9240733/',
  'JOURNAL OF BONE AND MINERAL RESEARCH', '12', '1-8',
  '10.1359/jbmr.1997.12.1.111', '1996-03-12', 'Medicina', 'Publicado'
WHERE NOT EXISTS (SELECT 1 FROM papers WHERE numero = 1);
