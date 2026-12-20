# 📖 Aprendizajes — LATEX-LOCAL-DATACEF

> Estado: 🔍 en revisión
> Proyecto: [LATEX-LOCAL-DATACEF](../README.md) · Documentos relacionados: [Actualización 2026-12-19](../98-actualizaciones/2026-12-19-planificacion-y-arquitectura.md) · [Riesgos](../00-arquitectura/08-riesgos-y-plan-de-mitigacion.md)

Registro continuo de lecciones. Cada entrada es una sola idea, con su título corto, para que sirva a la etapa que la necesite.

### Sobre el proyecto y su origen

1. **El motor ya era lo valioso**: la parte delicada de latex-local 0.1.0 es el motor Python ya probado (respaldo, revisión, reemplazo atómico), y conservarlo como servicio separado evita reescribir lo que funciona.
2. **Windows fallaba por tres llamadas**: `fcntl`, el vaciado de directorios y `os.killpg` impiden ejecutar 0.1.0 en Windows, y un contenedor Linux las resuelve sin tocar código.
3. **Las rutas absolutas no cruzan al contenedor**: un registro de 0.1.0 con carpetas enlazadas por ruta del escritorio necesita re-vinculación, y conviene documentar la migración antes de ofrecer Docker como reemplazo.
4. **Las carpetas montadas no emiten eventos**: en Windows y macOS la vigilancia de cambios debe hacerse por sondeo, y declararlo en la arquitectura evita descubrirlo como un defecto.

### Sobre la reutilización de código

5. **Buscar por función antes que por proyecto**: el tablero estaba en DATA-TRACK y no en el proyecto que se creía primero; buscar por el nombre de la función ("tablero", "tareas") habría ahorrado una exploración completa.
6. **Copiar obliga a fijar versiones**: para copiar el tablero tal cual hubo que dejar Chakra UI en la línea 2, además de Tailwind 3 y TypeScript 5; cada excepción a "siempre latest" necesita una condición de subida escrita.
7. **Un código sin tiempo real no se puede copiar para tiempo real**: el tablero de DATA-TRACK solo se actualiza al recargar, así que la sincronización se diseñó desde cero en lugar de buscarla donde no estaba.
8. **Un término del usuario que no aparece en ningún lado es una pregunta**: "datacefsync" no se localizó, y registrarlo como pregunta abierta es más honesto que inventar una definición.
9. **El origen se anota con commit**: escribir repositorio y commit junto a cada pieza copiada permite repetir la copia y saber qué se adaptó.

### Sobre datos y sincronización

10. **PostgreSQL 17 es el común denominador**: Neon admite de la 14 a la 19 y Supabase solo documenta la 15 y la 17; elegir la versión local por la nube evita mantener dos dialectos.
11. **La cola de salida nace en la misma transacción**: un cambio sin fila en la cola sería una pérdida silenciosa, y el disparador que escribe ambas cosas lo garantiza.
12. **La regla de conflicto debe ser determinista**: al comparar sellos de tiempo hace falta un desempate (el identificador del dispositivo) y corregir el reloj propio con el de la nube.
13. **Git y `SafeStore` conviven con una regla simple**: lo que solo agrega commits se ejecuta directo, y lo que reescribe archivos lo hace el motor con instantáneas antes y después.
14. **`localhost` dentro de Docker es el contenedor**: para alcanzar un modelo local del computador se usa `host.docker.internal`, y los valores iniciales de la pantalla de IA deben reflejarlo.

### Sobre versiones y seguridad

15. **Las versiones se verifican, no se recuerdan**: consultar npm, PyPI, Docker Hub y GitHub el mismo día arrojó números distintos de los esperados (Compose en la línea 5, Node 26 como LTS), y una tabla de versiones es una fotografía con fecha.
16. **Compartir un rol en la nube protege contra accidentes, no contra personas**: la identidad por token con un único rol de PostgreSQL se declara como limitación y se anota su mejora.

### Sobre el trabajo con el vault

