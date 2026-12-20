# PRD — Plantillas reales, vista previa en Proyectos y primera credencial del dueño

> Estado: 🔍 en revisión — implementado y verificado el 2026-12-19 (ver [la nota de actualización](../98-actualizaciones/2026-12-19-plantillas-vista-previa-y-primera-credencial.md))
> **Fecha:** 2026-12-19 · Relacionados: [PRD Etapa 3: Plantillas](../00-arquitectura/14-prd-etapa-3-plantillas.md) (que la primera etapa corrige y completa) · [PRD Etapa 0: Docker](../00-arquitectura/11-prd-etapa-0-docker.md) (instalación) · [PRD Etapa 1: Plataforma web](../00-arquitectura/12-prd-etapa-1-plataforma-web.md) (acceso y lista de proyectos) · [PRD 24: Cargar y ordenar proyectos existentes](../00-arquitectura/24-prd-cargar-y-ordenar-proyectos-existentes.md) (pendiente de aprobar; no se adelanta aquí)

## 1. Problema

**Objetivo:** que cargar una plantilla real descargada de Overleaf funcione de punta a punta, que la vista de proyectos muestre en cada tarjeta la primera página de su PDF, y que una instalación nueva quede lista para entrar sin pasos manuales: el coordinador genera el `.env` completo y la aplicación obliga a cambiar la clave inicial en el primer ingreso.

**Pedido del usuario (2026-12-19, textual):**

> «Puedes descargar un template de overleaf y hacer el test de cargar una plantilla, además en la vista proyecto quiero ver un preview en la imagen actualmente no se nada
> Adicionalmente como el .env no viaja en los proyectos compartidos, necesito que el coordinador.py genere el .env con todas las credenciales de forma aleatoria que no sean tan largas que sean alfa numéricas pero al menos la standar sea admin@latex.cl latexlocal y además que al entrar está pida actualizar de inmediato la credencial»

Son tres pedidos concretos y explícitos; se implementan directamente, sin esperar la aprobación que sí exigen los rediseños grandes. Las decisiones que hubo que tomar están en la sección 4 para ajustarlas.

### Hallazgos del diagnóstico

| Dónde | Qué pasa | Causa |
|---|---|---|
| Pantalla Plantillas | La biblioteca no carga: el motor responde «No se pudo completar la operación en disco: Permission denied: '/data/plantillas'» | Compose solo monta `projects/` en el motor; `/data` es del usuario root dentro del contenedor y el motor corre como `LATEX_UID` |
| Pantilla Plantillas, botón «Compilar vista previa» | No pasa nada: nunca aparece la miniatura | El navegador llama con `POST …/preview` y el motor solo declaró esa ruta con `GET` (405). El error se descarta en `.catch(() => undefined)` |
| Pantalla Plantillas | Cuadros `prompt()` y `confirm()` del navegador; el aviso de éxito de «añadir» y «eliminar» nunca se muestra | Código previo a la regla de avisos con SweetAlert2 |
| Importación de ZIP | Un ZIP hecho con el compresor de macOS deja el archivo principal dentro de una subcarpeta y la plantilla se rechaza | La carpeta `__MACOSX/` se cuenta como archivo y rompe la detección de la carpeta contenedora |
| Vista de proyectos | Las tarjetas no piden ninguna imagen | No existe ninguna miniatura de proyecto en el motor |
| `coordinador.py` | El `.env` nuevo solo rellena tres secretos, muy largos y con símbolos (64 hex, 44 base64, 24 url-safe); la instalación termina pidiendo «crea tu cuenta de dueño» | No genera la cuenta inicial ni la crea al terminar |
| Aplicación | No existe «cambiar clave»; `usuarios` no tiene ninguna marca de clave inicial | Nunca se había necesitado |

## 2. Recorrido de uso (feliz)

1. Instalación nueva: `python coordinador.py 1` escribe el `.env` completo (todos los secretos alfanuméricos de 16 o 32 caracteres) con la cuenta inicial del dueño `admin@latex.cl` / `latexlocal` y, al terminar, crea esa cuenta. La consola muestra el correo y la clave inicial.
2. El dueño entra por primera vez: la aplicación lo lleva de inmediato a «Cambia tu clave inicial». Hasta hacerlo no puede usar nada más (las páginas redirigen y las API responden 403).
3. Elige una clave propia (mínimo 10 caracteres, distinta de la inicial, que no puede ser `latexlocal`). Las demás sesiones de la cuenta se cierran y entra a Proyectos.
4. En Proyectos, cada tarjeta muestra la primera página del último PDF compilado; las que aún no tienen PDF muestran un recuadro neutro «Sin PDF todavía».
5. En Plantillas, importa el ZIP de una plantilla de Overleaf: se valida, se detecta el archivo principal y el motor, se compila la vista previa y la tarjeta muestra su miniatura. Si no compila, se ve el motivo.
6. «Usar en proyecto nuevo» pide el nombre en un cuadro de la aplicación, crea el proyecto y abre el editor, donde compila.

