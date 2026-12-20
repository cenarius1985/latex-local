# PRD — Cargar un proyecto existente y ordenarlo a la convención (migración)

> Estado: 🔍 en revisión — aprobado el 2026-12-19 (D1 a D5 según la recomendación) e implementado y verificado el 2026-12-20 (ver [la nota de actualización](../98-actualizaciones/2026-12-20-migrar-y-ordenar-proyectos.md)): (D1) la convención de LaTeX Local ampliada como perfil editable y guardable; (D2) siempre en un proyecto nuevo, la fuente nunca se modifica; (D3) compuerta estricta por compilación comparada; (D4) renombrar solo lo necesario; (D5) lo que el principal no usa no se copia y se lista, con casilla para incluirlo en `otros/`. D6 a D10 se dieron por buenas con su recomendación.
> **Fecha:** 2026-12-19 · Relacionados: [PRD 22: Archivos, carpetas y búsqueda](../00-arquitectura/22-prd-archivos-carpetas-y-busqueda.md) · [PRD 23: Adaptación a proyectos reales](../00-arquitectura/23-prd-adaptacion-a-proyectos-reales.md) (compilar sin retoques: hecho) · [PRD Etapa 3: Plantillas](../00-arquitectura/14-prd-etapa-3-plantillas.md) · [PRD Etapa 1: Plataforma web](../00-arquitectura/12-prd-etapa-1-plataforma-web.md) · [Mapeo de reutilización](../00-arquitectura/06-mapeo-de-reutilizacion.md) · [Riesgos](../00-arquitectura/08-riesgos-y-plan-de-mitigacion.md)

## 1. Problema

**Objetivo:** que un proyecto LaTeX que ya exista —en un ZIP, en una carpeta del equipo o en una carpeta del servidor— entre en LaTeX Local por dos caminos: **tal cual es**, o **ordenado a la convención de la aplicación**, con sus carpetas y archivos ordenados, lo que haga falta renombrado y todas las rutas de sus documentos actualizadas; y que en los dos el original quede intacto.

**Pedido del usuario (2026-12-19):**

> «si un proyecto no tiene la estructura o convención que espera, tienes que poner un sistema de migración para ordenar carpetas archivos y renombrar si es necesario, actualizar las rutas a las nuevas todo sin tocar la carpeta original de migración, al crear un proyecto debes poder tener la opción de migración o cargar una carpeta o proyecto existente»

Lo primero que pedía ese mensaje —que la copia de un artículo real compilase sin verlo uno obligado a reordenarlo— ya está resuelto ([PRD 23](../00-arquitectura/23-prd-adaptacion-a-proyectos-reales.md), etapa A). Este documento planifica lo segundo.

**Lo que pasa hoy al intentar entrar un proyecto que ya existe:**

| Camino en la pantalla de Proyectos | Qué hace | Qué falla |
|---|---|---|
| «Nuevo proyecto» | Crea desde una plantilla: `main.tex`, `imagenes/` y `capitulos/` | Es el único camino: un proyecto que ya existe empieza con restos que hay que borrar a mano |
| «Importar ZIP» | Llama a la importación de un proyecto llamado `importado-<fecha y hora>` que nunca se creó | Responde 404 «Proyecto no encontrado»: hoy no importa nada |
| «Vincular carpeta» | Solo carpetas de `projects/`; busca el principal con `glob('*.tex')` en la raíz | Con el principal en una subcarpeta deja `main_file` apuntando a un archivo que no existe y compilar falla |
| «Subir archivos» y «Subir carpeta» (árbol del editor) | Suben a un proyecto ya creado | Sirven para completar un proyecto, no para crear uno |
| Ordenar o migrar | — | No existe |

Para subir la copia de prueba del artículo real hizo falta un guion aparte que hiciera a mano lo que un usuario no puede hacer: crear un proyecto vacío, subir los archivos uno a uno por la API, fijar el archivo principal y borrar el `main.tex` vacío y las dos carpetas de la plantilla.

**No hay una sola «estructura que espera la aplicación».** En los propios proyectos del usuario conviven tres convenciones:

| Proyecto | Cómo se ordena |
|---|---|
| LaTeX Local (sus plantillas) | `main.tex` en la raíz, `capitulos/`, `imagenes/`; la bibliografía, `referencias.bib` junto al principal |
| Un artículo con versión en dos idiomas | Una carpeta por idioma con el principal y los capítulos dentro; en la raíz, carpetas compartidas de figuras, tablas, estilos y bibliografía; clase y estilo propios |
| Un formato de revista u organismo | `content/`, `figures/`, `styles/`, `setup/`, `bibliography/` y una carpeta de datos |

Por eso el destino de la migración no puede ser una carpeta fija: es un **perfil** que se elige, se ajusta y se guarda (decisión D1).

