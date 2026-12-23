"""Configuración inicial dentro de la distribución privada de Windows."""
import os

import coordinador as c

if not c.RUTA_ENV.exists():
    os.umask(0o077)
    contenido = c.plantilla_env()
    for clave, valor in {
        "LATEX_PORT": "18765",
        "LATEX_URL": "http://localhost:18765",
    }.items():
        contenido = c._sustituir_valor(contenido, clave, valor)
    with c.RUTA_ENV.open("x", encoding="utf-8") as archivo:
        archivo.write(contenido)
