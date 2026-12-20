# Instrucciones de desarrollo

Consulta README.md y CONTRIBUTING.md antes de modificar el editor.

## Instalación y operación de la pila

- Levantar, restaurar o verificar la instalación se hace con `python coordinador.py` (menú) o `python coordinador.py 1` para la instalación completa. Funciona igual en Windows, Linux y macOS; solo requiere Python 3 y Docker.
- La opción 1 verifica Docker (si no está instalado muestra las instrucciones y se detiene), crea `projects/` y `data/plantillas/` si faltan, prepara el `.env` (en una instalación nueva lo escribe completo: secretos aleatorios de letras y números y la cuenta inicial `admin@latex.cl` / `latexlocal`; si ya existe solo completa las claves vacías y nunca reescribe valores), construye, levanta, verifica la salud de base de datos, motor LaTeX e interfaz y, si no hay cuenta dueño activa, crea la cuenta inicial.
- La opción 2 reinicia; la 3 restablece las credenciales del dueño leyendo `SUPER_ADMIN_LATEX_USER`/`SUPER_ADMIN_LATEX_PASS` del `.env`; la 5 da el estado, incluida la clave inicial pendiente de cambiar. Seguras de ejecutar bajo instrucción del usuario.
- La clave inicial `latexlocal` es pública: toda cuenta que la recibe nace con `debe_cambiar_clave` y la aplicación no deja usar nada más hasta cambiarla. Nunca marcar con ella cuentas existentes de usuarios reales.
- **La opción 4 elimina volúmenes y borra datos reales** (usuarios, tablero, IA, Gitea, modelos Ollama). No ejecutarla jamás sin instrucción explícita del usuario en la conversación; la confirmación por teclado (`BORRAR`) es obligatoria siempre, también con `--si`.
- Los datos reales del usuario viven en `projects/` y `data/` del host (bind mounts): sobreviven a reinicios y a la opción 4, y de ningún modo se borran ni se mueven a mano.
- El `.env` nunca se versiona ni se copia a otro archivo; sus secretos solo se generan en sitio.

- No editar documentos del usuario ni sus registros para probar funciones. Utilizar carpetas temporales.
- Todas las escrituras de proyectos pasan por SafeStore; mantener respaldo verificado, reemplazo atómico y control de conflictos.
- No borrar ni modificar manualmente .latex-local/ de proyectos reales.
- Mantener el enlace a la carpeta original: si no está disponible, detener la operación.
- Compilar el archivo principal configurado; no sustituirlo por el capítulo abierto.
- Conservar las licencias de frontend/vendor y evitar dependencias CDN.
- Ejecutar ./scripts/test.sh con Python, Node y TeX disponibles.
- No incorporar proyectos personales, secretos, rutas absolutas de usuarios ni catálogos de investigación.
