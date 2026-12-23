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
    python coordinador.py 6 http://servidor.local:8766  # compartir en la LAN
    python coordinador.py 6 local      # dejar de compartir
    python coordinador.py 5            # estado y diagnóstico
    python coordinador.py 1 --si       # sin preguntas (salvo la de BORRAR)
"""

from __future__ import annotations

import re
import socket
import ipaddress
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
# Letras y números, sin símbolos: el valor cabe igual en un .env, en la URL de la
# base de datos y en una cabecera, sin escaparlo. 16 caracteres al azar son unos
# 95 bits; la clave de cifrado exige exactamente 32 (la aplicación la toma como
# 32 bytes). Cualquier otra clave usa la longitud base.
LONGITUD_SECRETO_BASE = 16
LONGITUD_SECRETO = {"APP_ENCRYPTION_KEY": 32}
ALFABETO_SECRETO = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"

# Cuenta inicial de una instalación nueva (PRD 25). Es pública: va en el README.
# Por eso nace marcada y la aplicación exige cambiarla en el primer ingreso.
CLAVES_DUENO_INICIAL = ("SUPER_ADMIN_LATEX_USER", "SUPER_ADMIN_LATEX_PASS")
CORREO_DUENO_INICIAL = "admin@latex.cl"
CLAVE_DUENO_INICIAL = "latexlocal"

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

def _leer_valores(texto: str) -> dict[str, str]:
    """Clave=valor de un texto en formato .env; ignora comentarios y líneas sin =."""
    valores: dict[str, str] = {}
    for linea in texto.splitlines():
        linea = linea.strip()
        if not linea or linea.startswith("#") or "=" not in linea:
            continue
        clave, _, valor = linea.partition("=")
        valores[clave.strip()] = valor.strip()
    return valores


def leer_env() -> dict[str, str]:
    if not RUTA_ENV.is_file():
        return {}
    return _leer_valores(RUTA_ENV.read_text(encoding="utf-8", errors="replace"))


def generar_secreto(clave: str) -> str:
    """Secreto nuevo de letras y números (RF-E0-11): corto de copiar, sin símbolos
    y con la fuerza de 16 caracteres al azar (la clave de cifrado lleva 32)."""
    longitud = LONGITUD_SECRETO.get(clave, LONGITUD_SECRETO_BASE)
    return "".join(secrets.choice(ALFABETO_SECRETO) for _ in range(longitud))


# Sin .env.example a la vista, el mínimo que la pila necesita. Los secretos se
# rellenan en plantilla_env(); la cuenta inicial va ya escrita (igual que en
# .env.example) para que el usuario no la confunda: es pública y la aplicación
# obliga a cambiarla en el primer ingreso.
PLANTILLA_MINIMA = """\
# LaTeX Local — variables de la instalación (generado por coordinador.py)
LATEX_PORT=8765
LATEX_BIND=127.0.0.1
LATEX_URL=http://localhost:8765
POSTGRES_USER=latex
POSTGRES_PASSWORD=
POSTGRES_DB=latex_local
APP_ENCRYPTION_KEY=
LATEX_ENGINE_TOKEN=
LATEX_PROJECTS_DIR=./projects
LATEX_DATA_DIR=./data
LATEX_UID=1000
LATEX_GID=1000
TZ=America/Santiago
VERSION=2.0.0

