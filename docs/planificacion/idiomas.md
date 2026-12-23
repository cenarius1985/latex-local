# Español e inglés en LaTeX Local

La rama de prueba parte del instalador de Windows. El alcance es la interfaz web de Next.js y el asistente de Windows. Los documentos, nombres, mensajes de los colaboradores, comandos, rutas, modelos y contratos de la API conservan sus valores originales.

## Decisiones

1. El asistente ofrece dos elecciones independientes. El idioma del asistente parte de Windows y se recuerda por usuario. El de la instalación establece la interfaz inicial para navegadores sin preferencia. En Compose manual se configura con LATEX_LANGUAGE (es o en).
2. El servidor valida la cookie latex_local_idioma antes del primer renderizado. La preferencia del navegador prevalece sobre la instalación. Se usa español ante una configuración desconocida. La preferencia es del navegador, no de la cuenta.
3. React Context distribuye el cambio, incluidas fechas y etiquetas accesibles. La cookie conserva la elección al navegar y el evento storage sincroniza pestañas del mismo origen. No se cambia la URL, no se remonta el árbol y no se toca el contenido de CodeMirror ni EasyMDE.
4. El catálogo local usa como clave el mensaje original. Si falta una traducción se muestra el original. Los valores variables se interpolan como texto. No se traducen nodos del DOM, datos de proyectos ni contenido del usuario. No hay servicios de traducción en ejecución.
5. Los códigos internos siguen en su idioma original. Al ampliar cobertura, mapear errores por código en el punto de presentación. La API traduce los mensajes propios y conserva los datos de usuario. Las invitaciones usan el idioma del remitente. Los mensajes libres de servicios externos, bitácoras de TeX, CLI y editor clásico independiente conservan su propio idioma.

## Pruebas antes de integrar en main

- Verificar ambos idiomas iniciales, preferencias inválidas, persistencia y sincronización entre pestañas con un borrador sin guardar. Repetir con cuenta limitada.
- Revisar acceso, proyectos, editor, Markdown, calendario, ajustes y diálogos. Comprobar textos largos, atajos y etiquetas de accesibilidad. Revisar la traducción inglesa con hablantes del idioma.
- Probar las cuatro combinaciones de idioma del instalador y de la web. Verificar reinicio, instalación limpia, reapertura, desinstalación y conservación de datos en una máquina de prueba.
- Ejecutar pruebas de catálogo, contratos, tipos, compilación web y empaquetado. Mantener la beta pública anterior hasta aprobar estas comprobaciones.

## Incorporar otro idioma

Ampliar la lista permitida y las opciones de los selectores, añadir el catálogo y su configuración regional, y ampliar las pruebas de cobertura. En Windows, actualizar las opciones, los mensajes y la validación de bootstrap.sh. Mantener la preferencia del navegador al actualizar la instalación.
