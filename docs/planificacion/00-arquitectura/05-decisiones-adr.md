# ⚖️ LaTeX Local — Decisiones de arquitectura (ADR)

> Estado: 🔍 en revisión
> Proyecto: [LATEX-LOCAL-DATACEF](../README.md) · Documentos relacionados: [Arquitectura de software](../00-arquitectura/02-arquitectura-de-software.md) · [Stack tecnológico](../00-arquitectura/03-stack-tecnologico.md) · [Diseño de sincronización](../00-arquitectura/09-diseno-de-sincronizacion.md)

## Objetivo

Dejar por escrito las decisiones estructurales del proyecto, con el contexto que las motivó, sus consecuencias y las alternativas que se descartaron, para que nadie tenga que reconstruir el razonamiento cuando llegue el momento de implementar o de cambiar de opinión.

## Alcance

Dentro: trece decisiones que afectan a más de una etapa. Fuera: las decisiones menores, que quedan registradas en el PRD de la etapa que las toma.

## Contenido

Cada registro sigue el mismo esquema: contexto, decisión, consecuencias y alternativas descartadas. Todas están en revisión hasta que el usuario las apruebe.

### ADR-01 — Docker Compose como unidad de despliegue

- **Contexto.** latex-local 0.1.0 exige instalar Python, un entorno virtual y TeX Live, y solo corre en macOS y Linux. En Windows falla porque el almacenamiento usa `fcntl`, sincroniza directorios con una llamada que no existe allí y termina los procesos con `os.killpg`.
- **Decisión.** La aplicación completa se despliega con Docker Compose, en contenedores Linux, con perfiles para los servicios opcionales.
- **Consecuencias.** Cualquier sistema con Docker la ejecuta sin adaptar código, y todas las pruebas corren en el mismo entorno que usará el usuario final. A cambio, la imagen de TeX Live pesa 2,81 GB comprimidos y las carpetas montadas desde Windows y macOS no emiten eventos de cambio, por lo que la vigilancia se hace por sondeo.
- **Alternativas descartadas.** Portar el código a Windows nativo obligaría a mantener tres plataformas para siempre; un instalador nativo por sistema multiplica el trabajo; Kubernetes es desproporcionado para una instalación de escritorio.

### ADR-02 — El motor LaTeX se conserva como servicio separado

- **Contexto.** El motor en Python es la parte más delicada del sistema y ya está verificado: respaldo antes de cada escritura, comprobación de revisión, reemplazo atómico y compilación del archivo principal.
- **Decisión.** El motor se mantiene como el servicio `latex-engine` y es el único que toca los archivos del proyecto. La interfaz le habla por HTTP interno con un token de servicio.
- **Consecuencias.** Se conserva el código y su suite de pruebas sin reescribirlos, y la interfaz se reconstruye en segundos sin tocar el motor. El precio es un contenedor más y la necesidad de proteger la comunicación entre ambos.
- **Alternativas descartadas.** Reescribir el motor en TypeScript descartaría código probado a cambio de una uniformidad que no aporta al usuario; incrustarlo en el proceso web acoplaría su despliegue y su reconstrucción.

### ADR-03 — Next.js 16 con Horizon UI sobre la base de DATA-TRACK

- **Contexto.** El usuario pidió un front con Horizon UI, con login y registro, y autorizó copiar código de sus proyectos para ahorrar trabajo. DATA-TRACK ya reúne el shell de Horizon UI, las pantallas de acceso y el tablero, sobre la variante Chakra.
- **Decisión.** La aplicación web se construye tomando DATA-TRACK como base y actualizando Next.js 15.1.4 a 16.5.3, React a 19.3.1, TypeScript a 5.9.3 y Tailwind a 3.4.19.
- **Consecuencias.** El shell, las pantallas de acceso y el tablero se copian en lugar de escribirse. La autenticación de DATA-TRACK, apoyada en Supabase, se sustituye por la local del ADR-05, y Chakra UI queda en su línea 2 mientras Horizon UI no se portee.
- **Alternativas descartadas.** La variante Tailwind de Horizon UI, usada en emporio-denisse y en el frontend de MRI, obligaría a reescribir los componentes base del tablero; conservar la interfaz vanilla no permite ofrecer cuentas ni el diseño pedido.

### ADR-04 — PostgreSQL local con postgres.js y migraciones SQL numeradas

- **Contexto.** La aplicación necesita guardar usuarios, proyectos, tablero y ajustes, y el mismo programa debe hablar después con Neon o Supabase.
- **Decisión.** Base de datos PostgreSQL en un contenedor, acceso con postgres.js y migraciones como archivos SQL numerados que se aplican al arrancar, sin ORM.
- **Consecuencias.** El mismo dialecto corre en local y en la nube, y el motor de sincronización dispone de transacciones, `jsonb`, `LISTEN/NOTIFY` y bloqueos por fila sin pelear con una abstracción. La contrapartida es escribir y revisar SQL a mano.
- **Alternativas descartadas.** SQLite simplifica la instalación, pero no ofrece las funciones en que se apoya la sincronización y obligaría a mantener dos dialectos; Drizzle y Prisma ocultan justo las transacciones que la sincronización necesita controlar.