## 2. Persona objetivo

El autor que ya tiene uno o varios proyectos escritos —un artículo, una tesis, un formato de revista— en otra herramienta o en una carpeta, y quiere usar LaTeX Local sin reorganizarlos a mano. A veces le basta con que compilen tal cual; a veces quiere además dejarlos ordenados a la convención de la aplicación conservando el original para comparar.

## 3. Recorrido de uso (feliz)

1. En Proyectos, «Nuevo proyecto» abre un diálogo con tres caminos: **desde una plantilla**, **cargar un proyecto existente** y **migrar y ordenar**.
2. **Cargar tal cual:** elige un ZIP, una carpeta de su equipo o una carpeta del servidor. La aplicación la lee sin escribir en ella, encuentra los candidatos a archivo principal (también en subcarpetas), pide elegir si hay varios, propone el motor y las rutas de búsqueda a partir de las pistas del proyecto y deja fuera lo generado y los ocultos. Compila una vez: ve «N páginas» o el diagnóstico antes de entrar al editor. No hay restos de plantilla.
3. **Migrar y ordenar:** mismo origen. La aplicación muestra la convención como una tabla de rol → carpeta, editable, y calcula el plan sin escribir nada.
4. **Vista previa:** movimientos, cambios de nombre, referencias que se reescriben (archivo, línea, antes y después), lo que se deja fuera, lo que no se resuelve y las colisiones. Si el proyecto ya sigue la convención, lo dice.
5. **Migrar:** compila el original y el resultado con el mismo motor y los compara página a página. Si coinciden, crea el proyecto nuevo, muestra el informe y abre el editor con `main.tex` y el PDF. El original no cambia.
6. Si no coinciden, no crea nada: explica la diferencia y ofrece «Cargar sin ordenar».
7. Más adelante, sobre cualquier proyecto ya cargado, la acción **«Ordenar a la convención…»** repite los pasos 3 a 6.

## 4. Alcance

### Incluye

- **Cargar un proyecto existente** desde un ZIP, desde una carpeta elegida en el navegador (reutiliza la subida de carpetas del PRD 22) o desde una carpeta del servidor dentro de `projects/` (vincularla, como hoy, o copiarla a un proyecto nuevo). Sin plantilla debajo, sin generados ni ocultos, con una compilación al terminar.
- **Detección del archivo principal en cualquier carpeta**, con orden de preferencia y diálogo si hay varios. Pistas leídas, nunca ejecutadas: `.latexmkrc` (`TEXINPUTS`, `BIBINPUTS`, `BSTINPUTS`, `$pdf_mode`), comentarios `% !TeX root` y `% !TeX program`, y el nombre del ZIP.
- **Zona de espera:** lo que se carga vive primero fuera del registro de proyectos (no aparece en la lista y se limpia sola); el proyecto solo se crea, y se registra en la base, cuando el usuario confirma.
- **Migración en tres pasos:** analizar (en seco), aplicar en la zona de espera y verificar antes de entregar.
- **Perfil de convención:** tabla rol → carpeta o nombre, editable en el diálogo, guardable («Guardar como perfil») y reutilizable.
- **Reglas de orden, de cambio de nombre y de reescritura de referencias** (detalladas en las decisiones D4 a D6).
- **Verificación por compilación:** original y resultado, mismo motor, comparación de éxito, páginas y texto.
- **Informe de la carga o de la migración**, guardado con el proyecto y reabrible.
- **Avisos con SweetAlert2** en el estilo de la aplicación; la pantalla de Proyectos deja de usar el `confirm()` del navegador.

### Requisitos