## 3. Persona objetivo

Quien instala LaTeX Local en un equipo nuevo o lo comparte con otra persona (el `.env` no viaja con el repositorio), y quien empieza un documento desde una plantilla de revista o de tesis descargada de Overleaf.

## 4. Alcance y decisiones

### Incluye

**Etapa A · Plantillas reales (corrige y completa el PRD Etapa 3)**

- **D1 · Biblioteca persistente.** Compose monta `${LATEX_DATA_DIR}/plantillas` en el motor en `/data/plantillas` (solo esa subcarpeta: el motor ejecuta TeX y no necesita ver el resto de `data/`). Las plantillas importadas viven en la carpeta de datos del host y sobreviven a reinicios y a la opción 4 del coordinador. El coordinador crea la carpeta si falta antes de levantar la pila.
- **D2 · Vista previa con POST.** El motor acepta `POST /api/plantillas/{id}/preview` para compilar y responde JSON (`success`, `vista_previa`, `log` de la cola si falla). `GET …/preview` sigue devolviendo el PDF compilado y `GET …/miniatura` la imagen.
- **D3 · Vista previa automática.** Al importar, la interfaz compila la vista previa en seguida; si la plantilla no compila, avisa con la cola del registro en vez de quedarse muda.
- **D4 · ZIP de compresores de escritorio.** Se ignoran `__MACOSX/` y `.DS_Store` al importar, antes de detectar la carpeta contenedora.
- **D5 · Avisos con el estilo de la aplicación.** Nombre del proyecto nuevo con `pedirTexto`; eliminar con `confirmarAccion`; éxito que se cierra solo y error con detalle y «Aceptar» rojo.

**Etapa B · Vista previa en Proyectos**

- **D6 · Miniatura en el motor.** `GET /api/projects/{nombre}/miniatura`: primera página del PDF del archivo principal, renderizada con PyMuPDF a 480 px de ancho (la tarjeta la muestra recortada y a ese ancho no se ve borrosa), guardada en una caché temporal fuera del proyecto (`/tmp`, clave: proyecto + fecha y tamaño del PDF). **Nunca escribe dentro del proyecto** ni en `.latex-local/`. Sin PDF responde 404.
- **D7 · La lista dice si hay PDF.** `GET /api/projects` añade a cada proyecto `pdf` (fecha de modificación del PDF o `null`). La tarjeta solo pide la miniatura cuando hay PDF, con esa fecha como versión para no mostrar una imagen vieja.
- **D8 · Tarjeta.** Imagen arriba, recortada a 16:10, con el nombre encima; «Sin PDF todavía» en las que no tienen y la etiqueta «carpeta no disponible» en las que no se puede leer.

**Etapa C · Primera credencial del dueño**

