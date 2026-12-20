# PRD — Etapa 3: Plantillas

> Estado: 📝 borrador — la etapa la corrige y completa el [PRD 25](../00-arquitectura/25-prd-plantillas-vista-previa-y-primera-credencial.md) (biblioteca persistente en `data/plantillas`, vista previa con POST, ZIP de macOS, avisos con SweetAlert2 y demostraciones que nacen con su vista previa compilada), ya implementado y verificado
> **Fecha:** 2026-12-19 · Relacionados: [PRD general](../00-arquitectura/10-prd-general.md) · [PRD Etapa 1](../00-arquitectura/12-prd-etapa-1-plataforma-web.md) · [Flujos principales](../00-arquitectura/04-flujos-principales.md) · [Decisiones (ADR)](../00-arquitectura/05-decisiones-adr.md)

## 1. Problema

Cada documento parte de cero. Overleaf ofrece miles de plantillas, pero se descargan como ZIP que hay que descomprimir, revisar y compilar a mano, sin saber cuál es el archivo principal ni con qué motor compilan, y una vez descargadas se pierden en una carpeta. El usuario pidió cargar esos ZIP, usarlos, descargarlos y conservarlos en una página de plantillas para reutilizarlos en otros proyectos.

## 2. Persona objetivo

El autor que parte de una plantilla de tesis, artículo o informe y la reutiliza en varios documentos, y también quien quiere guardar su propio proyecto como punto de partida de los siguientes.

## 3. Recorrido de uso (feliz)

1. Descarga el ZIP de la plantilla desde Overleaf.
2. En Plantillas, la importa arrastrando el archivo.
3. La aplicación valida el ZIP, detecta el archivo principal y el motor; si hay varios candidatos, el usuario elige en un diálogo.
4. La plantilla aparece en la biblioteca con nombre, etiquetas, licencia y vista previa.
5. Con "Usar en proyecto nuevo" se crea el proyecto y se abre el editor.
6. Con "Descargar" recupera el ZIP cuando quiere.
7. Desde uno de sus proyectos, lo guarda como plantilla.

## 4. Alcance

### Incluye

- Importación de ZIP validada por el motor antes de extraer nada: sin rutas que escapen, sin enlaces simbólicos y con límites de tamaño y de cantidad de archivos.
- Manejo de la carpeta contenedora que Overleaf agrega: su contenido pasa a la raíz de la plantilla.
- Detección del archivo principal: archivos `.tex` de la raíz que contengan `\documentclass`, con el comentario mágico `% !TeX program` como primera pista.
- Detección del motor: `xelatex` si usa `fontspec` o fuentes del sistema, `lualatex` si usa código Lua y `pdflatex` en el resto.
- Biblioteca con tarjeta por plantilla: miniatura de la primera página, nombre, descripción, etiquetas, licencia, origen y veces usada.
- Vista previa compilada por el worker en una carpeta temporal, sin tocar ningún proyecto.
- "Usar en proyecto nuevo", que copia la plantilla sin modificarla.
- "Añadir a un proyecto existente", en una subcarpeta y sin sobrescribir.
- Descarga como ZIP y guardado de un proyecto propio como plantilla.
- Edición de metadatos y eliminación de plantillas.
- Plantillas de demostración escritas para el proyecto: artículo, tesis, informe y presentación con Beamer.
- Búsqueda y filtro por etiquetas.

### No incluye (en esta etapa)

- Descarga automática desde la galería de Overleaf, que exige cuenta y no se pidió.
- Distribución de plantillas de terceros dentro del repositorio, porque sus licencias son distintas.
- Parámetros para generar variantes de una plantilla y plantillas compartidas en la nube, que quedan en el backlog.

