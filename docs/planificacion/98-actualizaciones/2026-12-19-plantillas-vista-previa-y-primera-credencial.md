# Actualización — LATEX-LOCAL-DATACEF: plantillas reales, vista previa en Proyectos y primera credencial del dueño

> Fecha: 2026-12-19 · Ecosistema: LaTeX Local (fork `cenarius1985/latex-local`, rama `v2`) · Vault: DATACEF
> Estado: ✅ ejecutado — implementado y verificado (instalación nueva aislada **48/48**, instalación real en verde); el PRD queda 🔍 en revisión a la espera de tu aprobación. Confirmado y publicado en `main` el 2026-12-19.

## Resumen

Los tres pedidos del usuario quedaron implementados y verificados, según el [PRD 25](../00-arquitectura/25-prd-plantillas-vista-previa-y-primera-credencial.md):

1. **Plantilla real de Overleaf de punta a punta** (etapa A): la biblioteca vive en `data/plantillas` del host (montada en el motor), la vista previa se compila con POST y se ve como miniatura, los ZIP reempaquetados por macOS importan igual que los limpios, los avisos usan SweetAlert2 y las cuatro demostraciones nacen con su vista previa ya compilada.
2. **Vista previa en Proyectos** (etapa B): cada tarjeta muestra la primera página del último PDF compilado (miniatura de 480 px servida por el motor, sin escribir nada en el proyecto) y las que no tienen PDF muestran «Sin PDF todavía».
3. **Primera credencial del dueño** (etapa C): el coordinador escribe el `.env` completo con secretos alfanuméricos (16, 16 y 32 caracteres) y la cuenta inicial `admin@latex.cl` / `latexlocal` — visible en las plantillas (`.env.example` y la mínima interna) para que el usuario no se equivoque —, crea la cuenta al terminar la instalación, y la aplicación obliga a cambiar esa clave en el primer ingreso: hasta hacerlo no se puede usar nada más, y tras el cambio `latexlocal` desaparece (ya no sirve para entrar). La sección queda en el `.env` solo para que la opción 3 devuelva el acceso.

## Qué se entregó (código)

| Pieza | Archivo | Qué hace |
|---|---|---|
| Biblioteca persistente | `docker-compose.yml` | `latex-engine` monta `${LATEX_DATA_DIR:-./data}/plantillas:/data/plantillas` |
| Plantillas | `apps/latex-engine/backend/plantillas.py` | Carpeta contenedora ignorando `__MACOSX/` y `.DS_Store`; `vista_previa()` compilable por separado; las demostraciones nacen compilando su vista previa |
| Miniaturas | `apps/latex-engine/backend/miniaturas.py` (nuevo) | Primera página del PDF con PyMuPDF a 480 px; caché temporal fuera del proyecto; `GET /api/projects/{nombre}/miniatura` y `POST /api/plantillas/{id}/preview` en `main.py`; `list_projects` añade `pdf` |
| Vista de plantillas | `apps/web/src/features/templates/Plantillas.tsx` | SweetAlert2, vista previa automática al importar, error de compilación visible |
| Vista de proyectos | `apps/web/src/features/projects/PaginaProyectos.tsx`, `lib/client/proyectos.ts` (nuevo), `api/proyectos/route.ts` | Miniatura con la fecha del PDF como versión; marcador «Sin PDF todavía»; helpers puros probados |
| Primera credencial (web) | `migrations/0011_cambio_de_clave.sql`, `lib/auth/{session,passwords,cambiar-clave}.ts`, `api/auth/cambiar-clave/route.ts`, `(auth)/cambiar-clave/`, `proxy.ts`, `(app)/layout.tsx`, `api/{sesion,auth/login,auth/recuperar}`, `lib/engine.ts`, `features/settings/Ajustes.tsx` | Marca `debe_cambiar_clave`, cambio de clave con bloqueo por intentos, redirección del área protegida, botón en Ajustes |
| Clave maestra compartida | `packages/contracts/src/index.ts` (`bytesDeClaveMaestra`), `lib/crypto.ts`, `apps/worker/src/sincronizar.ts` | La clave alfanumérica de 32 caracteres y la base64 de 32 bytes valen igual en web y worker |
| Coordinador | `coordinador.py` | Secretos alfanuméricos; `.env` completo con la cuenta inicial (también en la plantilla mínima); carpetas del host; dueño creado al instalar; opción 3 marca al restablecer `latexlocal`; opción 5 muestra la pendiente |
| Pruebas | `apps/latex-engine/tests/{test_plantillas,test_miniaturas}.py`, `apps/web/tests/{plantillas,cambiar-clave}.test.ts`, `tests/test_coordinador.py` (nuevo), `scripts/test.sh` | IDs de CP en el nombre de cada prueba; el script raíz corre también las del coordinador |

## Cómo se verificó

**Instalación nueva aislada (recorrido de la instalación de prueba, 48/48).** Se preparó una instalación aparte (proyecto de Compose propio y puerto temporal, con las mismas imágenes): la opción 1 real del coordinador dejó el `.env` completo (secretos 16/32/16 alfanuméricos, cuenta inicial visible con su comentario), creó las carpetas del host, aplicó las 11 migraciones, esperó la salud de los tres servicios y creó al dueño `admin@latex.cl` con hash Argon2 y la marca puesta, sin sesiones abiertas. Después:

