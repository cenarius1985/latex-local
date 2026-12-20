# 🔐 LaTeX Local — Autenticación, tokens y secretos

> Estado: 🔍 en revisión
> Proyecto: [LATEX-LOCAL-DATACEF](../README.md) · Documentos relacionados: [Modelo de datos](../02-base-de-datos/01-modelo-de-datos.md) · [Arquitectura de software](../00-arquitectura/02-arquitectura-de-software.md) · [PRD Etapa 1](../00-arquitectura/12-prd-etapa-1-plataforma-web.md) · [PRD Etapa 5](../00-arquitectura/16-prd-etapa-5-asistente-ia.md)

## Objetivo

Definir cómo se protege el acceso a la instalación y cómo se guardan y se usan las credenciales de terceros (GitHub, Gitea, proveedores de IA y nube), para que nada sensible salga de la instalación ni llegue al navegador.

## Alcance

Dentro: cuentas y sesiones, registro y recuperación, el token de servicio del motor, el cifrado en reposo, la validación de las direcciones de los proveedores de IA y la identidad en la nube. Fuera: el detalle columna a columna del modelo de datos y la configuración de Docker.

## Contenido

### Principios

1. **Nada sensible en el navegador.** Las claves se escriben una vez, viajan al servidor y no vuelven; el navegador solo recibe un indicador de "configurado".
2. **Nada sensible en el repositorio ni en los registros.** El archivo `.env.example` solo enumera nombres, y los registros de la aplicación nunca contienen claves, contraseñas ni contenido de documentos.
3. **Mínimo privilegio entre servicios.** El motor no publica puertos y solo acepta peticiones con el token de servicio; la base de datos solo es alcanzable dentro de la red de Docker.
4. **Consentimiento antes de enviar.** Ningún documento ni fragmento sale de la instalación sin que el usuario lo haya autorizado.
5. **Sin telemetría.** La aplicación no reporta nada a nadie.

### Cuentas

- **Registro.** Correo (normalizado a minúsculas) y clave de al menos 10 caracteres, comprobada contra una lista de claves frecuentes incluida en el repositorio, de modo que la comprobación no dependa de internet.
- **Primer usuario.** Es el dueño de la instalación. Los registros siguientes exigen un código de invitación creado por el dueño, de un solo uso y con caducidad de 7 días.
- **Almacenamiento.** La clave se guarda como hash Argon2id con 64 MiB de memoria, 3 iteraciones y paralelismo 1, mediante `@node-rs/argon2`.
- **Recuperación.** Al registrarse se muestra una clave de recuperación de un solo uso, que se guarda como resumen. Si el usuario la emplea, la aplicación le permite fijar una clave nueva y cierra todas sus sesiones. No hay correo en la v1 (pregunta abierta 4 del PRD general).
- **Bloqueo.** Cinco intentos fallidos en 15 minutos bloquean el acceso durante 15 minutos, por cuenta y por dirección de origen. DATA-TRACK ya tiene una especificación de este comportamiento (`04_login_throttle`) que se reutiliza.

### Sesiones

- El token de sesión son 32 bytes aleatorios; la base guarda su resumen SHA-256, de modo que un volcado de la base no permite suplantar a nadie.
- Vive en la cookie `latex_session`, con `HttpOnly`, `SameSite=Lax` y `Secure` cuando la instalación se sirve por HTTPS.
- Dura 30 días con renovación al usarse. Al existir en el servidor, "cerrar sesión en todos los equipos" es posible.
- Contra la falsificación de peticiones conviven tres barreras: la cookie `SameSite`, la comprobación de `Origin` en toda operación que cambie algo (el motor ya la aplica y la conserva) y el token de doble envío en las acciones de servidor.

### Entre servicios

| Comunicación | Cómo se protege |
|---|---|
| Navegador y `web` | Sesión con cookie `httpOnly` y comprobación de origen |
| `web` y `worker` con `latex-engine` | Cabecera `Authorization` con `LATEX_ENGINE_TOKEN`; el motor rechaza cualquier petición sin ella |
| `web` y `worker` con `db` | Contraseña de PostgreSQL declarada en `.env`; sin puertos publicados |
| `worker` con GitHub, Gitea, Neon y Supabase | Credenciales configuradas por el usuario, cifradas en reposo |

El motor hoy comprueba el origen de las peticiones porque lo llama directamente el navegador. Al convertirse en servicio interno, esa comprobación se sustituye por el token de servicio y por una cabecera con el usuario que entrega `web`.

### Cifrado en reposo