- **D9 · Secretos cortos y alfanuméricos.** `POSTGRES_PASSWORD` y `LATEX_ENGINE_TOKEN`: 16 caracteres de `[A-Za-z0-9]`. `APP_ENCRYPTION_KEY`: 32 caracteres alfanuméricos, que son exactamente 32 bytes. La web y el worker aceptan la clave en ese formato **y siguen aceptando la de 32 bytes en base64**, así ningún `.env` existente deja de funcionar.
- **D10 · `.env` completo.** En una instalación nueva el coordinador escribe todas las claves con valor (puerto, enlace, URL, base de datos, secretos, carpetas, usuario y grupo, zona horaria, puerto de Gitea, versión) y la sección de la cuenta inicial: `SUPER_ADMIN_LATEX_USER=admin@latex.cl` y `SUPER_ADMIN_LATEX_PASS=latexlocal`. La cuenta inicial va **ya escrita en las plantillas** (`.env.example` del repositorio y la plantilla mínima interna del coordinador), con su comentario, para que el usuario no la confunda: es la clave del primer ingreso y la aplicación obliga a cambiarla al entrar; a partir de ese cambio `latexlocal` desaparece (ya no sirve para entrar) y la sección del `.env` queda solo para que la opción 3 pueda devolver el acceso. En un `.env` existente **no reescribe nada** (solo completa claves vacías, como hasta ahora; si no traía la cuenta, no se la agrega).
- **D11 · El dueño se crea solo.** Al terminar la instalación, si no hay ninguna cuenta dueño activa, el coordinador crea la del `.env` con la marca «debe cambiar la clave». Repetir la opción 1 no restablece nada.
- **D12 · Cambio obligatorio.** Columna `usuarios.debe_cambiar_clave`. Con la marca: el acceso lleva a `/cambiar-clave`; el diseño del área protegida redirige allí; `exigirSesion()` responde 403 «Debes cambiar tu clave inicial antes de continuar» en todas las API salvo cambiar la clave y salir.
- **D13 · Cambio de clave.** `POST /api/auth/cambiar-clave` con la clave actual y la nueva: verifica la actual (con el mismo bloqueo por intentos que el acceso), valida la nueva, la cambia, quita la marca y cierra las demás sesiones de la cuenta. `latexlocal` entra en la lista de claves demasiado comunes: no se puede volver a elegir.
- **D14 · También voluntario.** La misma página sirve para cambiar la clave en cualquier momento: Ajustes › Cuenta gana un botón «Cambiar clave».
- **D15 · Otras vías.** La opción 3 del coordinador marca la cuenta cuando restablece justamente la clave inicial `latexlocal` (si el dueño escribe una clave propia, no). La recuperación con clave de un solo uso fija una clave elegida por el usuario y quita la marca. La opción 5 muestra si la cuenta dueño tiene la clave inicial pendiente.

### No incluye

Elegir plantillas de la biblioteca desde el diálogo «Nuevo proyecto» y crear el proyecto con un nombre propio dentro del ZIP (quedan en el [PRD 24](../00-arquitectura/24-prd-cargar-y-ordenar-proyectos-existentes.md)); el icono de la aplicación (`/favicon.ico` responde 404 desde antes: es una decisión de marca); un cambio de correo o de nombre de la cuenta; actualizar el `.env` desde la aplicación (los contenedores no lo tienen montado y no deben escribirlo: tras usar la opción 3 con la clave inicial, la aplicación vuelve a pedir el cambio).

### Requisitos

| ID | Requisito | Prioridad |
|---|---|---|
| RF-E3-20 | La biblioteca de plantillas se guarda en la carpeta de datos del host y sobrevive a reinicios y a reconstrucciones | Must |
| RF-E3-21 | Compilar la vista previa se pide con POST desde la interfaz y el resultado es JSON; el PDF y la miniatura se sirven con GET | Must |
| RF-E3-22 | Al importar se compila la vista previa; si la plantilla no compila, el aviso trae la cola del registro | Must |
| RF-E3-23 | Un ZIP con `__MACOSX/` o `.DS_Store` se importa igual que uno limpio | Should |
| RF-E3-24 | Ningún cuadro del navegador en Plantillas: nombre, confirmación y avisos con SweetAlert2 | Must |
| RF-E3-25 | Una plantilla real de Overleaf (artículo `elsarticle`) se importa, se previsualiza y da un proyecto que compila con su archivo principal y su motor detectados | Must |
| RF-E1-45 | El motor sirve la miniatura de la primera página del PDF de un proyecto sin escribir nada en el proyecto | Must |
| RF-E1-46 | La lista de proyectos dice si hay PDF y su fecha; la tarjeta muestra la miniatura o «Sin PDF todavía» | Must |
| RF-E0-11 | Una instalación nueva recibe un `.env` completo con secretos alfanuméricos cortos y la cuenta inicial `admin@latex.cl` / `latexlocal` | Must |
| RF-E0-12 | Un `.env` existente nunca se reescribe | Must |
| RF-E0-13 | La instalación crea la cuenta dueño si no hay ninguna; repetirla no la restablece | Must |
| RF-E0-14 | La clave de cifrado alfanumérica de 32 caracteres funciona en la web y en el worker, y la base64 de 32 bytes sigue valiendo | Must |
| RF-E1-47 | Con la marca de clave inicial, el acceso lleva a cambiar la clave, las páginas redirigen y las API responden 403 salvo cambiar la clave y salir | Must |
| RF-E1-48 | Cambiar la clave exige la actual, valida la nueva, rechaza repetir la actual o `latexlocal`, quita la marca y cierra las demás sesiones | Must |
| RF-E1-49 | La clave se puede cambiar en cualquier momento desde Ajustes › Cuenta | Should |

