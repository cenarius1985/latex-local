# 🛡️ LaTeX Local — Riesgos y plan de mitigación

> Estado: 🔍 en revisión
> Proyecto: [LATEX-LOCAL-DATACEF](../README.md) · Documentos relacionados: [Planificación de etapas](../00-arquitectura/07-planificacion-de-etapas.md) · [Diseño de sincronización](../00-arquitectura/09-diseno-de-sincronizacion.md) · [Estrategia de pruebas](../06-despliegue/01-estrategia-de-pruebas.md)

## Objetivo

Reunir los riesgos del proyecto en un registro único, con su probabilidad, su impacto, la señal que delata que está ocurriendo y la respuesta prevista, para que ninguna etapa se vea sorprendida por un problema ya conocido.

## Alcance

Dentro: los riesgos técnicos y de producto identificados en la planificación. Fuera: los riesgos propios de una etapa que no afectan a las demás, que viven en su PRD.

## Contenido

### Registro de riesgos

Probabilidad e impacto se califican como bajos, medios o altos. La columna "señal" describe qué se observa cuando el riesgo empieza a materializarse.

| ID | Riesgo | Etapa | Prob. | Imp. | Señal | Mitigación | Respuesta si ocurre |
|---|---|---|---|---|---|---|---|
| R-01 | La imagen de TeX Live (2,81 GB) hace lenta la primera instalación | 0 | Alta | Medio | Minutos de descarga en la primera prueba | Medir en la Etapa 0; documentar el tamaño; valorar una imagen reducida con los paquetes más usados | Ofrecer dos imágenes: completa y reducida |
| R-02 | Las carpetas montadas desde Windows y macOS no emiten eventos de cambio | 0, 1 | Alta | Medio | Una edición externa no aparece en el editor | Vigilancia por sondeo, relectura al enfocar la ventana y comprobación de revisión antes de guardar | Aumentar la frecuencia del sondeo y documentarlo |
| R-03 | Un registro de 0.1.0 guarda rutas absolutas del escritorio que el contenedor no ve | 0 | Media | Alto | "No se encuentra la carpeta enlazada" | Documentar la migración; ofrecer re-vincular desde la aplicación; detener la operación si el enlace falta, como ya hace el proyecto | Guion de migración paso a paso |
| R-04 | Regresiones al reescribir la interfaz | 1 | Media | Alto | Una función de 0.1.0 deja de aparecer en las pruebas de paridad | Matriz de paridad y pruebas de extremo a extremo antes de cerrar la etapa | La etapa no se cierra hasta recuperar la función |
| R-05 | El salto de versiones de DATA-TRACK (Next 15 a 16, React RC a 19.3) rompe el shell copiado | 1 | Media | Medio | Errores de tipo o de build tras copiar | Actualizar en una rama aislada, con la suite de DATA-TRACK como referencia | Fijar interinamente la versión que compile y planificar el salto |
| R-06 | "Siempre latest" rompe la construcción | todas | Media | Medio | Una actualización automática deja la suite en rojo | Versiones fijadas y automatización con pruebas obligatorias | Revertir la actualización; el cambio no entra |
| R-07 | Fuga de credenciales o de documentos privados | 1, 2, 5, 6 | Baja | Alto | Una clave aparece en un log o en el navegador | Cifrado en reposo, claves solo en el servidor, consentimiento explícito, revisión de secretos en CI | Rotar las claves afectadas y corregir con prueba de regresión |
| R-08 | Archivos grandes o auxiliares inflan el repositorio Git | 2 | Media | Medio | El repositorio crece rápido tras cada commit | `.gitignore` generado y aviso al superar cierto tamaño | Purga del historial con instantánea previa |
| R-09 | Un ZIP ajeno contiene rutas maliciosas o un archivo principal ambiguo | 3 | Media | Medio | Importación rechazada o plantilla que no compila | Validación antes de tocar nada (ya existe en el motor) y elección asistida del archivo principal | La plantilla queda marcada "por revisar" y no se ofrece hasta compilar |
| R-10 | El tablero copiado conserva dependencias ocultas de la empresa y los roles | 4 | Media | Medio | Errores de tipo o llamadas a tablas inexistentes | Lista de diez ajustes y pruebas del repositorio | Volver al archivo de origen y repetir el ajuste |
| R-11 | Un proveedor de IA cambia su API o sus límites | 5 | Media | Bajo | Errores 429 o de formato en un proveedor | AI SDK como capa intermedia y manejo explícito de errores | Deshabilitar el proveedor afectado hasta actualizar |
| R-12 | Envío accidental de un documento privado a un modelo de nube | 5 | Baja | Alto | Un usuario informa de un envío no esperado | Aviso con el tamaño y el proveedor antes de cada envío; proveedores locales marcados | Registro de envíos por conversación para auditar |
| R-13 | Conflictos de sincronización que pisan trabajo | 6 | Media | Alto | Tarjetas con contenido inesperado | Última escritura gana por registro, marcadores de borrado y ventana de revisión de conflictos | Restaurar desde la ventana de conflictos o desde el respaldo diario |
| R-14 | Diferencias entre Neon y Supabase (pooler, aviso, permisos) | 6 | Alta | Medio | Funciona con uno y falla con el otro | Sondeo como base común y aviso `LISTEN/NOTIFY` solo como acelerador; probar con ambos | Degradar a sondeo en el proveedor afectado |
| R-15 | Pérdida de datos por una actualización o un error del usuario | todas | Baja | Alto | Una restauración de emergencia | Respaldo diario automático antes de migrar; instantáneas antes de operaciones masivas | Restaurar el respaldo más reciente con el runbook |
| R-16 | Las API de GitHub y de Gitea difieren en pull requests y aprobaciones | 7 | Alta | Medio | Una operación funciona en GitHub y no en Gitea | Interfaz `GitProvider` con pruebas contra un Gitea de integración | Cubrir primero el proveedor del equipo y dejar el otro para la siguiente ola |
| R-17 | Alcance total muy grande y nada termina | todas | Alta | Alto | Etapas abiertas sin cerrar | Etapas con valor propio y definición de terminado estricta; 3, 4 y 5 en paralelo | Reducir el alcance de la etapa, nunca la definición de terminado |
| R-18 | "datacefsync" resulte ser una herramienta existente con otro diseño | 6, 7 | Baja | Medio | El usuario aclara el término | Pregunta abierta 1 registrada en el PRD general | Adaptar las Etapas 6 y 7 a esa herramienta |
| R-19 | El documento ordenado difiere del original sin que nadie lo note | migración (PRD 24) | Media | Alto | Una figura que falta o una página de más en el PDF ordenado | La compuerta de compilación comparada (D3) probó su valor en la copia real: atrapó un reescritor que salía de la carpeta con «../../» antes de entregar nada | No se crea el proyecto; se corrige el analizador y se repite la migración |

### Los cuatro riesgos que se siguen de cerca

1. **R-13 y R-14 (sincronización).** Son los de mayor incertidumbre técnica, y por eso la Etapa 6 se prueba contra un PostgreSQL que hace de nube dentro del propio Docker y después contra los dos proveedores reales.
2. **R-17 (alcance).** El plan completa ocho etapas; la definición de terminado y el orden por dependencias son la defensa principal.
3. **R-03 (rutas absolutas).** Afecta a quien ya usaba la versión 0.1.0 con carpetas enlazadas, y por eso la migración se documenta antes de ofrecer Docker como reemplazo.
4. **R-07 (secretos).** Un solo incidente compromete la confianza en la instalación, de modo que su revisión forma parte de la definición de terminado.

## Ejemplos

- Si en la Etapa 6 el aviso `LISTEN/NOTIFY` no funciona a través del pooler de Supabase, la aplicación no falla: sigue sondeando cada 5 segundos y se anota la limitación (R-14).

## Checklist de verificación

- [x] Cada riesgo tiene etapa, probabilidad, impacto, señal, mitigación y respuesta.
- [ ] El usuario revisa el registro y agrega los riesgos de negocio que conozca (pasa a ✅ aprobado).
