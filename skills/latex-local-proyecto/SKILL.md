---
name: latex-local-proyecto
description: Gestionar y corregir un proyecto LaTeX local mediante una clave API personal y el MCP del editor.
---

# LaTeX Local

Usa el MCP `latex-local-proyecto` para trabajar en el proyecto asignado a la clave.

1. Llama a `project_info` para conocer el archivo principal configurado.
2. Llama a `list_files` y luego `read_file` antes de editar.
3. Pasa la `revision` recibida a `write_file`. Si responde 409, lee de nuevo y fusiona los cambios; nunca sobrescribas a ciegas.
4. Llama a `compile_project` después de corregir. Revisa el diagnóstico y repite hasta resolver el problema.
5. Solo si el usuario solicita reparar una importación duplicada, verifica la estructura y usa `flatten_import` con la revisión del principal. Vuelve a consultar la configuración y compila.
6. No edites `.latex-local/`, registros, respaldos, ni archivos fuera del proyecto. No cambies el archivo principal solo por tener otro archivo abierto.

La clave se crea en el menú lateral del proyecto → MCP, queda limitada a un proyecto y puede revocarse allí. El servidor conserva su hash y un prefijo. Usa un perfil por proyecto. Si está definida LATEX_MCP_KEY_NAME, el puente utiliza exclusivamente la variable o credencial de Windows con ese nombre. Comprueba el proyecto y el indicador borrador con project_info antes de editar. Los colaboradores requieren aprobación y envían sus cambios a revisión desde el editor.

Configuración de Codex CLI (ejemplo; sustituye rutas y URL, y carga la clave en una variable de entorno de tu terminal):

```toml
[mcp_servers.latex-local-proyecto]
command = "python"
args = ["/ruta/al/repositorio/tools/mcp_local.py"]
```

Instala la dependencia con `python -m pip install "mcp[cli]==2.4.0"`. Por defecto usa http://127.0.0.1:8765 en el servidor. Para otro equipo define `LATEX_LOCAL_URL` con HTTPS y un certificado de confianza. La clave se lee desde `LATEX_LOCAL_API_KEY` o desde la credencial genérica `latex-local-proyecto` de Windows. No escribas la clave en el repositorio, el archivo TOML o el chat.