| ID | Requisito | Prioridad |
|---|---|---|
| RF-E3-01 | Importar un ZIP y verlo en la biblioteca | Must |
| RF-E3-02 | Un ZIP inválido o malicioso se rechaza antes de tocar nada | Must |
| RF-E3-03 | Detección del archivo principal con elección asistida | Must |
| RF-E3-04 | Detección del motor a partir de pistas explícitas | Must |
| RF-E3-05 | Vista previa compilada en carpeta temporal | Must |
| RF-E3-06 | Usar una plantilla en un proyecto nuevo | Must |
| RF-E3-07 | Añadir una plantilla a un proyecto existente sin sobrescribir | Should |
| RF-E3-08 | Descargar una plantilla como ZIP | Must |
| RF-E3-09 | Guardar un proyecto propio como plantilla | Must |
| RF-E3-10 | Metadatos: nombre, descripción, etiquetas, licencia y origen | Must |
| RF-E3-11 | Plantillas de demostración propias del proyecto | Should |
| RF-E3-12 | Búsqueda y filtro por etiquetas | Should |
| RF-E3-13 | La plantilla original no se modifica al usarse | Must |
| RF-E3-14 | La carpeta contenedora de Overleaf se maneja de forma transparente | Must |

### Dependencias

Etapa 1. Si la Etapa 2 ya está lista, el proyecto creado desde una plantilla nace con Git activado; si no, se activa después.

### Riesgos

R-09 (ZIP ajeno con rutas maliciosas o archivo principal ambiguo).

## 5. Diagrama — de la plantilla al proyecto

```
 subir ZIP
    │
    ▼
 latex-engine: valida (rutas, enlaces, tamaño) ──► extrae a una carpeta temporal
    │
    ▼
 detectar archivo principal y motor ──► varios candidatos ──► diálogo de elección
    │
    ▼
 worker: compila la vista previa en carpeta temporal ──► miniatura
    │
    ▼
 biblioteca (volumen app-data): carpeta de la plantilla + metadatos en la tabla plantillas
    │
    ├── "Usar en proyecto nuevo" ──► copia a projects/ ──► instantánea "al abrir" ──► editor
    ├── "Añadir a proyecto"     ──► copia a una subcarpeta, sin sobrescribir
    └── "Descargar"             ──► ZIP generado por el motor
```

## 6. Casos de prueba

| # | Caso | Esperado | Evidencia |
|---|---|---|---|
| CP-E3-01 | Importar el ZIP real de una plantilla de Overleaf (descargado como prueba) | Aparece en la biblioteca con vista previa | Captura y carpeta |
| CP-E3-02 | Importar un ZIP con una ruta `../` o un enlace simbólico | Se rechaza con mensaje y no queda nada escrito | Respuesta y lista de carpetas |
| CP-E3-03 | Importar un ZIP con tres archivos `.tex` con `\documentclass` | El diálogo ofrece los tres y respeta la elección | Captura |
| CP-E3-04 | Importar una plantilla que usa `fontspec` | El motor detectado es `xelatex` y compila | Registro de compilación |
| CP-E3-05 | Usar una plantilla en dos proyectos seguidos y modificar el primero | El segundo proyecto conserva la plantilla intacta | Comparación de archivos |
| CP-E3-06 | Añadir una plantilla a un proyecto que ya tiene un archivo con el mismo nombre | Nada se sobrescribe; se informa | Contenido del archivo previo |
| CP-E3-07 | Descargar una plantilla y comparar con el ZIP original | Los fuentes coinciden | Comparación de contenido |
| CP-E3-08 | Guardar un proyecto propio como plantilla y usarla | La plantilla reproduce el proyecto | Captura |
| CP-E3-09 | Importar un ZIP que no compila | Queda marcada "por revisar" y se muestra el error | Captura |
| CP-E3-10 | Buscar por etiqueta y filtrar la biblioteca | Solo aparecen las plantillas esperadas | Captura |

## 7. Criterios de aceptación

- [ ] CP-E3-01 a CP-E3-10 ejecutados con evidencia.
- [ ] La página de plantillas permite importar, usar, descargar y reutilizar, tal como pidió el usuario.
- [ ] El repositorio no contiene plantillas de terceros ni documentos personales.
- [ ] La documentación del módulo y la actualización están publicadas en este vault.
- [ ] Este PRD pasa a ✅ aprobado.
