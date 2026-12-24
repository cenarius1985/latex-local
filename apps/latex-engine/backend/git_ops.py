"""Operaciones de Git que reescriben archivos del proyecto.

Regla del proyecto (ADR-07): lo que solo agrega commits lo hace la
aplicación web con simple-git; lo que cambia archivos de trabajo (cambiar
de rama, volver a un commit, traer cambios) pasa por aquí, acompañado de
instantáneas de SafeStore antes y después.
"""
import re
import os
import subprocess
from pathlib import Path
from safety import ConflictError, SafeStore, atomic_write

GITIGNORE = """# Generado por LaTeX Local: auxiliares de compilación y respaldos fuera del repositorio.
.latex-local/
__pycache__/
*.aux
*.bbl
*.blg
*.fdb_latexmk
*.fls
*.idx
*.ilg
*.ind
*.lof
*.lot
*.log
*.nav
*.out
*.snm
*.spl
*.synctex.gz
*.toc
*.vrb
*.dvi
*.ps
"""


class GitError(Exception):
    pass


def _ejecutar(carpeta: Path, *argumentos: str) -> str:
    proceso = subprocess.run(
        ["git", *argumentos],
        cwd=str(carpeta),
        capture_output=True,
        text=True,
        timeout=120,
        env={**os.environ, "GIT_TERMINAL_PROMPT": "0"},
    )
    if proceso.returncode != 0:
        detalle = (proceso.stderr or proceso.stdout).strip()
        raise GitError(detalle or f"git {argumentos[0]} falló sin detalle")
    return proceso.stdout


def _configurar_usuario(carpeta: Path, nombre: str, correo: str) -> None:
    _ejecutar(carpeta, "config", "user.name", nombre or "LaTeX Local")
    _ejecutar(carpeta, "config", "user.email", correo or "local@latex-local.app")


def activar(store: SafeStore, nombre: str, correo: str) -> dict:
    """Crea el repositorio con .gitignore de LaTeX y el primer commit."""
    _ejecutar(store.root, "init", "-b", "main")
    _configurar_usuario(store.root, nombre, correo)
    ruta_gitignore = store.root / ".gitignore"
    if not ruta_gitignore.exists():
        atomic_write(ruta_gitignore, GITIGNORE.encode())
    return {"ok": True, "gitignore": ".gitignore"}


def estado(store: SafeStore) -> dict:
    try:
        rama = _ejecutar(store.root, "rev-parse", "--abbrev-ref", "HEAD").strip()
    except GitError:
        return {"activo": False}
    lineas = _ejecutar(store.root, "status", "--porcelain")
    cambios = []
    for linea in lineas.splitlines():
        codigo, ruta = linea[:2].strip(), linea[3:].strip().strip('"')
        cambios.append({"codigo": codigo, "ruta": ruta})
    ultimo = ""
    try:
        ultimo = _ejecutar(store.root, "log", "-1", "--format=%H|%an|%ad|%s", "--date=iso").strip()
    except GitError:
        pass
    partes = ultimo.split("|", 3) if ultimo else []
    return {
        "activo": True,
        "rama": rama,
        "cambios": cambios,
        "ultimo_commit": {
            "hash": partes[0] if partes else None,
            "autor": partes[1] if len(partes) > 1 else None,
            "fecha": partes[2] if len(partes) > 2 else None,
            "mensaje": partes[3] if len(partes) > 3 else None,
        },
    }


def cambiar_rama(store: SafeStore, rama: str, crear: bool, autor: str) -> dict:
    antes = store.snapshot(f"antes de cambiar a la rama {rama}", True)
    _ejecutar(store.root, "checkout", "-b", rama) if crear else _ejecutar(store.root, "checkout", rama)
    despues = store.snapshot(f"después de cambiar a la rama {rama}", True)
    return {"ok": True, "rama": rama, "instantanea_antes": antes["id"], "instantanea_despues": despues["id"], "autor": autor}


