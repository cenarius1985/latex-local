# Actualización — LATEX-LOCAL-DATACEF: README público y paridad de respaldos

> Fecha: 2026-12-20 · Ecosistema: LaTeX Local (fork `cenarius1985/latex-local`, rama única `main`) · Vault: DATACEF
> Estado: ✅ ejecutado — README nuevo con capturas y agradecimiento a Emilio, contribución y `.gitignore` al día, y el hueco de respaldos de la web cerrado y verificado (motor 213/213, `npm test` 282/282, recorrido en navegador 15/15)

## Objetivo

Fernando pidió tres cosas: dejar el proyecto público, escribir un README excelente con estilos y HTML, y confirmar que existe un `.gitignore`. Después agregó la que ordena el resto: **el agradecimiento a Emilio**, que tuvo la idea; Fernando la mejoró haciendo un fork.

## Alcance

- `README.md` completo, `CONTRIBUTING.md`, `.gitignore`.
- Capturas de la interfaz 2.0 en `docs/capturas/`, con el logo en versión clara y oscura, y el retiro de la captura antigua.
- Tres correcciones de producto encontradas en el camino: el título sin tilde de las demostraciones de plantillas, la salida de error de `npm test` y la paridad de respaldos de Historial.
- Fuera de alcance: reescribir el historial de Git y el contenido de notas de planificación ya publicadas.

## Contenido

### El repositorio es público

`cenarius1985/latex-local` ya era público por ser un fork de un proyecto público. Antes de publicar el README se revisaron los 28 commits del historial: no hay secretos, ni valores del `.env`, ni documentos de usuario, ni PDF. Quedan rastros menores, que Fernando decide si limpiar: dos rutas locales absolutas en dos commits antiguos (ya corregidas en el árbol actual), el nombre de pila en comentarios y en la barra de las capturas, y nombres de proyectos reales en notas de planificación ya publicadas.

### README.md

En español y maquetado con el HTML que GitHub conserva (sin atributos `style`): cabecera centrada con el logo según el tema, lema, insignias, captura del editor y navegación por anclas; aviso destacado con el origen del proyecto; tabla de cuatro bondades; instalación con el coordinador y a mano; funcionalidades por módulo; recorrido de ocho capturas con dos plegables; configuración; arquitectura con diagrama; privacidad; CLI y MCP; desarrollo; documentación; agradecimientos y licencia.

Las capturas se tomaron sobre proyectos de demostración y se revisaron una por una como imágenes. La de Papers se repitió: la primera toma mostraba el catálogo real. La definitiva usa filas temporales de clásicos de TeX (Goossens, Knuth, Lamport), creadas y borradas por la API y filtradas con la búsqueda «tex»; al terminar se comprobó que el catálogo quedara exactamente igual.

### Agradecimiento a Emilio

Aparece arriba, en un aviso destacado, en una insignia de la cabecera y en su propia sección al final: la idea y el proyecto original son de **Emilio** (usuario `efloresaraya` de GitHub), bajo licencia MIT; este repositorio es un fork que conserva su licencia y la amplía con la versión 2.0. La licencia nombra al autor original.

### Correcciones de producto

1. **Título con tilde de las demostraciones.** `crear_demostraciones()` derivaba el título de la clave y mostraba «Articulo» y «Presentacion». Ahora el título se escribe en una tabla aparte y la siembra corrige las bibliotecas sembradas por la versión anterior, sin tocar un título cambiado a mano ni recompilar nada. Prueba `test_cp_e3_23_las_demostraciones_se_titulan_con_tilde`.
2. **`npm test` con salida limpia.** El mandato de la raíz terminaba con código 1 aunque pasaran las 282 pruebas: `apps/worker` y `packages/sync` declaraban `vitest run` sin archivos de prueba. Con `--passWithNoTests` en esos dos paquetes sale 0.
3. **Paridad de respaldos en Historial.** Al comprobar una por una las afirmaciones del README apareció que la web 2.0 no ofrecía el botón de crear un respaldo completo ni la descarga del proyecto en ZIP (el cliente `crearSnapshot` existía sin uso y el endpoint de exportación del motor no tenía botón), y que su aviso prometía un respaldo al compilar que no ocurre. `Historial.tsx` gana **＋ Crear respaldo completo** (siempre crea un ZIP nuevo y verificado, con aviso de éxito que se cierra solo) y **Descargar proyecto ZIP** (el motor arma un respaldo de exportación y la lista se actualiza); el aviso sin respaldos dice la verdad y ofrece crear uno; «Restaurar» confirma con SweetAlert2 en vez del diálogo del navegador. Con el visto bueno de Fernando se reconstruyó la web de la instalación real.

### `.gitignore` y contribución

El `.gitignore` ya cubría proyectos, datos, `.env`, dependencias y salidas de construcción; se añadió `.zcode/plans/`. `CONTRIBUTING.md` pasó de doce líneas de la versión 0.1 a requisitos, mandatos de prueba, reglas del proyecto y organización del monorepo.

### Documentación

Este índice corrige «Siguiente paso», que aún anunciaba la implementación de la Etapa 0, y registra dos pendientes reales: el visto bueno final a los documentos en revisión y una CI que también ejecute el typecheck y las pruebas de la web.

## Ejemplos

- Respaldo pedido a mano: `POST /api/motor/projects/<proyecto>/snapshots` crea un ZIP forzado y verificado; la pantalla responde «Respaldo creado · N archivos en un ZIP verificado.» y la lista crece en uno.
- Proyecto descargado: `GET /api/motor/projects/<proyecto>/export` devuelve `<proyecto>.zip` con las fuentes y `RESPALDO_MANIFIESTO.json`, y la lista gana el respaldo de exportación.

## Verificación

- Motor: 213/213 dentro de su imagen (`docker compose run --rm --no-deps latex-engine bash scripts/test.sh`).
- Web: `npm run typecheck` sin errores; `npm test` 282/282 y código de salida 0.
- README renderizado con `gh api markdown` antes de publicar: se conservan `<picture>`, la cabecera centrada, siete tablas, cinco bloques plegables, el aviso destacado y las diez anclas.
- Capturas revisadas una por una como imágenes antes de subir: solo contenido de demostración (proyectos «Demo», plantillas de demostración y clásicos de TeX en Papers).
- Recorrido en navegador sobre un proyecto temporal, con la web reconstruida (15 comprobaciones): botones visibles; un proyecto recién creado empieza sin respaldos y el aviso lo dice; crear un respaldo suma uno y su aviso se cierra solo; la descarga entrega un ZIP real con manifiesto y suma el respaldo de exportación; «Restaurar» confirma con SweetAlert2; ningún diálogo nativo. Los proyectos temporales de las capturas y de esta prueba se archivaron y se retiraron (carpetas y filas); la instalación real quedó solo con el proyecto de Fernando.

## Checklist

- [x] Repositorio público confirmado e historial revisado antes de publicar
- [x] README con estilos HTML, capturas reales de la 2.0 y navegación
- [x] Agradecimiento a Emilio como autor de la idea y del proyecto original
- [x] Capturas revisadas como imágenes: sin proyectos ni catálogo reales
- [x] `.gitignore` confirmado; `CONTRIBUTING.md` actualizado
- [x] Título con tilde de las demostraciones, con prueba
- [x] `npm test` termina en 0
- [x] Historial: crear respaldo, descargar proyecto, aviso y confirmación, verificados en navegador
- [x] Instalación real sin proyectos temporales
