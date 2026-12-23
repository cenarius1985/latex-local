# LaTeX Local para Windows

Versión de prueba para Windows 11 x64 actualizado, con virtualización habilitada, disco NTFS local e Internet. El instalador se ejecuta desde la cuenta de Windows que usará el editor. Puede pedir elevación para habilitar WSL2. No requiere que el usuario instale Docker Desktop, Kiri, Git ni Python.

## Prueba bilingüe en esta rama

Para probar el asistente de esta rama, ejecuta `powershell.exe -NoProfile -File windows/build.ps1 -I18n` desde la raíz del repositorio y abre `dist/windows/LaTeX-Local-Setup-i18n.exe`. La beta pública anterior sigue en español.

**Idioma del instalador** controla el asistente. **Idioma inicial de la aplicación** fija el valor predeterminado para nuevos navegadores. Las dos opciones se conservan tras reiniciar Windows. La preferencia de cada navegador tiene prioridad y se puede cambiar desde Ajustes sin reinstalar. Windows controla el idioma de sus propios permisos y diálogos del sistema.

## Instalación

1. En [GitHub Actions](https://github.com/cenarius1985/latex-local/actions/workflows/windows.yml) abre una ejecución correcta de la rama deseada, descarga el artefacto **LaTeX-Local-Windows** y extrae el ZIP. El ejecutable aún no tiene firma Authenticode. Verifica el SHA-256 del ejecutable con el que muestra la compilación.
2. Abre `LaTeX-Local-Setup.exe`. Elige una carpeta vacía fuera de OneDrive y de otras instalaciones, o conserva la propuesta. Prevé espacio para las imágenes de contenedores, TeX Live y tus documentos.
3. Marca la aceptación y pulsa **Instalar**. Si Windows pide reiniciar, inicia sesión con la misma cuenta para que continúe la instalación. Si se corta la descarga, vuelve a ejecutar el instalador con la misma carpeta.
4. El navegador abre [Proyectos](http://localhost:18765/proyectos). La cuenta inicial es `admin@latex.cl` con la clave pública `latexlocal`. Cámbiala en el primer ingreso, antes de compartir el servicio. Una reinstalación conserva las cuentas existentes.

El acceso directo **LaTeX Local** arranca la distribución privada y espera a que la web responda. Cerrar el navegador mantiene los servicios disponibles. Para detenerlos, cierra los trabajos activos y ejecuta `wsl.exe --terminate LaTeX-Local`. El acceso directo los vuelve a iniciar. El puerto local 18765 debe estar disponible. El instalador deja desactivados el acceso LAN, Gitea y Ollama.

## Datos y desinstalación

| Carpeta elegida | Contenido |
| --- | --- |
| `projects` | Documentos, historial y proyectos archivados en `.archived`. Puedes restaurarlos desde la aplicación. |
| `data` | Plantillas y datos auxiliares, incluidos los respaldos de la aplicación. |
| `SistemaWSL/ext4.vhdx` | Ubuntu, Kiri, PostgreSQL, cuentas, configuración y volúmenes. |

En **Configuración → Aplicaciones → Aplicaciones instaladas → LaTeX Local → Desinstalar** se detiene la distribución privada y se retiran el lanzador y el acceso directo. La distribución queda registrada para reutilizarla. La ruta recordada y el archivo `.latex-local-wsl` identifican la instalación. Vuelve a seleccionar la carpeta original al reinstalar. El programa está en `%LOCALAPPDATA%\Programs\LaTeXLocal`.

Conservar los archivos al desinstalar no protege frente a fallos de disco. Mantén respaldos independientes y protege el acceso a la carpeta. No elimines la distribución desde WSL, su disco virtual ni las carpetas de datos. Los documentos vinculados a ubicaciones externas siguen dependiendo de sus rutas originales.

## Compilación y pruebas

En Windows, desde la raíz del repositorio con Git y .NET Framework 4.8, ejecuta:

```powershell
powershell.exe -NoProfile -File windows/build.ps1
python windows/test_package.py
```

El primer comando empaqueta una lista de archivos de la aplicación desde `HEAD` y los archivos del instalador del directorio de trabajo. Genera `dist/windows/LaTeX-Local-Setup.exe` y ejecuta `/self-test`. Python solo es necesario en Windows para la segunda prueba. Las pruebas automáticas no habilitan WSL ni instalan programas.

El instalador verifica los SHA-256 fijados en `Runtime.cs` para [Ubuntu 24.04.5](https://releases.ubuntu.com/24.04.5/SHA256SUMS) y [Kiri Linux](https://download.runkiri.com/SHA256SUMS-linux). Dentro de la distribución, `/opt/latex-local` contiene la aplicación. El coordinador ejecuta la opción 1 con el cliente Compose de Kiri. Si falla la construcción, puedes revisar los mensajes en una terminal privada con `wsl.exe -d LaTeX-Local -u root --cd /opt/latex-local --exec env DOCKER_HOST=unix:///run/kiri/docker.sock python3 coordinador.py 1 --si`. No compartas la salida sin retirar las credenciales.

Antes de publicar una versión estable, prueba en una máquina Windows limpia la habilitación de WSL2, el reinicio, la compilación de un documento temporal, su archivo y restauración, y la reinstalación conservando cuenta y documento.