### Casos de prueba

| ID | Caso | Esperado |
|---|---|---|
| CP-E3-18 | Importar un ZIP con la carpeta contenedora de Overleaf (`<Proyecto>/main.tex`) | Los archivos quedan en la raíz de la plantilla; principal y motor detectados; `meta.json` escrito |
| CP-E3-19 | Importar un ZIP con `__MACOSX/` y `.DS_Store` junto a la carpeta contenedora | Igual que uno limpio: no aparecen esos archivos |
| CP-E3-20 | `POST …/preview` de una plantilla que compila | `success: true`; quedan `preview.pdf` y `miniatura.png`; la lista marca `vista_previa: true` |
| CP-E3-21 | `POST …/preview` de una plantilla que no compila | `success: false` con la cola del registro; sin PDF ni miniatura |
| CP-E3-22 | `usar` una plantilla importada | El proyecto tiene los archivos, `config.json` con principal y motor, sin `meta.json` ni vista previa; compila |
| CP-E3-23 | Recorrido real en navegador con la plantilla `elsarticle` de Overleaf | Se importa, se ve la miniatura, «Usar en proyecto nuevo» abre el editor y compila con PDF |
| CP-E1-48 | Proyecto compilado, proyecto sin PDF y proyecto con carpeta no disponible | Miniatura PNG (cabecera válida) para el primero; 404 para los otros dos; nada escrito en el proyecto |
| CP-E1-49 | La miniatura cambia cuando cambia el PDF | Con un PDF nuevo la caché no sirve la imagen anterior |
| CP-E1-50 | En navegador, la vista de proyectos | Las tarjetas con PDF muestran la imagen; las sin PDF, el recuadro «Sin PDF todavía»; sin errores nuevos en la consola |
| CP-E0-11 | `.env` nuevo en una carpeta temporal | Todas las claves con valor; los tres secretos alfanuméricos de 16, 16 y 32; cuenta inicial `admin@latex.cl` / `latexlocal`; dos ejecuciones dan secretos distintos |
| CP-E0-12 | `.env` existente con un secreto puesto y otro vacío | El puesto se conserva; el vacío se completa; no aparece la cuenta inicial si no estaba |
| CP-E0-13 | `_sustituir_valor` | Cambia solo la línea de la clave y conserva comentarios; la agrega al final si falta |
| CP-E1-51 | `cambiar-clave` con la actual correcta y una nueva válida | 200; la marca desaparece; la nueva entra y la anterior no; las demás sesiones se cierran y la actual sigue |
| CP-E1-52 | `cambiar-clave` con la actual incorrecta, la nueva igual a la actual, `latexlocal`, corta o sin sesión | 401, 400, 400, 400 y 401; nada cambia |
| CP-E1-53 | Reglas puras del cambio de clave y de la clave maestra | Pruebas de unidad: validaciones; la clave de 32 caracteres y la base64 dan 32 bytes; una de otra longitud se rechaza |
| CP-E1-54 | Cuenta marcada, en navegador | Tras entrar cae en «Cambia tu clave inicial»; no llega a Proyectos hasta cambiarla; después entra normalmente |
| CP-E0-14 | Instalación nueva completa (opción 1) sobre una instalación aislada; restablecimiento (opción 3) y estado (opción 5) | La cuenta `admin@latex.cl` queda creada, con hash Argon2 y marcada; sin sesiones abiertas; la opción 3 la vuelve a marcar y cierra sus sesiones; la opción 5 anuncia «Clave inicial pendiente de cambiar: admin@latex.cl»; repetir la instalación no la restablece |

## 5. Contenido técnico

### Motor (`apps/latex-engine`)

- `backend/plantillas.py`: `_ignorables` (`__MACOSX/`, `.DS_Store`) aplicado antes de `detectar_principal` y de la carpeta contenedora; `compilar_vista_previa(identificador, temporal)` que devuelve el diccionario de resultado sin depender de la ruta HTTP.
- `backend/main.py`: `POST /api/plantillas/{identificador}/preview` (JSON); `GET /api/projects/{name}/miniatura`; `list_projects` añade `pdf`.
- Nuevo módulo `backend/miniaturas.py`: `pdf_del_proyecto(cfg, raíz)` y `miniatura(pdf, destino)`; caché en `tempfile.gettempdir()/latex-miniaturas`.
- `docker-compose.yml`: `latex-engine` monta `${LATEX_DATA_DIR:-./data}/plantillas:/data/plantillas`.
- Pruebas nuevas en `tests/test_plantillas.py` y `tests/test_miniaturas.py` (IDs en el nombre de cada prueba).