| ID | Requisito | Prioridad |
|---|---|---|
| RF-E8-01 | «Nuevo proyecto» ofrece tres caminos en un mismo diálogo: desde una plantilla (como hoy), cargar un proyecto existente y migrar y ordenar | Must |
| RF-E8-02 | Cargar un proyecto existente desde un ZIP, desde una carpeta elegida en el navegador o desde una carpeta del servidor dentro de `projects/` (vincularla o copiarla) | Must |
| RF-E8-03 | Candidatos a archivo principal en cualquier carpeta, con orden de preferencia y diálogo si hay varios; pistas del proyecto para el principal, el motor y las rutas de búsqueda | Must |
| RF-E8-04 | El proyecto cargado no arranca de plantilla (ni `main.tex` vacío ni carpetas de relleno) y guarda las rutas de búsqueda que necesita | Must |
| RF-E8-05 | Lo generado, los respaldos y los ocultos no se importan y quedan anotados en el informe de carga | Must |
| RF-E8-06 | Al terminar de cargar se compila una vez y el resultado se ve antes de entrar al editor | Should |
| RF-E8-07 | La fuente solo se lee: ninguna escritura al ZIP, a la carpeta subida ni a la carpeta vinculada; misma suma de comprobación antes y después | Must |
| RF-E8-08 | Ordenar empieza con una vista previa en seco: movimientos, cambios de nombre, referencias reescritas (archivo, línea, antes y después), excluidos, no resueltos y colisiones; nada se crea hasta confirmar | Must |
| RF-E8-09 | La convención destino es un perfil (rol → carpeta o nombre), editable en el diálogo y guardable para reutilizarlo | Must |
| RF-E8-10 | Reglas de orden: principal a `main.tex` en la raíz; capítulos a `capitulos/`; figuras a `imagenes/`; tablas a `tablas/`; estilos a `estilos/`; bibliografía única activa a `referencias.bib`; estructura interna conservada; lo no clasificable a `otros/`; sin carpetas vacías | Must |
| RF-E8-11 | Cambios de nombre solo donde hacen falta: el principal, la bibliografía única y los nombres que TeX no puede direccionar; mayúsculas y minúsculas de cada referencia ajustadas a las del disco; todo anotado | Must |
| RF-E8-12 | Las referencias se reescriben siguiendo el orden en que TeX las busca; comentarios y cuerpos literales quedan intactos; lo que no se resuelve se deja como estaba y se informa | Must |
| RF-E8-13 | Ordenar nunca modifica su fuente: siempre crea un proyecto nuevo y el original queda intacto para comparar | Must |
| RF-E8-14 | Verificación antes de entregar: original y resultado se compilan con el mismo motor; deben coincidir en éxito y número de páginas, y se informa del texto de cada página | Must |
| RF-E8-15 | «Ordenar a la convención» también disponible sobre un proyecto ya cargado, vinculado o no, y como casilla al cargar | Must |
| RF-E8-16 | El informe de la migración queda guardado con el proyecto, se muestra al terminar y se puede reabrir | Should |
| RF-E8-17 | Avisos con SweetAlert2 en el estilo de la aplicación; sin cuadros del navegador en las pantallas tocadas | Must |
| RF-E8-18 | Carpeta de entrada de solo lectura en el servidor, para cargar o migrar carpetas grandes sin subirlas por el navegador | Could |

### Decisiones

Cada una trae las opciones, la recomendación y el motivo. **D1 a D5 necesitan respuesta; D6 a D10 se dan por buenas con su recomendación si no se objetan.**

**D1 · ¿Qué convención es el destino?** *(necesita respuesta)*

- **(a) La de LaTeX Local, ampliada como perfil** — recomendada. `main.tex` en la raíz; `capitulos/`, `imagenes/`, `tablas/`, `estilos/` (clases, estilos y `.bst`), `otros/`; bibliografía única como `referencias.bib` junto al principal. Solo se crean las carpetas que reciben archivos, así que un proyecto nuevo de plantilla no gana carpetas vacías. La tabla se puede editar en cada migración y guardar como perfil.
- (b) Solo el mínimo: el principal pasa a la raíz y el resto conserva sus nombres de carpeta.
- (c) Otra convención (por ejemplo, la de un organizador anterior propio, con nombres en inglés) definida como perfil.
- Motivo de (a): es la que ya crean las plantillas y la que Referencias espera; con perfiles, (b) y (c) quedan disponibles sin escribir código nuevo.

**D2 · ¿Dónde queda lo ordenado?** *(necesita respuesta)*

- **(a) Siempre en un proyecto nuevo; la fuente nunca se modifica** — recomendada. Con un ZIP o una carpeta subida, el proyecto nuevo es el que se crea. Sobre un proyecto ya cargado, por omisión se llama `<nombre>-ordenado` y el cargado se conserva para comparar.
- (b) En el mismo proyecto cargado, con una instantánea completa antes (se vuelve atrás desde Historial).
- Motivo de (a): es literalmente lo pedido («sin tocar la carpeta original»), la vuelta atrás es archivar el proyecto nuevo, y un proyecto vinculado a una carpeta del disco no puede reordenarse nunca en el sitio. Coste: el espacio de disco mientras coexisten los dos.

**D3 · ¿Cuánto exige la verificación?** *(necesita respuesta)*

- **(a) Compuerta estricta** — recomendada. Original y resultado se compilan con el mismo motor. Deben coincidir en éxito y en número de páginas (bloqueante); el texto de cada página se compara y las páginas distintas se informan, sin bloquear (un `\today` o una marca de tiempo cambian legítimamente). Si el original no compila en LaTeX Local, no se crea el proyecto y se ofrece «Cargar sin ordenar».
- (b) Solo se compila el resultado.
- (c) Sin verificación.
- Motivo de (a): es la única prueba de que el documento no cambió. Sin ella, una referencia que el reescritor no supo seguir se descubre al leer el PDF, semanas después. Coste: dos compilaciones por migración (en la copia real, entre 8 y 23 s cada una).