17. **La ruta del vault se comprueba antes de escribir**: la ruta que declara la skill `datacef` estaba desactualizada respecto de la carpeta real del vault, y usar la ruta vigente evitó documentar en el lugar equivocado.
18. **El estado de un comando con tubería engaña**: un `git stash pop` seguido de una tubería devolvió éxito aunque había conflicto; el código de salida se comprueba sin tuberías y se buscan los marcadores de conflicto.
19. **En el vault no se usa `git add -A`**: hay trabajo del usuario sin confirmar, y solo se agrega la carpeta del proyecto que se publica.
20. **Un archivo escrito se revisa antes de publicar**: un documento quedó guardado con un texto vacío por un error de envío, y una búsqueda del texto sospechoso en toda la carpeta lo detectó a tiempo.

### Sobre pruebas y trabajo en paralelo

21. **La base desechable reproduce las migraciones, no el controlador**: probada con un literal SQL, la marca de versión de la siembra parecía fallar (`2::jsonb` no se convierte); con postgres.js el parámetro viaja sin tipo y PostgreSQL lo lee como `jsonb`. Las migraciones se prueban con literales en una base temporal; el SQL que la aplicación envía con parámetros se comprueba además con el controlador real antes de declararlo roto.
22. **Las reglas puras se separan de la base de datos**: mover a un módulo sin base de datos el orden de la cadena, los catálogos y la depuración permitió probarlos en milisegundos y que el navegador los importe.
23. **Con dos sesiones sobre el mismo árbol se edita por encima de la versión vigente**: antes de tocar un archivo compartido se vuelve a leer, se comprueba su fecha de modificación y se cambian solo los fragmentos necesarios; si sigue cambiando, se deja para el final.
24. **Reconstruir un contenedor compartido es una operación en conflicto**: la otra sesión probaba en el navegador mientras el código nuevo esperaba su reconstrucción, y reconstruir la habría interrumpido; la prueba en navegador se planifica para cuando no haya actividad.
25. **En una cadena de proveedores el modelo pertenece a cada proveedor**: el modelo que el usuario elige a mano solo se pide al primero de la cadena; si la llamada conmuta al respaldo, este responde con su propio modelo vigente. Pedirle al respaldo local un modelo de nube hizo fallar la primera versión de la conmutación.
26. **Antes de rehacer una pantalla se lee la que hay**: la pantalla de proveedores ya tenía filas plegables y formulario hechos por la otra sesión; rehacerla desde cero habría borrado su trabajo, y bastó con añadirle ranuras, avisos y el alta.
27. **Un servidor local puede ignorar el nombre del modelo**: el modelo local del equipo contesta a cualquier nombre, así que una prueba que espere fallo por modelo inexistente da un falso verde; el fallo se provoca con una dirección inalcanzable.
28. **Las suposiciones de una prueba no se comprueban sobre las filas del dueño**: una comprobación que esperaba «ningún proveedor disponible» llamó de verdad al proveedor local del usuario y le registró un envío. Las filas del dueño solo se leen; cada llamada de prueba se hace con proveedores que la propia prueba crea y borra.

### Sobre compilar un proyecto real (PRD 23)

29. **latexmk no repite una compilación que falló**: si desde el fallo no cambió ningún archivo que TeX llegó a leer, se niega a correr («errors on a previous run»); corregir la configuración o subir la figura que faltaba no bastaba. `-g` obliga a una pasada por petición. Apareció con la copia del artículo real, cuando el arreglo de las rutas ya estaba y seguía sin compilar.
30. **El registro de TeX también se corta a 79 columnas**: no solo el terminal. Un error con una ruta larga llegaba partido en el `.log`; recomponer líneas al leerlas habría sido frágil, y `max_print_line` lo evita en el origen.
31. **Los avisos de una compilación buena están en el registro de la última pasada**: la salida de latexmk repite los de las pasadas intermedias (100 frente a 13 en la copia real); y BibTeX escribe los suyos en otro archivo, con otro formato.
32. **Cuando un estado depende de otro, se piden juntos**: el efecto que elige el archivo inicial veía los archivos antes que la configuración y abría el primero por orden alfabético, aunque su lógica ya prefiriera el principal.
33. **Una prueba de regresión se ve fallar primero**: la prueba de `latexmk -g` se ejecutó contra la imagen vieja del motor y falló justo donde debía. Un verde que nunca se vio rojo no demuestra que prueba el arreglo.
34. **Los selectores de un recorrido se contrastan con el marcado real**: dos selectores del guion de navegador apuntaban a botones de la barra en vez de a las pestañas; volcar el texto y el HTML evitó corregir el producto por un fallo del guion.
35. **Dos vistas con el mismo contenido no son un duplicado**: el panel de problemas muestra una lista compacta y, debajo, una tarjeta por aviso; contar líneas en toda la página daba «dos veces» donde la API devolvía una.