### ADR-05 — Autenticación local, independiente de la nube

- **Contexto.** Todo lo obligatorio debe funcionar sin internet y la nube puede ser Neon, que no trae autenticación.
- **Decisión.** Tablas propias de usuarios y sesiones, contraseñas con Argon2id, sesión en cookie `httpOnly`. El primer registro es el dueño de la instalación; los siguientes requieren un código de invitación; la recuperación usa una clave de un solo uso mostrada al registrarse.
- **Consecuencias.** El acceso no depende de ningún servicio externo y el equipo es dueño de sus datos. A cambio, la seguridad de la autenticación es responsabilidad del proyecto y debe auditarse (ver [seguridad](../01-seguridad/01-autenticacion-tokens-y-secretos.md)).
- **Alternativas descartadas.** Supabase Auth ata la aplicación a Supabase y a internet; NextAuth añade una capa que no resuelve la identidad de nube que exige la Etapa 6.

### ADR-06 — Proveedor Git abstracto: local, GitHub y Gitea

- **Contexto.** El usuario pidió guardar los cambios y volver atrás, y también que un equipo trabaje con ramas y aprobaciones. No todos los equipos quieren usar GitHub.
- **Decisión.** Una interfaz `GitProvider` con tres implementaciones: local (repositorio Git dentro de la carpeta, sin servidor), GitHub (API REST con token de acceso) y Gitea (API propia). Las operaciones que modifican archivos del proyecto las ejecuta el motor, con instantánea antes y después.
- **Consecuencias.** El flujo de equipo funciona igual con GitHub o con el servidor propio, y Git local basta para el usuario individual. El coste es mantener dos API de pull requests.
- **Alternativas descartadas.** Depender solo de GitHub ata al equipo a un tercero; `isomorphic-git` (1.45.14), escrito en JavaScript puro, es más lento y no cubre bien las combinaciones con conflictos.

### ADR-07 — Historial doble: `SafeStore` por guardado y Git por hito

- **Contexto.** `SafeStore` guarda una versión por cada guardado, pero no conoce hitos, ramas ni etiquetas; Git trabaja con hitos, demasiado gruesos para recuperar un párrafo de hace un minuto.
- **Decisión.** Se conservan los dos historiales. Ninguna escritura evita `SafeStore`; el `.gitignore` generado excluye `.latex-local/`; una política de commit automático crea los hitos.
- **Consecuencias.** El usuario recupera tanto borradores breves como versiones entregadas, y la vuelta atrás es reversible porque va acompañada de instantáneas. La interfaz debe explicar la diferencia entre ambos historiales.
- **Alternativas descartadas.** Git solo perdería las protecciones ya verificadas; `SafeStore` solo no ofrece ramas ni trabajo en equipo.

### ADR-08 — Asistente de IA con AI SDK y credenciales cifradas

- **Contexto.** El usuario quiere Claude, GPT, DeepSeek, Kimi (Moonshot) y GLM (Z.AI), más modelos locales de Ollama o LM Studio, con o sin credenciales y con URL configurable.
- **Decisión.** AI SDK como capa única: Anthropic y OpenAI con sus proveedores nativos; DeepSeek, Moonshot, Z.AI, Ollama y LM Studio por el proveedor compatible con OpenAI, con URL base editable. Las credenciales se cifran en la base y solo las lee el servidor. Ningún texto sale sin consentimiento y cada proveedor tiene límite de gasto.
- **Consecuencias.** Una sola interfaz para todos los proveedores y una pantalla de ajustes común. Algunas funciones específicas de un proveedor pueden llegar con retraso respecto de su API.
- **Alternativas descartadas.** Un cliente HTTP por proveedor multiplica el código; LangChain aporta más de lo que este asistente necesita.

### ADR-09 — Local-first: cola de salida, última escritura gana y marcadores de borrado

