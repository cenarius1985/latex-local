"""Prueba aislada del paquete construido. Ejecutar con Python 3.10+."""
import hashlib
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import zipfile

WINDOWS = Path(__file__).resolve().parent
ZIP = WINDOWS.parent / "dist" / "windows" / "payload.zip"


def check_setup(app):
    subprocess.run([sys.executable, "configure.py"], cwd=app, check=True)
    env = app / ".env"
    lines = env.read_text(encoding="utf-8").splitlines()
    assert "LATEX_PORT=18765" in lines
    assert "LATEX_URL=http://localhost:18765" in lines
    assert "LATEX_BIND=127.0.0.1" in lines
    assert "LATEX_PROJECTS_DIR=./projects" in lines
    assert "LATEX_DATA_DIR=./data" in lines
    if os.name != "nt":
        assert env.stat().st_mode & 0o077 == 0
    return hashlib.sha256(env.read_bytes()).digest()


with tempfile.TemporaryDirectory() as temp, zipfile.ZipFile(ZIP) as package:
    app = Path(temp) / "Aplicación local"
    for item in package.namelist():
        path = Path(item)
        assert not path.is_absolute() and ".." not in path.parts
        assert path.name != ".env" and path.parts[0] not in {"projects", "data"}
    assert "apps/web/src/i18n/en.json" in package.namelist()
    assert "apps/web/src/i18n/api.en.json" in package.namelist()
    assert "apps/latex-engine/backend/errores.en.json" in package.namelist()
    for source in ("apps/latex-engine/backend/suggestions.py",
                   "apps/web/src/features/editor/sugerencias.ts",
                   "packages/latex-logic/src/reference-search.ts"):
        assert package.read(source).decode().replace("\r\n", "\n") == (WINDOWS.parent / source).read_text(encoding="utf-8")
    assert b"/references/suggestions" in package.read("apps/latex-engine/backend/main.py")
    assert b"useSugerencias(" in package.read("apps/web/src/features/editor/Editor.tsx")
    assert b"LATEX_LANGUAGE" in package.read("docker-compose.yml")
    package.extractall(app)
    first = check_setup(app)
    fixtures = ["projects/.archived/prueba/documento.txt", "data/plantillas/prueba.txt"]
    for item in fixtures:
        (app / item).parent.mkdir(parents=True)
        (app / item).write_bytes(b"test")
    package.extractall(app)
    assert check_setup(app) == first
    for item in fixtures:
        assert (app / item).read_bytes() == b"test"
print("Paquete y reinstalación verificados en un directorio temporal.")