def restaurar_proyecto(store: SafeStore, commit: str) -> dict:
    """Deja los archivos como en `commit`. El commit nuevo que lo registra lo hace la web."""
    if any(c not in "0123456789abcdef" for c in commit) or not commit:
        raise ValueError("Commit inválido")
    antes = store.snapshot(f"antes de volver al commit {commit[:10]}", True)
    _ejecutar(store.root, "checkout", commit, "--", ".")
    # Elimina del directorio los archivos que ese commit no conocía.
    _ejecutar(store.root, "clean", "-fd")
    despues = store.snapshot(f"después de volver al commit {commit[:10]}", True)
    return {"ok": True, "commit": commit, "instantanea_antes": antes["id"], "instantanea_despues": despues["id"]}


def restaurar_archivo(store: SafeStore, archivo: str, commit: str) -> dict:
    """Restaura un solo archivo a la versión de un commit, pasando por SafeStore."""
    if any(c not in "0123456789abcdef" for c in commit) or not commit:
        raise ValueError("Commit inválido")
    contenido = _ejecutar(store.root, "show", f"{commit}:{archivo}")
    return store.write(archivo, contenido, None, f"restaurado desde {commit[:10]}")


def traer_cambios(store: SafeStore, rama: str, commit: str) -> dict:
    """Aplica solo el commit descargado por la web, sin credenciales en el motor."""
    if not isinstance(commit, str) or not re.fullmatch(r"[a-f0-9]{40}(?:[a-f0-9]{24})?", commit):
        raise ValueError("Commit remoto inválido")
    antes = store.snapshot("antes de traer cambios del remoto", True)
    with store.locked():
        try:
            actual = _ejecutar(store.root, "symbolic-ref", "--short", "HEAD").strip()
            if rama != actual or _ejecutar(store.root, "rev-parse", "--verify", "refs/remotes/origin/" + actual).strip() != commit:
                raise ConflictError("La rama cambió durante la descarga. Vuelve a intentarlo.")
            salida = _ejecutar(store.root, "merge", "--ff-only", "--no-autostash", commit)
        except GitError as exc:
            raise ConflictError("No se pudo avanzar la rama. Revisa los cambios locales o el historial divergente antes de volver a traer.") from exc
    despues = store.snapshot("después de traer cambios del remoto", True)
    return {"ok": True, "salida": salida.strip(), "instantanea_antes": antes["id"], "instantanea_despues": despues["id"]}


def fusionar_rama(store: SafeStore, rama: str, mensaje: str) -> dict:
    """Fusiona una rama en la actual con --no-ff, con instantáneas antes y
    después. Si hay conflicto, se detiene sin tocar nada y se explica."""
    if any(c in rama for c in ' ~^:?*[\\') or rama.startswith('-'):
        raise ValueError('Nombre de rama inválido')
    antes = store.snapshot(f'antes de fusionar {rama}', True)
    _ejecutar(store.root, 'merge', '--no-ff', '-m', mensaje or f'Fusión de {rama}', rama)
    despues = store.snapshot(f'después de fusionar {rama}', True)
    return {'ok': True, 'rama': rama, 'instantanea_antes': antes['id'], 'instantanea_despues': despues['id']}


def clonar(registro: Path, url: str, nombre: str, carpeta_proyectos: Path) -> dict:
    """Clona por HTTPS dentro de la carpeta de proyectos y detecta el archivo principal."""
    if any(c in nombre for c in "/\\") or nombre.startswith("."):
        raise ValueError("Nombre de proyecto inválido")
    destino = (registro / nombre).resolve()
    if not destino.is_relative_to(registro.resolve()):
        raise ValueError("Destino fuera del registro")
    if destino.exists():
        raise ValueError("Ya existe un proyecto con ese nombre")
    _ejecutar(carpeta_proyectos, "clone", url, nombre)
    import json

    candidatos = [p for p in destino.glob("*.tex") if "\\documentclass" in p.read_text(errors="replace")]
    principal = candidatos[0].name if len(candidatos) == 1 else "main.tex"
    stub = registro / nombre
    stub.mkdir(exist_ok=True)
    atomic_write(
        stub / "config.json",
        json.dumps({"engine": "pdflatex", "mode": "final", "passes": 1, "main_file": principal, "linked_path": ""}).encode(),
    )
    SafeStore(destino).snapshot("clonado desde remoto", True)
    return {"ok": True, "nombre": nombre, "main_file": principal}
