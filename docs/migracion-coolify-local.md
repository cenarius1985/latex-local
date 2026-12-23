# Cambios de Coolify adaptados a Docker local

Los repositorios tienen raíces distintas. El primer árbol de Coolify, `0c57ee2`, incluye el asistente de contexto que se estaba desarrollando sobre `87ac64b` en local. La comparación se hizo por archivos, incluyendo cambios locales y archivos nuevos. Los identificadores corresponden al historial de origen. No se requiere conectar la instalación a ese repositorio ni a una base externa.

| Orden | Commit | Aplicación en local |
| --- | --- | --- |
| 1 | `c8df41b` | PostgreSQL del servidor guarda cuentas y el catálogo Papers de la instalación. Los PDF permanecen en disco. Se conserva el respaldo del worker y la sincronización opcional con Neon o Supabase. La validación de conexión requiere usuario y contraseña. Se excluyen las tablas y cuentas externas de MRI-US. |
| 2 | `4c5a1c0` | Compose mantiene rutas configurables para proyectos y datos y los montajes relativos al servidor. Se evita fijar directorios del VPS. |
| 3 | `116cc48` | El inicio de sesión indica que se usa una cuenta local. Conserva registro y recuperación. |
| 4 | `ed79b8a` | El diagnóstico del motor descarta la advertencia de epstopdf cuando no hay recursos EPS. |
| 5 | `37fa949` | Cabecera compacta y más altura útil para el editor y el visor PDF. |
| 6 | `246d55b` | Importación de carpetas corregida. Claves del dueño por proyecto, rutas de terminal y cliente MCP local. CI construye TeX sin exportar otra copia de la imagen. |
| 7 | `313e04a` | MCP v2 por stdio. El cliente rechaza redirecciones y requiere HTTPS fuera de localhost. |
| 8 | `ff4ca7e` | Credencial independiente en Windows y opción de variable de entorno en Linux, macOS y Windows. |
| 9 | `d6e3d93` | La ocultación de modelos locales se limita a Coolify. Se mantienen Ollama y los proveedores configurables. |
| 10 | `1faa70e` | La reparación de una carpeta duplicada exige revisión del principal y pasa por SafeStore. La herramienta MCP se llama `flatten_import`. |
| 11 | `a996a94` | Invitación por proyecto con código, contraseña transitoria o SMTP opcional. Los invitados solo ven sus proyectos. Las cuentas generales anteriores conservan su alcance. |
| 12 | `bdc7f72` | Entrada directa al cambio de clave, recarga al cambiar de cuenta y cierre de sesión con cuenta regresiva para invitados provisionales. |
| 13 | `5ca5311` | Bibliografía por idioma y validación DOI con autorización de proyecto. La consulta a proveedores DOI requiere conexión. |
| 14 | `1d6a2e9` | Borradores, presencia, roles, revisión, resolución de conflictos, compilación y aprobación en el motor local. Se desactiva la revisión de carpetas sin registrar hasta que el dueño las registre. |
| 15 | `31178aa` | Agenda de equipo, votación de disponibilidad y campana con reuniones y propuestas pendientes. Se usa la dirección configurada para ese servidor. |
| 16 | `3538b46` | EasyMDE local y cola de convocatorias del worker con SMTP opcional. En modo desconectado funcionan la campana y los enlaces privados. |
| 17 | `40e80dd` | Markdown independiente en el menú con selección de proyecto y revisión. |
| 18 | `08ac8b4` | Imágenes del proyecto en Markdown, pegado y ajustes de figura. Se conserva el bloqueo de recursos externos en la vista previa. |
| 19 | `74d24b2` | Vista previa, lista, detalles, filtros, paginación y categorías personales. Las carpetas antiguas pueden registrarse sin trasladar archivos. |

## Verificación reproducible

Ejecuta desde la raíz después de instalar las dependencias. El script de equipo utiliza una instancia desechable de PostgreSQL en Docker, simula las sesiones y la entrega de correo y no modifica proyectos del servidor. El de MCP usa un servidor HTTP de prueba en loopback y requiere la dependencia de Python indicada en la skill.

```sh
npm run typecheck
npm test
bash scripts/test.sh
node scripts/test-equipo.cjs
python scripts/test-mcp-local.py
```

Para instalar los cambios usa `python coordinador.py 1`. Las migraciones se aplican por nombre. No renumeres las ya instaladas. El servidor conserva los volúmenes y la configuración LAN.