**D4 · ¿Qué se renombra?** *(necesita respuesta)*

- **(a) Solo lo necesario** — recomendada. El principal pasa a `main.tex`; la bibliografía única activa, a `referencias.bib`; y se corrigen los nombres que TeX no puede direccionar (espacios, letras fuera de ASCII como acentos, símbolos especiales). Todo lo demás conserva su nombre; y las referencias que difieren del disco solo en mayúsculas se ajustan a las del disco (Windows y macOS no distinguen, el contenedor sí).
- (b) Todo, a una norma (`kebab-case`, minúsculas).
- (c) Nada: el principal conserva su nombre.
- Motivo de (a): es «renombrar si es necesario»; cada cambio de nombre aleja el proyecto ordenado de su original y de la memoria de quien lo escribió.

**D5 · ¿Qué pasa con lo que el principal no usa?** *(necesita respuesta)*

Por ejemplo la carpeta del otro idioma, versiones anteriores o figuras sin referencia.
- **(a) No se copia y la vista previa lo lista** — recomendada, con una casilla por carpeta para incluirlo (va a `otros/`). El original lo conserva siempre.
- (b) Se copia todo a `otros/`.
- Motivo de (a): el proyecto ordenado queda con lo que compila; incluir el resto es un clic, no una decisión que volver a hacer después.

**D6 · ¿Cómo quedan las rutas en el texto?** *(recomendación)*

- **(a) Ruta nueva explícita en los archivos del usuario; clases y estilos de terceros sin tocar** — recomendada. En `main.tex` y en los capítulos, cada comando lleva la ruta completa a su nueva ubicación (`\input{capitulos/intro}`, `\includegraphics{imagenes/x}`, `\bibliography{referencias}`, `\documentclass{estilos/mi-clase}`). Una clase o un estilo de terceros no se reescribe (puede construir nombres por sus medios): su carpeta entra en las rutas de búsqueda del proyecto, que se guardan igualmente como red de seguridad.
- (b) Solo rutas de búsqueda, con el texto casi intacto (lo que hacía un organizador anterior, que ataba el proyecto a un coordinador propio).
- Motivo de (a): es «actualizar las rutas a las nuevas» y hace que el resultado compile también fuera de LaTeX Local, salvo lo que dependa de las clases de terceros (limitación documentada).

**D7 · ¿Qué orígenes se ofrecen?** *(recomendación)*

- (a) ZIP, carpeta del navegador y carpeta del servidor dentro de `projects/` — recomendada para empezar.
- (b) Añadir una **carpeta de entrada de solo lectura** (montaje `./importar`, RF-E8-18) para carpetas grandes: el motor no puede escribir en ella ni por error, y no hay que subir cientos de figuras por el navegador.
- Motivo: la copia real (88 archivos) subió en 11 s, con una petición por archivo como hace el navegador; el (b) se deja para cuando un proyecto grande lo pida, porque toca `docker-compose.yml` y `coordinador.py`.

**D8 · ¿Cómo se presenta la creación?** *(recomendación)*

- (a) Un diálogo con tres caminos — recomendada; «Ordenar a la convención…» como acción de la ficha del proyecto para los ya cargados.
- (b) Botones separados en Proyectos («Nuevo», «Cargar existente», «Migrar»).

**D9 · ¿Varios principales en un proyecto?** *(recomendación)*

- (a) Un proyecto por archivo principal — recomendada. En el diálogo se elige cuál es el principal; las demás versiones (por ejemplo el otro idioma) se migran cada una como proyecto propio.
- (b) Varios principales guardados por proyecto con selector rápido: es un cambio de la configuración y de la compilación (ya anotado como fuera de alcance en el PRD 23).

**D10 · ¿Qué ocurre con el ZIP y con los límites?** *(recomendación)*

Se conserva lo que ya existe: 500 MB descomprimidos por ZIP, 50 MB por archivo, la subida de una carpeta en lotes de 500 archivos y la validación de rutas de `SafeStore` (rutas absolutas, `..` y enlaces se rechazan sin escribir nada).

### No incluye (esta pasada)

Reordenar en el sitio un proyecto cargado (D2b); varios principales por proyecto (D9b); ejecutar el `.latexmkrc` (se lee como pista); reescribir clases y estilos de terceros; seguir referencias armadas con macros al vuelo (las detecta la compilación de comparación, no el analizador); corregir documentos que nunca compilaron; importar desde Overleaf por dirección o clonar desde Git (Etapa 2 y Etapa 3); migrar el registro de la versión 0.1.0 (riesgo R-03).

### Dependencias