### Sobre cargar y ordenar proyectos existentes (PRD 24)

36. **Un mismo usuario tiene varias convenciones**: el artículo, el formato de revista y la propia aplicación ordenan distinto; por eso la migración se diseñó como perfiles elegibles y no como una carpeta fija.
37. **Un organizador anterior enseñó más por lo que le faltó que por su código**: movía archivos y reescribía una línea, pero no tenía vista previa, no verificaba con una compilación y ataba el proyecto a un coordinador propio; el diseño nuevo nace de esos tres huecos.
38. **Los guiones de prueba se escriben como archivos**: las secuencias con barra invertida escritas dentro de una orden de consola no llegan literales; escribir el guion con la herramienta de archivos (y copiarlo al contenedor si hace falta) evita fallos que parecen del código.
39. **Con un manuscrito real se prueba sobre una copia subida por la API**: el repositorio original solo se leyó; el contenido del artículo no entró en el repositorio ni en el vault (se describe de forma genérica) y las capturas quedaron en un directorio temporal.

### Sobre plantillas, vista previa y primera credencial (PRD 25)

40. **Una instalación nueva de prueba se levanta sin tocar la real**: copiar el `docker-compose.yml` cambiando solo el nombre del proyecto de Compose, con su propio `.env` y otro puerto, reutiliza las imágenes ya construidas y deja la instalación real intacta; al final, `down -v` siempre con `-f` apuntando al compose de prueba.
41. **La clave pública solo sirve una vez**: escribirla en las plantillas (`.env.example` y la mínima interna del coordinador) evita errores del usuario en el primer ingreso, y la obligación de cambiarla al entrar la elimina después; la sección del `.env` queda solo como vía de restablecimiento.
42. **El registro de respuestas del navegador no ve el favicon**: la petición del icono no aparece en `page.on('response')`, así que el 404 previo se atribuye comprobándolo con una petición directa (`GET /favicon.ico`) en vez de esperar capturarla.
43. **`isVisible()` no espera y un verde apresurado engaña**: dos comprobaciones del recorrido fallaron porque la página aún no había renderizado los datos; `waitFor` del localizador es la forma honesta de esperar contenido que llega por red.
44. **Un ZIP de macOS se fabrica, no se descarga**: para probar la importación con `__MACOSX/` y `.DS_Store` conviene armar el ZIP con un guion propio (el de Overleaf viene limpio), y la detección de la carpeta contenedora debe ignorar esas sombras antes de contar archivos.

45. **TeX resuelve las rutas desde donde compila, no desde donde referencia**: una ruta nueva calculada relativa a la carpeta del capítulo («../../imagenes/…») se salía del proyecto y no compilaba; la ruta nueva se calcula contra la carpeta del principal en la raíz. La compuerta por compilación atrapó el defecto antes de entregar nada (R-19 haciendo su trabajo).
46. **La compilación comparada necesita las mismas rutas de búsqueda**: sin pasar las `search_paths` del proyecto original a la copia temporal, un principal en subcarpeta no ve sus figuras de la raíz y la compuerta fallaría por un artefacto de la copia, no del documento.
47. **Un ZIP se arma con deflate crudo**: el deflate de Node trae envoltorio zlib y Python lo rechaza como «invalid stored block lengths»; `deflateRawSync` es el que vale para armar uno a mano.
48. **Un módulo de servidor no se importa desde el navegador**: `engine.ts` trae `next/server` y rompía la página al hidratar; los tipos compartidos van a un módulo puro y el navegador llama a las rutas `/api` de la web.

