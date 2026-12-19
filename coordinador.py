#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Coordinador de LaTeX Local: instala, opera y restablece la instalación.

Funciona igual en Windows, Linux y macOS (solo biblioteca estándar).
Uso:
    python coordinador.py              # menú interactivo
    python coordinador.py 1            # instalación completa (todo)
    python coordinador.py 2            # reiniciar servicios
    python coordinador.py 3            # restablecer credenciales del dueño
    python coordinador.py 4            # eliminar volúmenes (borra datos)
    python coordinador.py 5            # estado y diagnóstico
    python coordinador.py 1 --si       # sin preguntas (salvo la de BORRAR)
"""

from __future__ import annotations

import base64
import getpass
import os
import platform
import secrets
import shutil
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

RAIZ = Path(__file__).resolve().parent
RUTA_ENV = RAIZ / ".env"
EJEMPLO_ENV = RAIZ / ".env.example"

# Claves que una instalación nueva necesita con valor; se generan si faltan.
SECRETOS_REQUERIDOS = ["POSTGRES_PASSWORD", "APP_ENCRYPTION_KEY", "LATEX_ENGINE_TOKEN"]

ARRANQUE_DOCKER_WINDOWS = [
    Path(os.environ.get("PROGRAMFILES", r"C:\Program Files")) / "Docker" / "Docker" / "Docker Desktop.exe",
    Path(os.environ.get("LOCALAPPDATA", "")) / "Docker" / "Docker" / "Docker Desktop.exe",
    Path(os.environ.get("PROGRAMFILES(X86)", r"C:\Program Files (x86)")) / "Docker" / "Docker" / "Docker Desktop.exe",
]


# ---------------------------------------------------------------- consola ---

def _activar_ansi() -> None:
    """En Windows 10+ una llamada vacía a os.system habilita los códigos ANSI."""
    if os.name == "nt":
        os.system("")
        try:
            sys.stdout.reconfigure(encoding="utf-8", errors="replace")
            sys.stderr.reconfigure(encoding="utf-8", errors="replace")
        except AttributeError:
            pass


_activar_ansi()


def c(texto: str, codigo: str) -> str:
    if os.name == "nt" and os.environ.get("TERM") == "dumb":
        return texto
    return f"\033[{codigo}m{texto}\033[0m"


def titulo(texto: str) -> None:
    print()
    print(c(f"── {texto} " + "─" * max(0, 62 - len(texto)), "1;36"))


def paso(texto: str) -> None:
    print(f"  {c('»', '36')} {texto}")


def ok(texto: str) -> None:
    print(f"  {c('[OK]', '32')} {texto}")


def aviso(texto: str) -> None:
    print(f"  {c('[!]', '33')} {texto}")


def fallo(texto: str) -> None:
    print(f"  {c('[X]', '31')} {texto}")


def preguntar(texto: str, predeterminado: str = "") -> str:
    sufijo = f" [{predeterminado}]" if predeterminado else ""
    try:
        return input(f"  {texto}{sufijo}: ").strip() or predeterminado
    except EOFError:
        return predeterminado


def confirmar(texto: str, predeterminado: bool = False) -> bool:
    opciones = "S/n" if predeterminado else "s/N"
    respuesta = preguntar(f"{texto} ({opciones})", "s" if predeterminado else "").lower()
    if not respuesta:
        return predeterminado
    return respuesta in ("s", "si", "sí", "y", "yes")


# ------------------------------------------------------------- subprocesos ---

def ejecutar(
    comando: list[str],
    capturar: bool = True,
    timeout: int | None = None,
    stdin_texto: str | None = None,
    cwd: Path | None = None,
) -> subprocess.CompletedProcess:
    """Ejecuta y NUNCA deja que un pipe oculte el código de salida real."""
    return subprocess.run(
        comando,
        cwd=str(cwd or RAIZ),
        input=stdin_texto,
        text=True,
        capture_output=capturar,
        timeout=timeout,
    )


def compose(args: list[str], **kwargs) -> subprocess.CompletedProcess:
    return ejecutar(["docker", "compose", *args], **kwargs)


# ------------------------------------------------------------------ docker ---

def docker_instalado() -> bool:
    return shutil.which("docker") is not None


def docker_corriendo() -> bool:
    return ejecutar(["docker", "info"], timeout=20).returncode == 0


def compose_disponible() -> bool:
    return compose(["version"], timeout=20).returncode == 0


def instrucciones_docker() -> None:
    sistema = platform.system()
    titulo("Docker no está instalado")
    fallo("Docker es necesario: LaTeX Local compila LaTeX y la base de datos")
    fallo("dentro de contenedores; sin Docker el proyecto no puede funcionar.")
    print()
    paso(f"Instalación en {sistema}:")
    if sistema == "Windows":
        print("      Docker Desktop:  https://docs.docker.com/desktop/setup/install-windows-install/")
        print("      (requiere WSL 2: `wsl --install` y reiniciar el equipo)")
    elif sistema == "Darwin":
        print("      Docker Desktop:  https://docs.docker.com/desktop/setup/install-mac-install/")
    else:
        print("      Debian/Ubuntu:   sudo apt-get update && sudo apt-get install docker-ce docker-ce-cli containerd.io")
        print("      Fedora:          sudo dnf install docker-ce docker-ce-cli containerd.io")
        print("      Documentación:   https://docs.docker.com/engine/install/")
        print("      Tu usuario debe estar en el grupo docker: sudo usermod -aG docker $USER (y cerrar sesión)")
    print()
    aviso("Cuando Docker esté instalado, vuelve a ejecutar: python coordinador.py 1")


def arrancar_docker_y_esperar(segundos: int = 150) -> bool:
    """Intenta arrancar el demonio de Docker y espera hasta que responda."""
    sistema = platform.system()
    if sistema == "Windows":
        for ruta in ARRANQUE_DOCKER_WINDOWS:
            if ruta.is_file():
                paso(f"Abriendo Docker Desktop ({ruta.name})…")
                subprocess.Popen([str(ruta)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                break
        else:
            aviso("No encontré Docker Desktop.exe; ábrelo a mano desde el menú Inicio.")
    elif sistema == "Darwin":
        if shutil.which("open"):
            subprocess.Popen(["open", "-a", "Docker"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    else:
        paso("Intentando `systemctl start docker`…")
        ejecutar(["systemctl", "start", "docker"], timeout=60)

    paso(f"Esperando a que el demonio de Docker responda (hasta {segundos}s)…")
    limite = time.monotonic() + segundos
    while time.monotonic() < limite:
        if docker_corriendo():
            ok("Docker está corriendo.")
            return True
        print(".", end="", flush=True)
        time.sleep(3)
    print()
    return False


def requerir_docker() -> bool:
    """Compuerta de la instalación: instalado → seguimos; no → instruimos y paramos."""
    if not docker_instalado():
        instrucciones_docker()
        return False
    ok(f"Docker instalado: {ejecutar(['docker', '--version'], timeout=20).stdout.strip()}")
    if not compose_disponible():
        fallo("Necesito Docker Compose v2 (el comando `docker compose`).")
        aviso("Actualiza Docker Desktop o instala el plugin: https://docs.docker.com/compose/install/")
        return False
    ok("Docker Compose v2 disponible.")
    if not docker_corriendo():
        aviso("Docker está instalado pero el demonio no responde.")
        if not arrancar_docker_y_esperar():
            fallo("El demonio de Docker no arrancó. Ábrelo a mano y reintenta la opción 1.")
            return False
    return True


# -------------------------------------------------------------------- .env ---

def leer_env() -> dict[str, str]:
    valores: dict[str, str] = {}
    if not RUTA_ENV.is_file():
        return valores
    for linea in RUTA_ENV.read_text(encoding="utf-8", errors="replace").splitlines():
        linea = linea.strip()
        if not linea or linea.startswith("#") or "=" not in linea:
            continue
        clave, _, valor = linea.partition("=")
        valores[clave.strip()] = valor.strip()
    return valores


def generar_secreto(clave: str) -> str:
    if clave == "APP_ENCRYPTION_KEY":
        return base64.b64encode(secrets.token_bytes(32)).decode()
    if clave == "LATEX_ENGINE_TOKEN":
        return secrets.token_hex(32)
    return secrets.token_urlsafe(18)  # contraseñas de base de datos


def plantilla_env() -> str:
    if EJEMPLO_ENV.is_file():
        return EJEMPLO_ENV.read_text(encoding="utf-8", errors="replace")
    return "\n".join(
        [
            "# LaTeX Local — variables de la instalación (generado por coordinador.py)",
            "LATEX_PORT=8765",
            "LATEX_BIND=127.0.0.1",
            "LATEX_URL=http://localhost:8765",
            "POSTGRES_USER=latex",
            f"POSTGRES_PASSWORD={generar_secreto('POSTGRES_PASSWORD')}",
            "POSTGRES_DB=latex_local",
            f"APP_ENCRYPTION_KEY={generar_secreto('APP_ENCRYPTION_KEY')}",
            f"LATEX_ENGINE_TOKEN={generar_secreto('LATEX_ENGINE_TOKEN')}",
            "LATEX_PROJECTS_DIR=./projects",
            "LATEX_DATA_DIR=./data",
            "LATEX_UID=1000",
            "LATEX_GID=1000",
            "TZ=America/Santiago",
            "VERSION=2.0.0",
            "",
        ]
    )


def preparar_env(asume_si: bool) -> None:
    """Crea .env si falta; si existe, completa SOLO los secretos vacíos."""
    if not RUTA_ENV.is_file():
        contenido = plantilla_env()
        for clave in SECRETOS_REQUERIDOS:
            contenido = _sustituir_valor(contenido, clave, generar_secreto(clave))
        RUTA_ENV.write_text(contenido, encoding="utf-8", newline="\n")
        ok(".env creado con secretos nuevos (contraseña de la base, clave de")
        ok("cifrado y token del motor). Guárdalo: es la única copia.")
        return

    contenido = RUTA_ENV.read_text(encoding="utf-8", errors="replace")
    vacias = [k for k in SECRETOS_REQUERIDOS if not leer_env().get(k)]
    if not vacias:
        ok(".env existente conservado (secretos ya presentes).")
        return
    pregunta = f"Faltan secretos en .env ({', '.join(vacias)}). ¿Los genero ahora"
    if not asume_si and not confirmar(pregunta, True):
        aviso("Sin esos secretos la instalación no funcionará; los dejé sin tocar.")
        return
    for clave in vacias:
        contenido = _sustituir_valor(contenido, clave, generar_secreto(clave))
    RUTA_ENV.write_text(contenido, encoding="utf-8", newline="\n")
    ok(f"Secretos generados en tu .env existente: {', '.join(vacias)}.")


def _sustituir_valor(contenido: str, clave: str, valor: str) -> str:
    """Cambia solo la línea de esa clave; conserva comentarios y el resto."""
    lineas = contenido.splitlines()
    for i, linea in enumerate(lineas):
        limpio = linea.strip()
        if limpio.startswith(f"{clave}=") and not limpio.startswith("#"):
            lineas[i] = f"{clave}={valor}"
            return "\n".join(lineas) + "\n"
    return contenido + ("" if contenido.endswith("\n") else "\n") + f"{clave}={valor}\n"


def valor_env(clave: str, predeterminado: str) -> str:
    return leer_env().get(clave) or predeterminado


# ------------------------------------------------------------------ salud ---

def url_web() -> str:
    bind = valor_env("LATEX_BIND", "127.0.0.1")
    puerto = valor_env("LATEX_PORT", "8765")
    anfitrion = "127.0.0.1" if bind in ("0.0.0.0", "::") else bind
    return f"http://{anfitrion}:{puerto}"


def web_responde(segundos_por_intento: int = 4) -> bool:
    try:
        with urllib.request.urlopen(f"{url_web()}/api/sesion", timeout=segundos_por_intento) as respuesta:
            return respuesta.status == 200
    except Exception:
        return False


def esperar_web(limite_segundos: int = 240, detallado: bool = True) -> bool:
    if detallado:
        paso(f"Esperando la interfaz web en {url_web()} …")
    limite = time.monotonic() + limite_segundos
    while time.monotonic() < limite:
        if web_responde():
            if detallado:
                print()
                ok(f"Interfaz web respondiendo en {url_web()}.")
            return True
        if detallado:
            print(".", end="", flush=True)
        time.sleep(3)
    if detallado:
        print()
    return False


def db_lista() -> bool:
    usuario = valor_env("POSTGRES_USER", "latex")
    base = valor_env("POSTGRES_DB", "latex_local")
    return compose(["exec", "-T", "db", "pg_isready", "-U", usuario, "-d", base], timeout=30).returncode == 0


def motor_latex_ok() -> bool:
    prueba = (
        "import urllib.request;"
        "print(urllib.request.urlopen('http://127.0.0.1:8765/api/health', timeout=5).status)"
    )
    resultado = compose(["exec", "-T", "latex-engine", "python", "-c", prueba], timeout=60)
    return resultado.returncode == 0 and resultado.stdout.strip().endswith("200")


def esperar(condicion, descripcion: str, limite_segundos: int = 120) -> bool:
    paso(f"Esperando {descripcion} …")
    limite = time.monotonic() + limite_segundos
    while time.monotonic() < limite:
        if condicion():
            ok(f"{descripcion[0].upper()}{descripcion[1:]}.")
            return True
        print(".", end="", flush=True)
        time.sleep(3)
    print()
    return False


# ------------------------------------------------------------- operación 1 ---

def instalacion_completa(asume_si: bool) -> bool:
    print()
    print(c("═" * 66, "1;36"))
    print(c("  LaTeX Local — instalación completa", "1;36"))
    print(c("═" * 66, "1;36"))

    titulo("Paso 1 de 7 — Verificación del entorno")
    if not requerir_docker():
        return False
    print(f"      Sistema: {platform.system()} {platform.release()} · Python {platform.python_version()}")

    titulo("Paso 2 de 7 — Variables de entorno")
    preparar_env(asume_si)

    titulo("Paso 3 de 7 — Construcción de imágenes (la primera vez tarda: TeX Live pesa)")
    construye = compose(["build"], capturar=False, timeout=3600)
    if construye.returncode != 0:
        fallo("La construcción falló. Revisa el mensaje de arriba y reintenta la opción 1.")
        return False
    ok("Imágenes construidas: web, latex-engine, worker.")

    titulo("Paso 4 de 7 — Arranque de contenedores")
    levanta = compose(["up", "-d"], capturar=False, timeout=600)
    if levanta.returncode != 0:
        fallo("`docker compose up -d` falló. Revisa el mensaje de arriba.")
        return False
    ok("Contenedores lanzados.")

    titulo("Paso 5 de 7 — Salud de los servicios")
    if not esperar(db_lista, "base de datos lista", 120):
        fallo("La base de datos no quedó lista. Mira: docker compose logs db")
        return False
    if not esperar(motor_latex_ok, "motor LaTeX respondiendo", 180):
        fallo("El motor LaTeX no respondió. Mira: docker compose logs latex-engine")
        return False
    if not esperar_web(240):
        fallo("La interfaz web no respondió. Mira: docker compose logs web")
        return False

    titulo("Paso 6 de 7 — Verificación interna")
    usuario = valor_env("POSTGRES_USER", "latex")
    base = valor_env("POSTGRES_DB", "latex_local")
    migraciones = compose(
        ["exec", "-T", "db", "psql", "-U", usuario, "-d", base, "-tAc", "SELECT count(*) FROM _migraciones"],
        timeout=30,
    )
    if migraciones.returncode == 0 and migraciones.stdout.strip().isdigit():
        ok(f"Migraciones aplicadas: {migraciones.stdout.strip()} (el contenedor web las ejecuta al arrancar).")
    else:
        aviso("No pude contar las migraciones (no bloquea; se aplican al iniciar la web).")
    version_latex = compose(["exec", "-T", "latex-engine", "latexmk", "-v"], timeout=60)
    if version_latex.returncode == 0:
        primera = version_latex.stdout.strip().splitlines()[0] if version_latex.stdout else "latexmk"
        ok(f"Compilador LaTeX listo: {primera}")
    else:
        aviso("latexmk no respondió dentro del motor (verifica: docker compose logs latex-engine).")

    titulo("Paso 7 de 7 — Listo")
    ok(f"Aplicación:  {url_web()}")
    print("      Registro:   abre la URL y crea tu cuenta de dueño (o restaura el")
    print("                  dueño con la opción 3 del coordinador).")
    print(f"      Proyectos:  {valor_env('LATEX_PROJECTS_DIR', './projects')} (tu carpeta real del host)")
    print(f"      Respaldo:   {valor_env('LATEX_DATA_DIR', './data')} (historial y copias)")
    print("      Perfiles opcionales:  docker compose --profile team up -d     (Gitea)")
    print("                            docker compose --profile local-ai up -d (Ollama)")
    print()
    ok("Instalación completa terminada.")
    return True


# ------------------------------------------------------------- operación 2 ---

def reiniciar_servicios() -> bool:
    titulo("Reinicio de servicios")
    if not docker_corriendo():
        fallo("Docker no está corriendo; abre Docker y reintenta.")
        return False
    reinicia = compose(["restart"], capturar=False, timeout=600)
    if reinicia.returncode != 0:
        fallo("`docker compose restart` falló.")
        return False
    ok("Contenedores reiniciados (las migraciones se reevalúan al arrancar la web).")
    if esperar_web(180):
        ok(f"Aplicación disponible en {url_web()}")
        return True
    aviso("La web no respondió aún; revisa: docker compose logs web")
    return False


# ------------------------------------------------------------- operación 3 ---

NODO_HASH = (
    "const argon2 = require('@node-rs/argon2');"
    "let datos = '';"
    "process.stdin.setEncoding('utf8');"
    "process.stdin.on('data', trozo => datos += trozo);"
    "process.stdin.on('end', async () => {"
    "  try {"
    "    const h = await argon2.hash(datos.replace(/\\r?\\n$/, ''), { timeCost: 3, parallelism: 1 });"
    "    console.log(h);"
    "  } catch (e) { console.error('hash-fallo: ' + e.message); process.exit(1); }"
    "});"
)


def _hash_clave_en_contenedor(clave: str) -> str | None:
    """Hashea con el mismo módulo y parámetros de la app, dentro del contenedor
    web (la clave viaja por stdin: nunca queda en la lista de procesos)."""
    resultado = compose(["exec", "-T", "web", "node", "-e", NODO_HASH],
                        stdin_texto=clave, timeout=120)
    if resultado.returncode != 0:
        return None
    hash_ = resultado.stdout.strip()
    return hash_ if hash_.startswith("$argon2") else None


def _sql_escape(texto: str) -> str:
    return texto.replace("'", "''")


def restablecer_credenciales(asume_si: bool) -> bool:
    titulo("Restablecer credenciales del dueño (super admin)")
    if not docker_corriendo():
        fallo("Docker no está corriendo; primero abre Docker y ejecuta la opción 1.")
        return False
    web_arriba = compose(["ps", "-q", "web"], timeout=30).stdout.strip()
    db_arriba = compose(["ps", "-q", "db"], timeout=30).stdout.strip()
    if not web_arriba or not db_arriba:
        fallo("Los contenedores web y db no están en marcha; ejecuta primero la opción 1.")
        return False

    entorno = leer_env()
    correo = entorno.get("SUPER_ADMIN_LATEX_USER", "")
    clave = entorno.get("SUPER_ADMIN_LATEX_PASS", "")
    origen = "tu .env (sección super admin)"
    if correo and not asume_si:
        aviso(f"Encontré en {origen}: {correo}")
        if not confirmar("¿Restablezco la clave de esa cuenta al valor guardado en .env", True):
            correo = ""
    if not correo:
        origen = "teclado"
        correo = preguntar("Correo de la cuenta dueño")
        if "@" not in correo or "." not in correo:
            fallo("Ese correo no parece válido.")
            return False
        clave = ""
    if not clave:
        clave = getpass.getpass("  Nueva clave (mínimo 10 caracteres): ")
        clave2 = getpass.getpass("  Repítela: ")
        if clave != clave2:
            fallo("Las claves no coinciden.")
            return False
    if len(clave) < 10:
        fallo("La clave debe tener al menos 10 caracteres (regla de la aplicación).")
        return False
    if not asume_si and origen == "teclado" and confirmar("¿Guardar el par correo/clave en .env para futuras ejecuciones?"):
        _guardar_super_admin_env(correo, clave)

    paso(f"Generando hash Argon2id dentro del contenedor web para {correo} …")
    hash_clave = _hash_clave_en_contenedor(clave)
    if not hash_clave:
        fallo("No pude generar el hash (¿está la imagen web construida? Ejecuta la opción 1).")
        return False

    # El correo puede existir (se actualiza) o no (se crea como dueño): un
    # INSERT condicional + UPDATE cubre ambos casos en SQL puro.
    correo_sql = _sql_escape(correo.lower())
    sql = (
        "BEGIN;\n"
        f"INSERT INTO usuarios (correo, nombre, clave_hash, rol_instalacion)\n"
        f"SELECT '{correo_sql}', '{_sql_escape(correo.split('@')[0])}', '{_sql_escape(hash_clave)}', 'dueno'\n"
        f"WHERE NOT EXISTS (SELECT 1 FROM usuarios WHERE correo = '{correo_sql}');\n"
        f"UPDATE usuarios SET clave_hash = '{_sql_escape(hash_clave)}', desactivado_en = NULL, actualizado_en = now()\n"
        f"WHERE correo = '{correo_sql}';\n"
        f"DELETE FROM sesiones WHERE usuario_id IN (SELECT id FROM usuarios WHERE correo = '{correo_sql}');\n"
        "COMMIT;\n"
    )
    usuario = valor_env("POSTGRES_USER", "latex")
    base = valor_env("POSTGRES_DB", "latex_local")
    aplicado = compose(
        ["exec", "-T", "db", "psql", "-U", usuario, "-d", base, "-v", "ON_ERROR_STOP=1"],
        stdin_texto=sql,
        timeout=60,
    )
    if aplicado.returncode != 0:
        fallo("El cambio en la base de datos falló: " + (aplicado.stderr or "").strip()[:200])
        return False
    ok(f"Credenciales restablecidas para {correo} (rol dueño). Sesiones cerradas: vuelve a entrar.")
    if web_responde():
        ok(f"Entra en {url_web()} con ese correo y su nueva clave.")
    return True


def _guardar_super_admin_env(correo: str, clave: str) -> None:
    contenido = RUTA_ENV.read_text(encoding="utf-8", errors="replace") if RUTA_ENV.is_file() else ""
    contenido = _sustituir_valor(contenido, "SUPER_ADMIN_LATEX_USER", correo)
    contenido = _sustituir_valor(contenido, "SUPER_ADMIN_LATEX_PASS", clave)
    RUTA_ENV.write_text(contenido, encoding="utf-8", newline="\n")
    ok("Guardado en .env bajo las claves SUPER_ADMIN_LATEX_USER / SUPER_ADMIN_LATEX_PASS.")


# ------------------------------------------------------------- operación 4 ---

def eliminar_volumenes() -> bool:
    titulo("Eliminar volúmenes de Docker")
    print(c("""
  ┌──────────────────────────────────────────────────────────────────┐
  │  ADVERTENCIA: ESTO BORRA DATOS REALES.                          │
  │                                                                  │
  │  Se eliminan los volúmenes nombrados de Docker:                 │
  │   · db-data        → usuarios, sesiones, tablero, ajustes, IA   │
  │   · gitea-data     → repositorios Git del perfil team           │
  │   · ollama-models  → modelos descargados del perfil local-ai    │
  │                                                                  │
  │  NO se tocan tus carpetas del host (./projects y ./data):       │
  │  tus .tex, PDF e historiales siguen ahí. Pero lo que está       │
  │  solo dentro de la base de datos se pierde para siempre.        │
  └──────────────────────────────────────────────────────────────────┘