PRD 22 (carpetas, subida de archivos y carpetas, archivo principal protegido), PRD 23 etapa A (rutas de búsqueda y diagnóstico, ya implementadas) y Etapa 3 (validación del ZIP y biblioteca de plantillas).

### Riesgos

R-09 (ZIP ajeno con rutas maliciosas o principal ambiguo: la validación ya existe en el motor y se añade la elección asistida), R-15 (pérdida de datos: la fuente nunca se escribe y el resultado nace en la zona de espera, por `SafeStore`), R-04 (regresión en «Nuevo proyecto»: el camino de plantilla se prueba igual que hoy) y R-17 (alcance: cuatro etapas cortas con verificación propia).

Riesgo propio de este PRD, para añadir al registro cuando se apruebe: **el documento ordenado difiere del original sin que nadie lo note.** Señal: una figura que falta o una página de más en el PDF ordenado. Mitigación: la compuerta de la decisión D3 y el informe que lista cada referencia sin resolver. Respuesta: no se entrega; se corrige el analizador y se repite.

### Interfaz de programación (propuesta)

Sigue el patrón que el motor ya tiene para ordenar la bibliografía (`/references/organize/preview` y luego `/references/organize`).

| Ruta | Qué hace |
|---|---|
| `POST /api/projects` con `sin_plantilla` | Crea el proyecto sin `main.tex` ni carpetas (arregla el 404 de «Importar ZIP»: hoy importa antes de crear) |
| `GET /api/projects/{nombre}/candidatos` | Candidatos a principal ordenados y pistas (motor, rutas) |
| `POST /api/projects/from-path` | Detecta el principal en cualquier carpeta; con `copiar`, crea un proyecto nuevo sin tocar la carpeta de origen |
| `POST /api/projects/{nombre}/analizar` | Plan en seco: movimientos, nombres, reescrituras, excluidos, sin resolver, colisiones |
| `POST /api/projects/{nombre}/ordenar/vista` y `POST /api/projects/{nombre}/ordenar` | Vista previa y aplicación: escribe el resultado en la zona de espera, compila original y resultado, compara y, si coincide, crea el proyecto y devuelve el informe (409 con el informe si no coincide) |

Módulo nuevo `apps/latex-engine/backend/ordenar.py`: el planificador es una función pura (árboles de archivos y perfil entran; plan sale), sin base de datos ni TeX, para probarlo en milisegundos.

## 5. Diagrama

```
 ZIP · carpeta del navegador · carpeta del servidor
        │  solo lectura: nunca se escribe en el origen
        ▼
 ┌ zona de espera (no aparece en Proyectos; se limpia sola) ──────────────┐
 │ los archivos tal cual llegaron                                         │
 └────────────────────────────────────────────────────────────────────────┘
        │
        ├── Cargar tal cual ─────────────────────────────────────┐
        │   candidatos a principal en cualquier carpeta           │
        │   pistas → motor y rutas de búsqueda                    │
        │   sin generados ni ocultos · una compilación            │
        │                                            proyecto nuevo; el origen intacto
        │
        └── Migrar y ordenar
              1. analizar (en seco): perfil + reglas
                 plan = movimientos · nombres · reescrituras
                        excluidos · sin resolver · colisiones
                    ▼
              vista previa ──── no confirma ──► no se crea nada
                    │ confirma
                    ▼
              2. aplicar en la zona de espera (resultado)
              3. compilar el original (en una copia temporal)  ─┐
                 compilar el resultado                         ─┤ comparar
                                                               ─┘ éxito · páginas · texto por página
                   coincide ──► crear el proyecto + informe + abrir el editor
                   no coincide ─► no se crea · informe · «Cargar sin ordenar»
```

El original se compila en una **copia temporal** dentro de la zona de espera: compilarlo en su sitio dejaría dentro un PDF y una carpeta de trabajo, y eso ya sería tocarlo.

**Diálogo de creación** (tercer camino elegido):

```
┌ Nuevo proyecto ──────────────────────────────────────────────────────┐
│ [ Desde una plantilla ] [ Cargar un proyecto existente ] [ Migrar y ordenar ] │
│                                                                      │
│ Origen    ( ) ZIP   ( ) Carpeta de mi equipo   ( ) Carpeta del servidor ▾ │
│ Nombre    mi-articulo                                                │
│ Principal ● subcarpeta/main.tex        (2 candidatos ▾)   Motor  pdflatex ▾ │
│ Convención  LaTeX Local ▾                       (guardar como perfil…)  │
│    Principal      main.tex          Capítulos    capitulos/            │
│    Figuras        imagenes/          Tablas       tablas/               │
│    Estilos        estilos/           Bibliografía referencias.bib       │
│    Otros          otros/                                                │
│ Se dejan fuera (27): carpeta del otro idioma, versiones anteriores     │
│    [ ] Incluir en otros/ lo que el principal no usa                    │
│                                                                      │
│                            [ Vista previa ]   [ Cancelar ]            │
└──────────────────────────────────────────────────────────────────────┘
```