- **Fase api (17/17):** entrar con `latexlocal` responde `cambia_clave: true`; la sesión expone la marca; seis rutas protegidas responden 403 «Debes cambiar tu clave inicial antes de continuar»; las validaciones del cambio (sin CSRF 403, actual vacía, confirmación distinta, clave repetida, corta, frecuente, actual incorrecta, sin sesión) devuelven el mensaje correcto; el cambio funciona, retira la marca, cierra las demás sesiones, y `latexlocal` ya no sirve (401) mientras la nueva entra sin marca.
- **Opción 3 del coordinador:** restableció `latexlocal`, volvió a marcar la cuenta y cerró sus sesiones (aviso «al entrar, la aplicación te pedirá cambiarla»). **Opción 5:** anuncia «Clave inicial pendiente de cambiar: admin@latex.cl».
- **Fase navegador (9/9):** el ingreso con la inicial lleva a «Cambia tu clave inicial»; `/proyectos` redirige allí; desde la página la API también niega (403); tras cambiar entra a Proyectos; Ajustes ofrece «Cambiar clave»; con la clave nueva el ingreso va directo a Proyectos; sin errores nuevos de consola.
- **Fase resto (20/20):** las 4 demostraciones nacen con vista previa y su miniatura es PNG; el ZIP limpio de la plantilla `elsarticle` de Overleaf se importa con principal `elsarticle-template-harv.tex` y motor `pdflatex` (5 archivos); la vista previa compila y genera miniatura; el ZIP reempaquetado por macOS (con `__MACOSX/` y `.DS_Store`) importa igual; «usar» crea el proyecto que compila; `/api/proyectos` expone `pdf` y la miniatura del compilado es PNG (404 sin PDF); un proveedor con llave falsa queda en «error» con su motivo, su llave se cifró con la clave alfanumérica y se lee enmascarada (`…1234`), y su catálogo falla por la llave y no por el cifrado. En navegador: las tarjetas de Plantillas muestran las 5 vistas previas cargadas, «Usar en proyecto nuevo» abre el editor y compila («Compilado en …»), y las tarjetas de Proyectos muestran la primera página del compilado y el marcador del que no tiene PDF.
- **Fase bloqueo (2/2):** cinco intentos con la clave actual mal devuelven 401 y el sexto recibe 429 «Demasiados intentos fallidos. Espera 15 minutos».

**Pruebas automatizadas.** Suite del motor **175/175** (dentro del contenedor); Vitest de la web **120/120** con typechecks de web, worker y contracts limpios; pruebas del coordinador **21/21** (`python -m unittest discover -s tests`, solo biblioteca estándar).

**Instalación real.** Con la otra sesión en calma se recrearon `latex-engine`, `web` y `worker` con las imágenes nuevas: salud de los tres servicios, migración `0011` aplicada, la cuenta del dueño real sigue sin marca y entrando con normalidad, los 3 proyectos responden con su campo `pdf` y la miniatura del PDF real de Tesis MRI es un PNG, `data/plantillas` queda montado y escribible, y los 9 proveedores intactos sin exponer llaves. El recorrido de proveedores repitió **36/36** y el de archivos **63/63** sobre la instalación real, con limpieza final (9/9 proveedores, 0 filas de prueba).

## Decisiones que puedes ajustar

- Longitudes de los secretos: 16 (`POSTGRES_PASSWORD`, `LATEX_ENGINE_TOKEN`) y 32 (`APP_ENCRYPTION_KEY`) caracteres alfanuméricos.
- La cuenta inicial `admin@latex.cl` / `latexlocal` va **escrita en las plantillas** (`.env.example` y la mínima del coordinador) con comentario; solo sirve para el primer ingreso y luego desaparece.
- Un `.env` existente nunca recibe la sección de la cuenta si no la traía (no se reescribe nada).
- El dueño se crea solo si no hay ninguna cuenta dueño activa; si el correo ya existía como usuario, se le asigna el rol.
- La opción 3 solo marca «cambiar al entrar» cuando restablece la clave estándar `latexlocal`; con una clave propia no.
- La miniatura se renderiza a 480 px de ancho.
- La instalación nueva no genera clave de recuperación para el dueño inicial: la vuelta atrás es la opción 3 del coordinador.

## Nota sobre la instalación real

En la base real existe una cuenta `admin@latex.cl` (dueño, sin marca) creada a las 16:10 de este 2026-12-19 por la ejecución anterior del coordinador, antes de que existiera la columna `debe_cambiar_clave` (la puso la migración `0011` con valor por defecto `false`); tiene una sesión de esa tarde. El flujo nuevo no la tocó. Si su clave sigue siendo la pública `latexlocal`, conviene ejecutar `python coordinador.py 3` una vez (con el `.env` actual, vuelve a restablecerla y la deja marcada para exigir el cambio al entrar) o desactivarla desde la administración si no se va a usar.

## Próximos pasos

1. Tu aprobación del [PRD 25](../00-arquitectura/25-prd-plantillas-vista-previa-y-primera-credencial.md) (queda 🔍 en revisión) y del [PRD 21](../00-arquitectura/21-prd-proveedores-ia-principal-respaldo.md).
2. El plan de migración de proyectos existentes ([PRD 24](../00-arquitectura/24-prd-cargar-y-ordenar-proyectos-existentes.md), 📝 borrador) espera tu aprobación antes de escribir código.
3. Los cambios quedaron confirmados y publicados en `main` el 2026-12-19.