49. **Una función async nunca va dentro de `asyncio.to_thread`**: el hilo la llama, obtiene la corrutina y la devuelve sin ejecutarla («'coroutine' object is not iterable» en el navegador). La ruta se espera directo en el bucle; el to_thread es para funciones síncronas de red o disco.
50. **El código incorporado «por incorporar» se prueba de punta a punta en el primer uso real**: el validador DOI traía cuatro defectos latentes (async mal envuelto, nombre de variable equivocado, await sobre función síncrona y un dict donde se esperaba texto) que solo afloraron cuando el usuario lo corrió sobre su proyecto ordenado; la prueba con entradas sintéticas de un solo DOI no los cubría.

51. **Un registro archivado sigue ocupando su nombre**: la fila con `archivado_en` conserva el UNIQUE de `carpeta`, así que renombrar un proyecto al nombre de un archivado rompía con 500; el chequeo preventivo (409 con «restáuralo primero») antes de mover nada evita el error y le da al usuario la salida clara.

### Sobre publicar el README y cerrar la paridad de respaldos

52. **Cada afirmación del README se comprueba en el código antes de escribirla**: la sección de respaldos decía «antes de compilar y cada diez minutos», copiada del texto del editor clásico, y ni ese editor ni la web 2.0 lo hacían (solo la CLI respalda antes de compilar). Verla destapó tres huecos reales de la web: sin botón de respaldo manual, sin descarga del proyecto y un aviso que prometía un respaldo al compilar.
53. **Un texto de interfaz también es una afirmación que hay que comprobar**: el aviso «Compila o abre el proyecto para generarlos» venía de la paridad con el editor clásico y nadie lo había contradicho porque el respaldo de abrir la sesión siempre llegaba primero. Un proyecto recién creado, visitado en Historial sin abrir el editor, fue el caso que lo puso a la vista.
54. **GitHub quita los atributos `style` del README**: se maqueta con lo que sobrevive a su saneador (`align`, `<picture>` para el logo según el tema, tablas, `<details>`, avisos `> [!…]` y anclas `<a name>`). Renderizarlo con `gh api markdown` antes de publicar muestra lo que sobrevive sin tener que hacer commits de prueba.
55. **Un nombre visible se escribe, no se deriva**: `clave.capitalize()` producía «Articulo» y «Presentacion» sin tilde; la pista fue un filtro de captura que no encontraba las tarjetas. La corrección solo toca el título que la versión anterior escribía y respeta los cambiados a mano.
56. **Un guion verde paquete por paquete puede fallar en la raíz**: `npm test` salía con código 1 porque `worker` y `sync` declaraban `vitest run` sin pruebas; `--passWithNoTests` en esos dos devolvió la salida limpia. Se descubrió al ejecutar el mandato tal como lo documenta el README.
57. **El logo no se captura de la pantalla**: la marca es texto con CSS y las capturas transparentes arrastraban el brillo del menú lateral; se construyó en HTML con la misma fuente y se renderizó en versión clara y oscura.
58. **Antes de corregir el producto por un rojo, se mira si el rojo es del guion**: dos fallos de la prueba nueva de respaldos eran supuestos del guion (esperaba un respaldo inicial que el producto no promete y leía el tamaño en vez del nombre del ZIP). Listar el ZIP descargado con una herramienta aparte decidió cuál de los dos estaba equivocado.
59. **Una captura también es contenido que se publica**: el escaneo del texto de los commits salió limpio, pero la imagen de Papers mostraba el catálogo real con su única fila y, con ella, el tema de investigación de su dueño. La regla de no publicar catálogos vale para los píxeles: cada PNG se lee antes de subir. La toma se repitió con filas temporales de clásicos de TeX, creadas y borradas por la API, filtradas con la búsqueda «tex» y comprobando al final que el catálogo quedara exactamente igual.