**Vista previa:**

```
┌ Vista previa de la migración ─────────────────────────────────────────┐
│ Se mueven 61 archivos · Se renombran 3 · Se reescriben 118 referencias en 14 archivos │
│ Se dejan fuera 27 · Sin resolver 0 · Colisiones 1                      │
│ ▸ Movimientos y cambios de nombre                                      │
│      subcarpeta/main.tex → main.tex                                    │
│      carpeta-de-capitulos/… → capitulos/…                              │
│ ▸ Referencias que se reescriben                                        │
│      main.tex:12   \input{carpeta-de-capitulos/intro} → \input{capitulos/intro} │
│ ▸ Se dejan fuera · ▸ Sin resolver · ▸ Colisiones                       │
│ Al confirmar se compilan el original y el resultado y se comparan página a página. │
│ El original no se modifica: el resultado es un proyecto nuevo.        │
│                       [ Cargar sin ordenar ]   [ Migrar ]             │
└──────────────────────────────────────────────────────────────────────┘
```

## 6. Casos de prueba

Ninguna existe todavía: el código de este PRD no se escribe hasta su aprobación.

| # | Caso | Esperado | Evidencia |
|---|---|---|---|
| CP-E8-01 | Crear desde una plantilla con el diálogo nuevo | Igual que hoy: plantilla, `imagenes/` y `capitulos/`, abre el editor con el principal | Pendiente |
| CP-E8-02 | Cargar un ZIP cuyo principal está en una subcarpeta | Proyecto creado con ese `main_file`, `search_paths` = [«.»], sin restos de plantilla | Pendiente |
| CP-E8-03 | ZIP con tres candidatos a principal | Diálogo en el orden de preferencia; se respeta la elección | Pendiente |
| CP-E8-04 | ZIP con `.latexmkrc` (`TEXINPUTS`), `% !TeX root` en un capítulo y `% !TeX program` | Rutas propuestas y motor propuesto | Pendiente |
| CP-E8-05 | ZIP con generados (`.aux`, `.bbl`, `.fdb_latexmk`, `.synctex.gz`), respaldos y `.git/` | No se importan; el informe los lista | Pendiente |
| CP-E8-06 | Cargar una carpeta desde el navegador, con subcarpetas | Misma estructura y mismo resultado que con el ZIP | Pendiente |
| CP-E8-07 | Vincular una carpeta de `projects/` con el principal en una subcarpeta | Se detecta (hoy falla) | Pendiente |
| CP-E8-08 | Copiar una carpeta de `projects/` | Proyecto nuevo con los archivos; la carpeta de origen sin cambios | Pendiente |
| CP-E8-09 | ZIP con rutas absolutas, con `..` o con enlaces | Se rechaza sin escribir nada | Pendiente |
| CP-E8-10 | Cargar por cada uno de los tres orígenes | La fuente conserva su suma de comprobación | Pendiente |
| CP-E8-11 | Cargar y compilar la primera vez | El resultado se ve antes del editor; si falla, se ve el diagnóstico | Pendiente |
| CP-E8-12 | Estructura real genérica: principal y capítulos en una subcarpeta, figuras, tablas, bibliografía y estilos en carpetas propias, clase en la raíz | Plan: cada archivo a su carpeta de rol, el principal a `main.tex`, la bibliografía a `referencias.bib`; sin colisiones; carpeta vacía no se crea | Pendiente |
| CP-E8-13 | Pedir la vista previa sobre un proyecto cargado | El origen no cambia y nada se crea hasta confirmar | Pendiente |
| CP-E8-14 | Referencias con y sin extensión, `\graphicspath`, macro con carpeta literal, `\bibliography{a,b}`, `\addbibresource`, `\import`, `\lstinputlisting`, `\includepdf` | Cada una reescrita a su ruta nueva y anotada con archivo, línea, antes y después | Pendiente |
| CP-E8-15 | `\includegraphics` dentro de un comentario y dentro de `verbatim` o `lstlisting` | Quedan exactamente igual | Pendiente |
| CP-E8-16 | `\usepackage` de un paquete de la distribución y de un estilo propio; clase propia con `\RequirePackage` internos | El paquete queda igual; el estilo propio se resuelve; la clase no se reescribe y su carpeta entra en las rutas de búsqueda | Pendiente |
| CP-E8-17 | Referencia a un archivo que no está en el proyecto | Queda como estaba y figura como no resuelta | Pendiente |
| CP-E8-18 | Dos carpetas con el mismo archivo relativo que caen en el mismo destino | Prefijo de la carpeta de origen; anotado como colisión | Pendiente |
| CP-E8-19 | Nombres con espacios, con letras fuera de ASCII y con símbolos; referencia con mayúsculas distintas a las del disco | Se renombran y se anotan; la referencia toma las del disco | Pendiente |
| CP-E8-20 | Carpeta de otro idioma y figuras sin ninguna referencia | No se copian; la vista previa los lista y, marcados, van a `otros/` | Pendiente |
| CP-E8-21 | Original que compila N páginas | El resultado compila con N páginas y el mismo texto por página; se crea | Pendiente |
| CP-E8-22 | Resultado al que falta una referencia | No coincide: no se crea y el informe dice por qué | Pendiente |
| CP-E8-23 | Original que no compila en LaTeX Local | No se crea; se ofrece «Cargar sin ordenar» | Pendiente |
| CP-E8-24 | Documento con `\today` | Mismo número de páginas; las páginas con texto distinto se informan y no bloquean | Pendiente |
| CP-E8-25 | Ordenar un proyecto ya cargado | Nace `<nombre>-ordenado`; el cargado conserva su suma de comprobación | Pendiente |
| CP-E8-26 | Ordenar un proyecto vinculado a una carpeta del disco | Proyecto nuevo; la carpeta vinculada no recibe ninguna escritura | Pendiente |
| CP-E8-27 | Perfil guardado desde el diálogo | Aparece en Ajustes y en el siguiente diálogo | Pendiente |
| CP-E8-28 | Proyecto que ya sigue la convención | La vista previa dice que no hay nada que cambiar | Pendiente |
| CP-E8-29 | Archivar el proyecto ordenado | El original sigue igual; no queda nada a medias en la zona de espera | Pendiente |
| CP-E8-30 | Recorrido en navegador sobre un proyecto temporal `zz-prueba-migrar-*` | Sin `prompt()` ni `confirm()`; avisos SweetAlert2; capturas; limpieza sin restos | Pendiente |