- La clave `APP_ENCRYPTION_KEY` son 32 bytes en base64, generados al instalar y guardados solo en `.env`, con permisos restringidos y fuera del repositorio.
- Cada credencial se cifra con AES-256-GCM, con un vector de inicialización distinto en cada escritura y con el nombre de la tabla, la columna y el identificador del registro como datos autenticados. Así no se puede trasladar un texto cifrado de una columna a otra.
- El texto cifrado lleva un byte de versión de clave, para poder rotarla sin descifrar todo de golpe.
- La clave que firma las comprobaciones de sesión se deriva de la misma clave maestra con HKDF, de modo que el usuario administra un solo secreto.
- Si se pierde la clave maestra se pierden las credenciales guardadas y el usuario debe volver a escribirlas; los documentos no se ven afectados, porque no se cifran.

### Credenciales de terceros

| Servicio | Tipo de credencial | Alcance mínimo |
|---|---|---|
| GitHub | Token de acceso de grano fino | Solo los repositorios seleccionados, con lectura y escritura |
| Gitea | Token de acceso | Lectura y escritura de repositorios |
| Proveedores de IA | Clave de API; los locales pueden no tener | La que exige el proveedor |
| Neon o Supabase | Cadena de conexión del rol de aplicación más el token de miembro | Solo el esquema de sincronización |

En todos los casos la interfaz muestra "configurado" y los últimos cuatro caracteres. El botón de probar la conexión se ejecuta en el servidor, y los mensajes de error se depuran antes de mostrarse, para que una cadena de conexión con clave nunca aparezca en pantalla ni en un registro. En los proveedores de IA esa depuración sustituye la llave por `[llave]`, recorta los formatos conocidos y limita el texto a 300 caracteres antes de guardarlo como último error del proveedor.

En los proveedores de IA, además:

- La interfaz muestra «sin llave» o «llave …1234»; la llave nunca vuelve al navegador.
- Solo el dueño de la instalación guarda llaves, asigna los roles de principal y respaldo, prueba la conexión, consulta el catálogo y elimina proveedores. Los miembros ven el estado enmascarado.
- La marca de «proveedor local», que habilita las direcciones privadas, solo la fija el dueño al crear el proveedor.
- La llave de Gemini viaja en la cabecera `x-goog-api-key`, nunca en la dirección, para que no quede en registros.

### Direcciones de los proveedores de IA

Como el usuario puede escribir la URL de su modelo, la aplicación debe impedir que esa libertad se use para alcanzar servicios internos.

- Solo se admiten esquemas `http` y `https`, sin usuario ni clave dentro de la URL.
- Los proveedores de nube exigen `https` y un nombre de dominio público.
- Los proveedores marcados como locales admiten direcciones privadas y los nombres con los que Docker ve al computador anfitrión (`host.docker.internal`), porque para eso existen.
- Siempre se bloquean las direcciones de metadatos de la nube (`169.254.0.0/16`) y los nombres internos de la propia instalación (`db`, `latex-engine`, `web`, `worker`).
- No se siguen redirecciones, y cada petición tiene tiempo límite y tamaño máximo de respuesta.

### Identidad en la nube (Etapa 6)

Cada integrante recibe un token personal; la nube guarda su resumen y las políticas RLS usan el miembro que el token identifica. En la v1 todos comparten el mismo rol de PostgreSQL, de modo que las políticas evitan accidentes pero no a un integrante con la clave y malas intenciones. Un rol por integrante queda registrado en el backlog.

### Qué se registra y qué nunca

| Se registra | Nunca se registra |
|---|---|
| Inicios y cierres de sesión, intentos fallidos, cambios de credenciales | Contraseñas y tokens |
| Operaciones de Git (`git_operaciones`) | Cadenas de conexión |
| Envíos a la IA: proveedor, tamaño y fecha | Contenido del documento en los registros |
| Quién contestó cada mensaje del chat (`mensajes_ia.proveedor_id`, `rol_usado`) | La llave dentro de los mensajes de error |
| Errores de sincronización | Contenido de las tarjetas en los registros |

Las conversaciones con la IA sí se guardan en la base local, a la vista del usuario, porque son parte de su trabajo.

## Ejemplos

```bash
# .env.example (solo nombres; los valores se generan en la instalación)
LATEX_PORT=8765
LATEX_BIND=127.0.0.1
LATEX_URL=http://localhost:8765
LATEX_PROJECTS_DIR=./projects
LATEX_DATA_DIR=./data
POSTGRES_USER=latex
POSTGRES_PASSWORD=
POSTGRES_DB=latex_local
APP_ENCRYPTION_KEY=
LATEX_ENGINE_TOKEN=
GITEA_PORT=3001
TZ=America/Santiago
```

## Checklist de verificación

- [x] Cada tipo de secreto tiene forma de guarda y responsable de lectura.
- [x] La comunicación entre servicios está protegida y justificada.
- [x] La política de direcciones de IA cubre el caso local y bloquea los servicios internos.
- [x] La edición de proveedores de IA queda para el dueño y los mensajes de error se depuran (cobrado por pruebas automatizadas; ver [PRD de proveedores de IA](../00-arquitectura/21-prd-proveedores-ia-principal-respaldo.md)).
- [ ] El usuario aprueba el documento de seguridad (pasa a ✅ aprobado).
