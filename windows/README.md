# LaTeX Local para Windows

Versión de prueba para Windows 11 x64 actualizado, con virtualización habilitada, disco NTFS local e Internet. El instalador se ejecuta desde la cuenta de Windows que usará el editor. Puede pedir elevación para habilitar WSL2. No requiere que el usuario instale Docker Desktop, Kiri, Git ni Python.

## Instalar la Beta 6

El editor busca citas (`\cite{`), etiquetas (`\ref{` y `\eqref{`) e imágenes (`\includegraphics{`) dentro del proyecto. Si el menú se cierra, pulsa **Ctrl + Espacio** para volver a abrirlo.

[Descarga directa para Windows 11 x64](https://github.com/cenarius1985/latex-local/releases/download/windows-v2.0.0-beta.6/LaTeX-Local-Setup.exe) · [Comprobar SHA-256](https://github.com/cenarius1985/latex-local/releases/download/windows-v2.0.0-beta.6/SHA256SUMS.txt)

1. Abre `LaTeX-Local-Setup.exe`. Elige **Español** o **English** por separado para el asistente y para la aplicación. Windows controla el idioma de sus propios permisos. El ejecutable no cuenta aún con firma Authenticode.
2. Selecciona una carpeta vacía fuera de OneDrive o la carpeta original si vas a actualizar. Reserva espacio para TeX Live, los contenedores y tus documentos.
3. Marca la aceptación y pulsa **Instalar**. Si Windows pide reiniciar, inicia sesión con la misma cuenta para que continúe la instalación. Si se corta la descarga, vuelve a ejecutar el instalador con la misma carpeta.
4. El navegador abre [Proyectos](http://localhost:18765/proyectos). La cuenta inicial es `admin@latex.cl` con la clave pública `latexlocal`. Cámbiala en el primer ingreso, antes de compartir el servicio. Una reinstalación conserva las cuentas existentes.

El acceso directo **LaTeX Local** arranca la distribución privada y espera a que la web responda. Cerrar el navegador mantiene los servicios disponibles. Para detenerlos, cierra los trabajos activos y ejecuta `wsl.exe --terminate LaTeX-Local`. El acceso directo los vuelve a iniciar. El puerto local 18765 debe estar disponible. El instalador deja desactivados el acceso LAN, Gitea y Ollama.

## Datos y desinstalación

| Carpeta elegida | Contenido |
| --- | --- |
| `projects` | Documentos, historial y proyectos archivados en `.archived`. Puedes restaurarlos desde la aplicación. |
| `data` | Plantillas y datos auxiliares, incluidos los respaldos de la aplicación. |
| `SistemaWSL/ext4.vhdx` | Ubuntu, Kiri, PostgreSQL, cuentas, configuración y volúmenes. |

## Cambiar la carpeta de proyectos

1. Guarda y cierra los documentos en todos los equipos. Haz una copia de seguridad independiente.
2. En el equipo Windows de la instalación, entra con la cuenta dueña y abre **Ajustes → Carpeta de proyectos → Cambiar carpeta de proyectos**. Permite que el navegador abra LaTeX Local.
3. Elige una carpeta NTFS local vacía fuera de la instalación y de las carpetas de origen. Reserva espacio para una copia completa de `projects` y `data`. Confirma las rutas.
4. Espera a que el asistente detenga los servicios, copie y verifique los archivos con SHA-256 y compruebe los montajes del editor, el motor y el worker. Abre un proyecto y verifica su historial.

Los originales quedan como respaldo y dejan de sincronizarse. Si falla el cambio, el asistente intenta restaurar la ruta anterior. Si falta el disco activo, vuelve a conectarlo antes de abrir la aplicación. Conserva la carpeta original de instalación y su disco conectado porque `SistemaWSL` y PostgreSQL permanecen allí. Las carpetas externas vinculadas mantienen sus rutas.

## Actualizar conservando cuentas y documentos

En las betas 2, 3, 4 y 5, abre el acceso directo y selecciona **Actualizar** para instalar la Beta 6. Si tienes la Beta 1, ejecuta la Beta 6 directamente sobre la carpeta original. **No desinstales para actualizar.** Desde la Beta 2 se consulta el catálogo de versiones de GitHub al abrir el acceso directo. La consulta solo envía la versión del lanzador y los datos habituales de una petición HTTPS. Sin conexión puedes seguir trabajando con la versión instalada.

Al aparecer una versión más reciente, guarda los documentos abiertos y elige **Actualizar** o **Más tarde**. El lanzador comprueba el SHA-256 publicado por GitHub, reinicia los servicios privados, verifica la web y sustituye el lanzador. Una descarga que no se puede verificar no se ejecuta. Se limpian las descargas temporales y las cachés de construcción del motor privado. Una descarga manual guardada por el usuario queda bajo su control.

## Desinstalar conservando documentos

En **Configuración → Aplicaciones → Aplicaciones instaladas → LaTeX Local → Desinstalar**, confirma la eliminación solo si ya no necesitas la base local. Se quitan el lanzador, el acceso directo, las preferencias de instalación y la distribución **LaTeX-Local** con Kiri, las imágenes, los volúmenes y PostgreSQL. Esto elimina las cuentas, permisos y demás información almacenada únicamente en la base. Las carpetas **projects** y **data** permanecen en la ubicación elegida, incluidos documentos, archivos archivados, PDF, plantillas y respaldos.

Puedes reutilizar la carpeta si contiene solo esas dos subcarpetas. Una instalación después de desinstalar crea una base nueva. Los documentos vinculados siguen en sus ubicaciones originales. WSL compartido, otras distribuciones, bases externas y los datos del navegador permanecen intactos. Si no se puede verificar la identidad del disco privado, el asistente se detiene.

Mantén respaldos independientes. El cambio de idioma en Ajustes se aplica al navegador y prevalece sobre el idioma inicial. Las invitaciones se redactan en el idioma seleccionado por quien las crea.

## Compilación y pruebas

En la rama bilingüe, desde la raíz del repositorio con Git y .NET Framework 4.8, ejecuta:

```powershell
powershell.exe -NoProfile -File windows/build.ps1
python windows/test_package.py
```

El primer comando empaqueta una lista de archivos de la aplicación desde `HEAD` y los archivos del instalador del directorio de trabajo. Genera `dist/windows/LaTeX-Local-Setup.exe` y ejecuta `/self-test`. Python solo es necesario en Windows para la segunda prueba. Las pruebas automáticas no habilitan WSL ni instalan programas.

El instalador verifica los SHA-256 fijados en `Runtime.cs` para [Ubuntu 24.04.5](https://releases.ubuntu.com/24.04.5/SHA256SUMS) y [Kiri Linux](https://download.runkiri.com/SHA256SUMS-linux). Dentro de la distribución, `/opt/latex-local` contiene la aplicación. El coordinador ejecuta la opción 1 con el cliente Compose de Kiri. Si falla la construcción, puedes revisar los mensajes en una terminal privada con `wsl.exe -d LaTeX-Local -u root --cd /opt/latex-local --exec env DOCKER_HOST=unix:///run/kiri/docker.sock python3 coordinador.py 1 --si`. No compartas la salida sin retirar las credenciales.

Antes de publicar una versión estable, prueba en una máquina Windows limpia la habilitación de WSL2, el reinicio, la compilación de un documento temporal, su archivo y restauración, y la reinstalación conservando cuenta y documento.