# Cuenta inicial del dueño. La clave latexlocal es pública: al entrar, la
# aplicación pide cambiarla de inmediato (y desde Ajustes › Cuenta, siempre).
SUPER_ADMIN_LATEX_USER=admin@latex.cl
SUPER_ADMIN_LATEX_PASS=latexlocal
"""


def plantilla_env() -> str:
    """El .env completo de una instalación nueva: .env.example (o el mínimo de
    arriba) con los tres secretos al azar y la cuenta inicial del dueño."""
    if EJEMPLO_ENV.is_file():
        contenido = EJEMPLO_ENV.read_text(encoding="utf-8", errors="replace")
    else:
        contenido = PLANTILLA_MINIMA
    for clave in SECRETOS_REQUERIDOS:
        contenido = _sustituir_valor(contenido, clave, generar_secreto(clave))
    valores = _leer_valores(contenido)
    for clave, inicial in zip(CLAVES_DUENO_INICIAL, (CORREO_DUENO_INICIAL, CLAVE_DUENO_INICIAL)):
        # Una plantilla que ya trae la cuenta la conserva; si no, va la estándar.
        if not valores.get(clave):
            contenido = _sustituir_valor(contenido, clave, inicial)
    return contenido


def preparar_env(asume_si: bool) -> None:
    """Escribe el .env completo si falta; si existe, completa SOLO los secretos
    vacíos y no agrega nada más: un .env con historia nunca se reescribe."""
    if not RUTA_ENV.is_file():
        RUTA_ENV.write_text(plantilla_env(), encoding="utf-8", newline="\n")
        ok(".env creado con los secretos nuevos (contraseña de la base, clave de")
        ok("cifrado y token del motor, de letras y números) y la cuenta inicial")
        ok("del dueño. Guárdalo: es la única copia.")
        valores = leer_env()
        if valores.get("SUPER_ADMIN_LATEX_PASS") == CLAVE_DUENO_INICIAL:
            cuenta = valores.get("SUPER_ADMIN_LATEX_USER", CORREO_DUENO_INICIAL)
            ok(f"Cuenta inicial: {cuenta} / {CLAVE_DUENO_INICIAL} (se cambia al entrar).")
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


def _carpeta_host(ruta: str) -> Path:
    """Ruta del .env resuelta contra la raíz: Compose lee las relativas así."""
    camino = Path(ruta)
    return camino if camino.is_absolute() else RAIZ / camino


def preparar_carpetas() -> None:
    """Crea en el host las carpetas que Compose monta, si faltan (RF-E3-20).
    Sin ellas Docker las crearía como root en Linux y el motor, que corre como
    LATEX_UID, no podría escribir proyectos ni plantillas. Su contenido nunca
    se toca."""
    datos = _carpeta_host(valor_env("LATEX_DATA_DIR", "./data"))
    montadas = (
        _carpeta_host(valor_env("LATEX_PROJECTS_DIR", "./projects")),
        datos,
        datos / "plantillas",  # la única parte de los datos que ve el motor
    )
    creadas = [str(carpeta) for carpeta in montadas if not carpeta.exists()]
    for carpeta in montadas:
        carpeta.mkdir(parents=True, exist_ok=True)
    if creadas:
        ok("Carpetas del host creadas: " + ", ".join(creadas))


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

    titulo("Paso 2 de 7 — Variables de entorno y carpetas")
    preparar_env(asume_si)
    preparar_carpetas()

    titulo("Paso 3 de 7 — Construcción de imágenes (la primera vez tarda: TeX Live pesa)")
    construye = compose(["build"], capturar=False, timeout=3600)
    if construye.returncode != 0:
        fallo("La construcción falló. Revisa el mensaje de arriba y reintenta la opción 1.")
        return False
    ok("Imágenes construidas: web, latex-engine, worker.")

    titulo("Paso 4 de 7 — Arranque de contenedores")
    perfil = ["--profile", "lan"] if valor_env("LATEX_LAN_URL", "") else []
    levanta = compose([*perfil, "up", "-d"], capturar=False, timeout=600)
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

    titulo("Paso 7 de 7 — Cuenta inicial y cierre")
    cuenta_lista = crear_dueno_inicial()
    ok(f"Aplicación:  {url_web()}")
    if cuenta_lista:
        print("      Entrada:     entra con la cuenta inicial de arriba. Si ya tenías")
        print("                  cuentas, siguen valiendo y no se tocaron.")
    else:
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
    rol, error = _escribir_dueno(correo, clave, cambiar_al_entrar=clave == CLAVE_DUENO_INICIAL)
    if error:
        fallo(error)
        return False
    ok(f"Credenciales restablecidas para {correo} (rol {rol}). Sesiones cerradas: vuelve a entrar.")
    if clave == CLAVE_DUENO_INICIAL:
        aviso("Es la clave inicial estándar: al entrar, la aplicación te pedirá cambiarla.")
    if web_responde():
        ok(f"Entra en {url_web()} con ese correo y su clave.")
    return True


def _escribir_dueno(correo: str, clave: str, cambiar_al_entrar: bool, hacer_dueno: bool = False):
    """Deja en la base la cuenta con esa clave y cierra sus sesiones. Devuelve
    (rol que quedó, None) o (None, mensaje de error). Con `cambiar_al_entrar` la
    cuenta nace marcada: la aplicación exige cambiar la clave en el primer ingreso
    (RF-E1-47). Con `hacer_dueno` un correo que ya existía pasa a ser dueño."""
    hash_clave = _hash_clave_en_contenedor(clave)
    if not hash_clave:
        return None, "No pude generar el hash (¿está la imagen web construida? Ejecuta la opción 1)."

    # El correo puede existir (se actualiza) o no (se crea como dueño): un
    # INSERT condicional + UPDATE cubre ambos casos en SQL puro.
    correo_sql = _sql_escape(correo.lower())
    marca = "true" if cambiar_al_entrar else "false"
    rol = ", rol_instalacion = 'dueno'" if hacer_dueno else ""
    sql = (
        "BEGIN;\n"
        # Una web todavía sin la migración de la clave inicial: la misma
        # sentencia, idempotente, para que la columna exista antes de usarla.
        "ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS debe_cambiar_clave boolean NOT NULL DEFAULT false;\n"
        f"INSERT INTO usuarios (correo, nombre, clave_hash, rol_instalacion, debe_cambiar_clave)\n"
        f"SELECT '{correo_sql}', '{_sql_escape(correo.split('@')[0])}', '{_sql_escape(hash_clave)}', 'dueno', {marca}\n"
        f"WHERE NOT EXISTS (SELECT 1 FROM usuarios WHERE correo = '{correo_sql}')\n"
        "RETURNING rol_instalacion;\n"
        f"UPDATE usuarios SET clave_hash = '{_sql_escape(hash_clave)}', debe_cambiar_clave = {marca}{rol},\n"
        "  desactivado_en = NULL, actualizado_en = now()\n"
        f"WHERE correo = '{correo_sql}'\n"
        "RETURNING rol_instalacion;\n"
        f"DELETE FROM sesiones WHERE usuario_id IN (SELECT id FROM usuarios WHERE correo = '{correo_sql}');\n"
        "COMMIT;\n"
    )
    usuario = valor_env("POSTGRES_USER", "latex")
    base = valor_env("POSTGRES_DB", "latex_local")
    aplicado = compose(
        ["exec", "-T", "db", "psql", "-U", usuario, "-d", base, "-tA", "-v", "ON_ERROR_STOP=1"],
        stdin_texto=sql,
        timeout=60,
    )
    if aplicado.returncode != 0:
        return None, "El cambio en la base de datos falló: " + (aplicado.stderr or "").strip()[:200]
    roles = [linea.strip() for linea in aplicado.stdout.splitlines() if linea.strip() in ("dueno", "miembro")]
    return (roles[-1] if roles else "dueno"), None


def crear_dueno_inicial() -> bool:
    """Sin ninguna cuenta dueño activa, crea la cuenta inicial (RF-E0-13): la del
    .env o, si no la trae, la estándar. Con la clave estándar nace marcada y la
    aplicación exige cambiarla en el primer ingreso. Si ya hay un dueño activo no
    hace nada: repetir la opción 1 nunca restablece una cuenta existente."""
    usuario = valor_env("POSTGRES_USER", "latex")
    base = valor_env("POSTGRES_DB", "latex_local")
    duenos = compose(["exec", "-T", "db", "psql", "-U", usuario, "-d", base, "-tAc",
                      "SELECT count(*) FROM usuarios "
                      "WHERE rol_instalacion = 'dueno' AND desactivado_en IS NULL"], timeout=30)
    if duenos.returncode != 0 or not duenos.stdout.strip().isdigit():
        aviso("No pude revisar las cuentas: la cuenta inicial no se creó.")
        return False
    if int(duenos.stdout.strip()) > 0:
        ok("Cuentas existentes conservadas (ya hay un dueño activo).")
        return True

    correo = valor_env("SUPER_ADMIN_LATEX_USER", CORREO_DUENO_INICIAL)
    clave = valor_env("SUPER_ADMIN_LATEX_PASS", CLAVE_DUENO_INICIAL)
    if "@" not in correo or "." not in correo or len(clave) < 10:
        aviso("La cuenta de la sección super admin de .env no es válida: uso la inicial estándar.")
        correo, clave = CORREO_DUENO_INICIAL, CLAVE_DUENO_INICIAL
    paso("Creando la cuenta inicial del dueño …")
    estandar = clave == CLAVE_DUENO_INICIAL
    rol, error = _escribir_dueno(correo, clave, cambiar_al_entrar=estandar, hacer_dueno=True)
    if error:
        fallo(error)
        return False
    if estandar:
        ok(f"Cuenta inicial del dueño: {correo} / {CLAVE_DUENO_INICIAL}")
        aviso("Al entrar, la aplicación te pedirá cambiar esa clave de inmediato.")
    else:
        ok(f"Cuenta inicial del dueño: {correo} (clave de la sección super admin de .env)")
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
    ok("(vuelve a crear la cuenta inicial y te pedirá cambiar la clave al entrar).")
    return True


# ------------------------------------------------------------- operación 5 ---

def url_ipv4_equipo() -> str:
    """Alternativa para móviles sin mDNS. Consulta la ruta sin enviar datos."""
    if not valor_env("LATEX_LAN_URL", "").startswith("http://"):
        return ""
    ip = valor_env("LATEX_LAN_BIND", "0.0.0.0")
    try:
        if ip == "0.0.0.0":
            with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as salida:
                salida.connect(("192.0.2.1", 9))
                ip = salida.getsockname()[0]
        if any(ipaddress.IPv4Address(ip) in ipaddress.ip_network(red)
               for red in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")):
            return f"http://{ip}:{valor_env('LATEX_LAN_PORT','8766')}/proyectos"
    except (OSError, ValueError):
        pass
    return ""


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
    if alternativa := url_ipv4_equipo():
        print(f"      Acceso por IP actual del servidor: {alternativa}")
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
        pendiente = compose(["exec", "-T", "db", "psql", "-U", usuario, "-d", base, "-tAc",
                             "SELECT correo FROM usuarios WHERE rol_instalacion = 'dueno' "
                             "AND debe_cambiar_clave AND desactivado_en IS NULL"], timeout=30)
        con_clave_inicial = " ".join(pendiente.stdout.split()) if pendiente.returncode == 0 else ""
        if con_clave_inicial:
            print(f"      Clave inicial pendiente de cambiar: {con_clave_inicial}")
    return True


# ----------------------------------------------------------------- menú ---

MENU = """
┌──────────────────────────────────────────────────────────────┐
│  LaTeX Local — Coordinador                                   │
├──────────────────────────────────────────────────────────────┤
│  1) Instalación completa (hace TODO: verifica Docker,        │
│     crea el .env y la cuenta inicial, construye y verifica)  │
│  2) Reiniciar servicios                                      │
│  3) Restablecer credenciales del dueño (super admin)         │
│  4) Eliminar volúmenes  ¡borra datos reales!                 │
│  5) Estado y diagnóstico                                     │
│  6) Configurar el acceso del equipo por red local            │
│  0) Salir                                                    │
└──────────────────────────────────────────────────────────────┘
"""


def direccion_equipo(url: str) -> tuple[str, int]:
    """Una URL explícita sin ruta, claves, comodines ni directivas de Caddy."""
    m = re.fullmatch(r"(https?)://([a-zA-Z0-9.-]{1,253}):([1-9][0-9]{0,4})", url.strip())
    if not m or not 1024 <= int(m[3]) <= 65535:
        raise ValueError("Usa http://servidor.local:8766 o https://servidor.local:8766.")
    host = m[2].lower()
    if host in ("localhost", "0.0.0.0") or host.startswith("127.") or any(
        not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", parte) for parte in host.split(".")
    ):
        raise ValueError("Indica el nombre de red del servidor.")
    return f"{m[1]}://{host}:{m[3]}", int(m[3])


def configurar_equipo(destino: str) -> bool:
    if not RUTA_ENV.is_file():
        fallo("Primero instala con la opción 1 y cambia la clave inicial.")
        return False
    apagar = destino.strip().lower() == "local"
    try:
        url, puerto = ("", 8766) if apagar else direccion_equipo(destino)
    except ValueError as exc:
        fallo(str(exc))
        return False
    if not apagar:
        if valor_env("LATEX_BIND", "127.0.0.1") != "127.0.0.1" or str(puerto) == valor_env("LATEX_PORT","8765"):
            fallo("Reserva la web en 127.0.0.1 y usa otro puerto para la LAN.")
            return False
        prueba = compose(["exec", "-T", "db", "psql", "-U", valor_env("POSTGRES_USER","latex"),
                          "-d", valor_env("POSTGRES_DB","latex_local"), "-Atc",
                          "SELECT count(*) FROM usuarios WHERE rol_instalacion='dueno' AND desactivado_en IS NULL AND NOT debe_cambiar_clave HAVING NOT EXISTS (SELECT 1 FROM usuarios WHERE debe_cambiar_clave AND NOT invitado AND desactivado_en IS NULL)"], timeout=30)
        if prueba.returncode or not prueba.stdout.strip().isdigit() or int(prueba.stdout.strip()) < 1:
            fallo("Verifica la instalación y cambia las claves iniciales antes de compartir.")
            return False
        if url.startswith("http:"):
            aviso("HTTP sin cifrado. Usa solo redes de confianza y restringe el puerto en el firewall.")
    if valor_env("LATEX_LAN_URL", ""):
        if compose(["--profile","lan","stop","lan"], timeout=60).returncode:
            return False
    contenido = RUTA_ENV.read_text(encoding="utf-8")
    for k, v in (("LATEX_LAN_URL",url),("LATEX_LAN_PORT",str(puerto)),
                 ("LATEX_LAN_HTTP_PORT", str(puerto) if url.startswith("http:") else "80")):
        contenido = _sustituir_valor(contenido,k,v)
    RUTA_ENV.write_text(contenido,encoding="utf-8",newline="\n")
    args = ["--profile","lan","up","-d","--no-deps","web","worker"]
    if not apagar:
        args.append("lan")
    if compose(args, capturar=False, timeout=300).returncode or not esperar_web():
        return False
    ok(f"Dirección del equipo: {url}" if url else "Acceso LAN detenido.")
    if alternativa := url_ipv4_equipo():
        ok(f"Si tu móvil no resuelve el nombre, prueba {alternativa}")
    return True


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
            elif eleccion == "6":
                sugerencia = "http://" + socket.gethostname().split(".")[0].lower() + ".local:8766"
                destino = argumentos[1] if len(argumentos)>1 else preguntar(f"URL LAN, por ejemplo {sugerencia}, o local para desactivar")
                codigo = 0 if configurar_equipo(destino) else 1
            elif eleccion in ("5", "estado"):
                codigo = 0 if estado() else 1
            else:
                fallo(f"Opción desconocida: {eleccion!r}. Usa 1-6 o 0.")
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
