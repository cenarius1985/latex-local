# Contribuir

Gracias por tu interés. Antes de tocar el editor, lee el [README](README.md). El rediseño 2.0 se planifica por etapas y su documentación vive en [`docs/planificacion/`](docs/planificacion/README.md): visión, arquitectura, decisiones y requisitos de cada etapa.

Trabaja sobre una rama y ejecuta las pruebas antes de proponer cambios.

## Requisitos

- **Motor y coordinador:** Python 3.10 o superior (`apps/latex-engine/requirements-dev.txt`) y una distribución TeX con `latexmk`, BibTeX y SyncTeX (TeX Live en Linux, MacTeX en macOS), con IEEEtran (`texlive-publishers` en Linux).
- **Web, worker y paquetes:** Node.js 20.9 o superior y npm.
- **La pila completa:** Docker con Compose v2 (`python coordinador.py 1`).

## Pruebas

```bash
npm install                                                             # web, worker y paquetes
npm run typecheck                                                       # TypeScript
npm test                                                                # vitest
./scripts/test.sh                                                       # coordinador + motor, sin Docker
docker compose build latex-engine
docker compose run --rm --no-deps latex-engine bash scripts/test.sh     # el motor dentro de su imagen
```

`./scripts/test.sh` corre en el Python del anfitrión las pruebas del coordinador y después la suite del motor: `pytest` (backend, SafeStore, plantillas, bibliografía, DOI) y las pruebas `.cjs` del editor clásico. Compila documentos de verdad, así que necesita TeX; sin Node omite las `.cjs` y lo avisa.

La CI de GitHub hace lo mismo en Ubuntu con TeX Live instalado y además construye la imagen del motor.

## Reglas del proyecto

- Mantén todos los guardados, importaciones y restauraciones dentro de `SafeStore`, con su respaldo verificado, su reemplazo atómico y su control de conflictos.
- Conserva las comprobaciones de revisión y las pruebas de concurrencia; un conflicto no debe provocar una sobrescritura automática.
- Usa proyectos temporales y datos sintéticos en las pruebas. No edites documentos ni registros de usuarios reales para probar una función.
- Compila siempre el archivo principal configurado; no lo sustituyas por el capítulo abierto.
- No añadas documentos, secretos, rutas de usuario, proyectos vinculados ni respaldos al repositorio. El `.env` nunca se versiona.
- Conserva las licencias del frontend y sirve las dependencias de interfaz localmente: nada desde CDN.
- Los avisos al usuario van con SweetAlert2, con el estilo habitual de la aplicación.
- Describe el comportamiento cambiado y la validación realizada en cada propuesta.

## Cómo está organizado

- **Motor** (`apps/latex-engine/backend`): módulos de Python sin paso de compilación. Expone la API que usa la web, la CLI (`latex-cli`) y el servidor MCP. El editor clásico de la versión 0.1 sigue ahí, en JavaScript sin proceso de empaquetado.
- **Web** (`apps/web`): aplicación Next.js; cada módulo vive en `src/features/` y cada recurso de la API en `src/app/api/`.
- **Worker y paquetes** (`apps/worker`, `packages/`): trabajos en segundo plano y lógica compartida entre la web y el worker.