### Interfaz (`apps/web`)

- `features/templates/Plantillas.tsx`: avisos SweetAlert2, vista previa automática, error de compilación visible.
- `features/projects/PaginaProyectos.tsx`: imagen de la tarjeta y estado vacío; `api/proyectos/route.ts` propaga `pdf`.
- Migración `0011_cambio_de_clave.sql`; `lib/auth/session.ts` (`debe_cambiar_clave`); `lib/auth/cambiar-clave.ts` (reglas puras); ruta `api/auth/cambiar-clave`; página `(auth)/cambiar-clave`; `proxy.ts`; `(app)/layout.tsx`; `api/sesion`; `api/auth/login`; `api/auth/recuperar`; `lib/engine.ts` (403); `features/settings/Ajustes.tsx` (botón).
- `lib/crypto.ts` y `apps/worker/src/sincronizar.ts`: clave maestra de 32 bytes en base64 o de 32 caracteres.

### Coordinador (`coordinador.py`)

- `generar_secreto` alfanumérico; `plantilla_env` completo con la cuenta inicial; `preparar_env` crea también las carpetas del host (`projects/`, `data/`, `data/plantillas/`) si faltan, sin tocar su contenido; paso 7 de la instalación crea al dueño; opción 3 marca la cuenta si restablece la clave inicial; opción 5 lo muestra.
- Pruebas: `tests/test_coordinador.py` (`python -m unittest discover -s tests`, solo biblioteca estándar, sobre una carpeta temporal); `./scripts/test.sh` las ejecuta antes de la suite del motor, avisando y saltándolas si no hay Python 3 en el anfitrión.

## 6. Ejemplos

- `.env` generado (valores de muestra): `POSTGRES_PASSWORD=7kQ2mNx9pR4tLw3z`, `LATEX_ENGINE_TOKEN=Ht6yBn3cV8xKq1Za`, `APP_ENCRYPTION_KEY=Tz4Wc7Lm2Qp9RxB5nH8yKd3sV6gJ1fAe`, `SUPER_ADMIN_LATEX_USER=admin@latex.cl`, `SUPER_ADMIN_LATEX_PASS=latexlocal`.
- Acceso con la cuenta inicial: `POST /api/auth/login` responde `{ "ok": true, "cambia_clave": true }`; el navegador va a `/cambiar-clave`. Cualquier otra API responde `403 {"detail":"Debes cambiar tu clave inicial antes de continuar."}`.
- Miniatura: `<img src="/api/motor/projects/MiTesis/miniatura?v=1734645000" alt="Primera página del PDF de MiTesis">`.

## 7. Checklist de verificación

- [x] Suite del motor con las pruebas nuevas de plantillas y miniaturas (CP-E3-18 a 22, CP-E1-48, CP-E1-49) — **175/175**
- [x] Pruebas del coordinador en carpeta temporal (CP-E0-11 a 14) — **21/21**
- [x] Vitest de la interfaz con las reglas puras (CP-E1-53) y typecheck — **120/120**, typechecks de web, worker y contracts limpios
- [x] Recorrido en navegador: plantilla de Overleaf → vista previa → proyecto → compila (CP-E3-23) — sobre una instalación nueva aislada del coordinador; fase resto **20/20**
- [x] Recorrido en navegador: tarjetas de Proyectos con miniatura y sin PDF (CP-E1-50) — misma fase; la instalación real también verificada (3 proyectos, miniatura PNG del PDF real)
- [x] Recorrido en navegador: cambio de clave obligatorio sobre una cuenta de prueba en una base temporal (CP-E1-54) — recorrido de la instalación de prueba **48/48** (api 17, navegador 9, resto 20, bloqueo 2), con la opción 3 (vuelve a marcar) y la 5 (anuncia la pendiente)
- [x] Instalación actual intacta: `.env` sin tocar, cuenta del dueño sin marcar, proveedores y proyectos como estaban — recorrido de proveedores **36/36** y de archivos **63/63** sobre la instalación real; limpieza con 9/9 proveedores y 0 filas de prueba
- [x] README y AGENTS.md con la cuenta inicial y el cambio obligatorio