## 7. Criterios de aceptación — checklist de verificación

- [x] D1 a D5 respondidas por el usuario (2026-12-19, según la recomendación).
- [x] CP-E8-01 a CP-E8-29 automatizadas, cada una con su identificador en el nombre — motor 202/202 (11 de carga, 10 del planificador, 7 de migración con compilación real), web 125/125, recorrido E2E en navegador 20/20.
- [x] «Importar ZIP» y «Vincular carpeta» funcionan con el principal en una subcarpeta (CP-E8-02 y CP-E8-07) — también sobre la instalación real.
- [x] Suite del motor en verde (202/202) con TeX disponible.
- [x] `npm run typecheck` y `npx vitest run` en `apps/web` en verde (125/125).
- [x] CP-E8-30: recorrido en navegador sobre la instalación real, 20/20, con capturas y limpieza sin restos.
- [x] La copia real ya cargada se ordena y coincide: 41 páginas en el original y 41 en el ordenado; tres páginas con flotación de figuras distinta informadas sin bloquear (D3). El original intacto.
- [x] Fila 21 añadida al [mapeo de reutilización](../00-arquitectura/06-mapeo-de-reutilizacion.md).
- [x] El riesgo propio queda registrado como R-19 en [Riesgos](../00-arquitectura/08-riesgos-y-plan-de-mitigacion.md).
- [ ] Este PRD pasa a 🔍 en revisión.

## 8. Plan por etapas

| Etapa | Qué | Dónde | Pruebas | Coste |
|---|---|---|---|---|
| 1 · Cargar un proyecto existente | Proyecto sin plantilla; crear antes de importar el ZIP (arregla el 404); candidatos a principal en cualquier carpeta; pistas; «Vincular» con detección; copiar carpeta; zona de espera; diálogo con tres caminos; informe de carga; compilación única | `apps/latex-engine/backend/{projects,main}.py`, `apps/web/src/features/projects/{PaginaProyectos,CargarProyecto}.tsx`, `apps/web/src/app/api/proyectos/route.ts` | CP-E8-01 a 11 | Medio |
| 2 · Analizar (planificador puro) | `ordenar.py`: perfil, reglas de orden y de nombre, resolución de referencias, plan en seco; vista previa en la web | `apps/latex-engine/backend/ordenar.py` y `tests/test_ordenar.py` (nuevos), `apps/web/src/features/projects/MigrarProyecto.tsx` (nuevo) | CP-E8-12 a 20 y 28 | Alto |
| 3 · Aplicar y verificar | Escritura del resultado por `SafeStore`; compilación comparativa; informe; «Ordenar a la convención…» sobre proyectos cargados | `ordenar.py`, `main.py`, `features/projects/`, ficha del proyecto | CP-E8-21 a 26 y 29 | Medio |
| 4 · Perfiles guardados y carpeta de entrada (opcional, RF-E8-18) | Perfiles en Ajustes; volumen de solo lectura; `coordinador.py` | `apps/web/src/features/settings/`, `docker-compose.yml`, `coordinador.py` | CP-E8-27 | Bajo |
| 5 · Verificación | Suites, recorrido en navegador y la copia real ordenada y comparada con su original | — | CP-E8-30 | — |

