# Revisión editorial en la instalación local

El dueño sigue editando el documento oficial. Los miembros y revisores reciben una rama de trabajo privada del proyecto al abrirlo. Un lector consulta el oficial. El dueño asigna roles en **Revisiones → Permisos del equipo**.

1. El colaborador guarda las modificaciones y abre **Enviar a revisión**. Escribe un resumen y envía la versión guardada. Si vuelve a editar, debe presentar de nuevo la propuesta.
2. El dueño o un revisor distinto del autor abre **Revisiones**, compara los archivos y puede comentar una línea, pedir correcciones o rechazar indicando el motivo.
3. Para integrar, resuelve cada conflicto, comprueba los cambios de cifras y pulsa **Compilar integración**. Las sugerencias de IA requieren una acción expresa del dueño y un proveedor autorizado para documentos.
4. Compara los PDF y pulsa **Aprobar y fusionar**. La aprobación caduca al cambiar la versión oficial o la propuesta. Una compilación fallida conserva el documento oficial.
5. El dueño puede preparar la reversión de la última integración aprobada. Se revisa y compila de nuevo antes de aplicarla.

Los animales identifican a quienes tienen abierto el editor. Al pasar el cursor se muestra su nombre, archivo y línea. El cliente actualiza la presencia cada diez segundos. Las sesiones inactivas sin señal desaparecen en 35 segundos más el intervalo de actualización. El estado es efímero y presupone una sola instancia web.

## Operación

El motor conserva las ramas Git, vistas previas y decisiones bajo el directorio oculto `.reviews` del volumen de proyectos, agrupadas por UUID. Hay que incluir este directorio en las copias del volumen y conservar las rutas de montaje. Las ramas y los archivos de trabajo consumen espacio adicional. El Git que utilice el autor en su propia carpeta es independiente. Los cambios se aplican con SafeStore.

Un borrador conserva la versión de partida hasta que se integra. Los cambios del dueño se comparan al revisar. Las versiones previas se conservan. Una propuesta no equivale a coedición simultánea carácter por carácter.