- **Contexto.** El usuario quiere que las tarjetas se intercambien entre instalaciones y que todas vean el avance casi en tiempo real, con la nube en Neon o en Supabase y sin perder nada al desconectarse.
- **Decisión.** Cada cambio se escribe en la base local y en una cola de salida en la misma transacción; el worker envía la cola a la nube, que lleva un registro numerado de cambios; las demás instalaciones lo leen por sondeo y, cuando el proveedor lo permite, por aviso `LISTEN/NOTIFY`. Los conflictos se resuelven por registro con última escritura gana y los borrados dejan un marcador. El detalle está en [Diseño de sincronización](../00-arquitectura/09-diseno-de-sincronizacion.md).
- **Consecuencias.** El tablero funciona sin conexión y converge en segundos al volver. La convergencia es eventual, así que existe una ventana corta de conflictos que la interfaz permite revisar.
- **Alternativas descartadas.** Supabase Realtime no sirve para Neon; los CRDT (Yjs 13.6.33) resuelven edición de texto simultánea, un problema mayor que el de las tarjetas, y quedan reservados para el backlog; exportar e importar a mano no es "casi en tiempo real".

### ADR-10 — PostgreSQL 17 para coincidir con Neon y con Supabase

- **Contexto.** Neon admite PostgreSQL 14 a 19 (por defecto 18). La documentación de Supabase solo menciona 15 y 17. La base local debería compartir la versión mayor con la nube para evitar sorpresas al aplicar el mismo SQL.
- **Decisión.** La base local usa PostgreSQL 17.
- **Consecuencias.** El esquema de nube se prueba contra la misma versión que correrá en el proveedor. No se usan funciones exclusivas de versiones posteriores, como `uuidv7()` nativo; los identificadores se generan con `gen_random_uuid()`.
- **Alternativas descartadas.** PostgreSQL 18 o 19 coincidirían con Neon pero no con Supabase.

### ADR-11 — "Siempre latest": última estable, fijada y actualizada por automatización

- **Contexto.** El usuario pidió usar siempre las últimas versiones, pero una construcción que cambia sola por una etiqueta móvil no es reproducible.
- **Decisión.** Se adopta la última versión estable publicada, se fija con número exacto y se actualiza con automatización semanal que ejecuta la suite completa antes de aceptar el cambio. Existen tres excepciones documentadas: TypeScript 5.9.3, Tailwind 3.4.19 y Chakra UI 2.10.10 (ver [stack tecnológico](../00-arquitectura/03-stack-tecnologico.md)).
- **Consecuencias.** El proyecto se mantiene actual sin que una actualización externa rompa una instalación. Las excepciones se revisan en cada hito.
- **Alternativas descartadas.** Usar etiquetas `latest` a ciegas rompe la reproducibilidad; fijar versiones antiguas contradice el pedido del usuario.

### ADR-12 — Plantillas como carpetas extraídas de un ZIP, con detección del archivo principal

- **Contexto.** Overleaf entrega los proyectos como ZIP, y su estructura varía: a veces hay una carpeta contenedora y el archivo principal no siempre se llama `main.tex`.
- **Decisión.** El motor valida y extrae el ZIP a una carpeta del volumen `app-data`, junto con un archivo de metadatos; detecta el archivo principal y el motor con reglas explícitas y, si hay varios candidatos, el usuario elige. La vista previa se compila en una carpeta temporal. El repositorio solo incluye plantillas de demostración escritas para el proyecto.
- **Consecuencias.** Las plantillas se revisan, se previsualizan y se reutilizan sin tocar el original. No se distribuyen plantillas de terceros, porque sus licencias son distintas.
- **Alternativas descartadas.** Descargar directo de la galería de Overleaf exige cuenta y no se pidió para la v1; guardar el ZIP sin extraer impide previsualizar y examinar los archivos.

### ADR-13 — Tablero sin roles en local; roles solo a nivel de proyecto en equipo

- **Contexto.** El usuario pidió copiar el tablero de DATA-TRACK "sin los roles, aquí solo es un usuario".
- **Decisión.** El tablero se porta por proyecto, eliminando la empresa, los miembros de empresa, las funciones `authz.*` y las políticas RLS. Se conservan las reglas de integridad que no dependen de roles. En la Etapa 7 aparecen dos roles de proyecto, `lider` y `miembro`, y la asignación de tarjetas vuelve solo en modo equipo.
- **Consecuencias.** Menos código que transportar y una experiencia simple para el autor individual. El SQL de origen (migración `0103_tareas.sql`) se adapta en lugar de copiarse tal cual.
- **Alternativas descartadas.** Cargar toda la maquinaria de roles y desactivarla por configuración mantiene caminos muertos y aumenta la superficie de errores.

## Ejemplos

- Si el usuario decide que su equipo usará solo GitHub, el ADR-06 no cambia: la implementación de Gitea no se desarrolla y el contenedor `gitea` no se levanta.
- Si en el futuro Supabase y Neon coinciden en PostgreSQL 18, el ADR-10 se revisa en el hito siguiente y la base local sube de versión con un respaldo previo.

## Checklist de verificación

- [x] Cada ADR declara contexto, decisión, consecuencias y alternativas.
- [x] Los ADR enlazan con el documento que desarrolla su detalle.
- [ ] El usuario aprueba los trece ADR (pasan a ✅ aprobado).