""", "1;31"))
    respuesta = preguntar("Escribe BORRAR en mayúsculas para confirmar")
    if respuesta != "BORRAR":
        aviso("Cancelado: no se borró nada.")
        return False
    paso("Bajando contenedores y eliminando volúmenes…")
    resultado = compose(["down", "-v", "--remove-orphans"], capturar=False, timeout=600)
    if resultado.returncode != 0:
        fallo("`docker compose down -v` falló; revisa el mensaje de arriba.")
        return False
    ok("Volúmenes eliminados. La próxima opción 1 crea la base desde cero")
    ok("(tendrás que registrar tu cuenta de nuevo o usar la opción 3).")
    return True


# ------------------------------------------------------------- operación 5 ---

def estado() -> bool:
    titulo("Estado de LaTeX Local")
    if not docker_instalado():
        instrucciones_docker()
        return False
    if not docker_corriendo():
        aviso("Docker instalado pero el demonio no responde.")
        return False
    compose(["ps"], capturar=False, timeout=30)
    titulo("Sondas")
    print(f"      URL web:      {url_web()}  {'[OK] responde' if web_responde() else '[X] sin respuesta'}")
    print(f"      Base de datos: {'[OK] lista' if db_lista() else '[X] sin respuesta'}")
    print(f"      Motor LaTeX:   {'[OK] responde' if motor_latex_ok() else '[X] sin respuesta'}")
    usuario = valor_env("POSTGRES_USER", "latex")
    base = valor_env("POSTGRES_DB", "latex_local")
    migraciones = compose(["exec", "-T", "db", "psql", "-U", usuario, "-d", base, "-tAc",
                           "SELECT count(*) FROM _migraciones"], timeout=30)
    if migraciones.returncode == 0:
        print(f"      Migraciones:   {migraciones.stdout.strip()} aplicadas")
    duenos = compose(["exec", "-T", "db", "psql", "-U", usuario, "-d", base, "-tAc",
                      "SELECT count(*) FROM usuarios WHERE rol_instalacion='dueno' AND desactivado_en IS NULL"], timeout=30)
    if duenos.returncode == 0:
        print(f"      Cuentas dueño: {duenos.stdout.strip()} activas")
    return True


# ----------------------------------------------------------------- menú ---

MENU = """
┌──────────────────────────────────────────────────────────────┐
│  LaTeX Local — Coordinador                                   │
├──────────────────────────────────────────────────────────────┤
│  1) Instalación completa (hace TODO: verifica Docker,        │
│     genera secretos, construye, levanta y verifica)          │
│  2) Reiniciar servicios                                      │
│  3) Restablecer credenciales del dueño (super admin)         │
│  4) Eliminar volúmenes  ¡borra datos reales!                 │
│  5) Estado y diagnóstico                                     │
│  0) Salir                                                    │
└──────────────────────────────────────────────────────────────┘
"""


def main(argv: list[str]) -> int:
    if any(a in ("--ayuda", "-h", "help") for a in argv):
        print(__doc__)
        return 0
    asume_si = "--si" in argv
    argumentos = [a for a in argv if not a.startswith("--")]
    directo = bool(argumentos)
    eleccion = argumentos[0] if directo else None
    codigo = 0

    while True:
        if eleccion is None:
            print(MENU)
            eleccion = preguntar("Elige una opción")
        eleccion = eleccion.strip()
        try:
            if eleccion in ("0", "salir", "q"):
                return 0
            if eleccion in ("ayuda", "help"):
                print(__doc__)
                return 0
            if eleccion == "1":
                codigo = 0 if instalacion_completa(asume_si) else 1
            elif eleccion == "2":
                codigo = 0 if reiniciar_servicios() else 1
            elif eleccion == "3":
                codigo = 0 if restablecer_credenciales(asume_si) else 1
            elif eleccion in ("4", "borrar"):
                codigo = 0 if eliminar_volumenes() else 1
            elif eleccion in ("5", "estado"):
                codigo = 0 if estado() else 1
            else:
                fallo(f"Opción desconocida: {eleccion!r}. Usa 1-5 o 0.")
                codigo = 2
            if directo:
                return codigo
            if confirmar("¿Volver al menú", True):
                eleccion = None
                continue
            return codigo
        except KeyboardInterrupt:
            print()
            aviso("Interrumpido por el usuario; los contenedores siguen como estaban.")
            return 130


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except KeyboardInterrupt:
        print("\nInterrumpido.")
        sys.exit(130)