Cada etapa se verifica antes de pasar a la siguiente. La etapa 1 tiene valor por sí sola: es «cargar una carpeta o proyecto existente». Las etapas 2 y 3 no tienen sentido la una sin la otra: un planificador sin verificación no debería entregar nada.

## Reutilización (código de los proyectos del usuario)

Buscado en los repositorios del usuario antes de diseñar; los commits se comprobaron el 2026-12-19.

| Qué se aprovecha | Origen | Licencia | Cómo se usa |
|---|---|---|---|
| Detección del principal por `\documentclass` | `personal/denuncia-munsac`, `documentos/documento_latex_caso1/coordinador.py::list_main_tex_files()` (`a41276c`) | sin licencia | Solo la idea; se reescribe (la de allí no baja a subcarpetas ni ordena candidatos) |
| Organizador anterior del propio artículo (`old/organize_project.py`) | Repositorio del manuscrito, `3941a77` (retirado en `old/`) | sin licencia | No se copia. Enseñó qué reescribir (`\bibliography`) y lo que le faltó: vista previa, verificación por compilación y no atar el proyecto a un coordinador propio |
| Lista de comandos TeX con argumento | `MRI/estudio-doctorado`, `backend/estudio/ingest/extractores.py`, `_DROP` (líneas 134–142; `97b8bf4`) | MIT | Punto de partida de la tabla de comandos; el escáner se escribe nuevo (allí la lista sirve para quitar texto, no para resolver rutas) |
| Páginas y texto de un PDF con PyMuPDF | El mismo archivo, `extraer_pdf()` (línea 91) | MIT | Se copia la lectura de páginas y texto; la comparación por página es nueva; PyMuPDF se fija en `requirements.txt` con la versión vigente ese día |
| Subida de una carpeta con su estructura | Ya en la aplicación (fila 20 del mapeo; origen `MRI/estudio`, `856a708`) | MIT | Se reutiliza tal cual para «cargar una carpeta» |
| Validación de rutas del ZIP | Ya en el motor: `import_zip` con `SafeStore.path()` | propio | Se reutiliza; solo cambia el orden (crear el proyecto antes de importar) |
| Vista previa y después aplicar | Ya en el motor: `/references/organize/preview` y `/references/organize` | propio | Se replica para `/ordenar/vista` y `/ordenar` |
| Importación de un proyecto entero y comparación de dos PDF | — | — | No se encontró nada reutilizable en los proyectos del usuario: se escribe nuevo |

Todo lo copiado lleva su procedencia en la cabecera y pruebas propias: `tests/test_ordenar.py` en el motor. Al implementarse se añade la fila 21 al [mapeo de reutilización](../00-arquitectura/06-mapeo-de-reutilizacion.md).

## Ejemplos

Un artículo genérico antes y después de ordenarlo con el perfil «LaTeX Local»:

```
 ANTES                                DESPUÉS
 articulo/                            articulo-ordenado/
 ├── en/main.tex            ────────► ├── main.tex
 ├── en/Contenido/*.tex     ────────► ├── capitulos/*.tex
 ├── Figuras/**             ────────► ├── imagenes/**
 ├── Tablas/*.tex           ────────► ├── tablas/*.tex
 ├── Estilos/*.sty, *.bst   ────────► ├── estilos/…
 ├── Bibliografia/refs.bib  ────────► ├── referencias.bib
 ├── clase.cls              ────────► ├── estilos/clase.cls
 └── es/ (otro idioma)      ────────► └── (no se copia; figura en el informe)
```

Y en el texto:

| Archivo | Antes | Después |
|---|---|---|
| `main.tex` | `\input{Contenido/intro}` | `\input{capitulos/intro}` |
| `main.tex` | `\includegraphics{Figuras/esquema}` | `\includegraphics{imagenes/esquema}` |
| `main.tex` | `\bibliography{Bibliografia/refs}` | `\bibliography{referencias}` |
| `main.tex` | `\documentclass{clase}` | `\documentclass{estilos/clase}` |

## Nota sobre la documentación

Este documento describe los proyectos del usuario de forma genérica: no copia contenido, datos de investigación, rutas de usuario ni nombres de sus archivos. El original del que parta una migración se lee y nunca se escribe, ni durante las pruebas.
