"""Reanudación de la validación DOI (PRD 00-24): el informe se guarda en el
proyecto y la corrida siguiente no vuelve a gastar el límite en las ya OK.
Sin red: las entradas sin DOI consultan candidatos y el fallo de conexión se
reporta como «sin DOI» (el try del módulo lo cubre)."""
import asyncio
import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import doi_validate
from safety import SafeStore

SIN_DOI = "@article{sinDoi, title={Sin DOI}, author={Alguien}, year={2026}}\njournal={Revista}\n"


@pytest.fixture
def tienda(tmp_path):
    raiz = tmp_path / "proyecto"
    raiz.mkdir(parents=True)
    store = SafeStore(raiz)
    store.write_bytes("main.tex", b"\\documentclass{article}\n\\begin{document}\\end{document}\n", None, "prueba")
    store.write_bytes("refs.bib", SIN_DOI.encode(), None, "prueba")
    return store


def test_la_corrida_guarda_el_informe_en_el_proyecto(tienda):
    informe = asyncio.run(doi_validate.validar_proyecto(tienda, "main.tex", 5))
    guardado = tienda.home / "validacion-doi.json"
    assert guardado.is_file()
    datos = json.loads(guardado.read_text())
    assert datos["total"] == 1 and datos["entradas"][0]["clave"] == "sinDoi"
    assert datos["revision_bibs"]


def test_el_informe_previo_sin_cambios_conserva_el_ok_y_avanza_el_limite(tienda):
    primera = asyncio.run(doi_validate.validar_proyecto(tienda, "main.tex", 5))
    previo = {"revision_bibs": primera["revision_bibs"],
              "entradas": [{"clave": "sinDoi", "estado": "OK", "doi": None}]}
    segunda = asyncio.run(doi_validate.validar_proyecto(tienda, "main.tex", 5, {}, previo))
    fila = next(f for f in segunda["entradas"] if f["clave"] == "sinDoi")
    assert fila["estado"] == "OK" and "corrida anterior" in fila["motivo"]
    assert segunda["validadas"] == 0, "una entrada conservada no debe gastar el límite"


def test_si_los_bib_cambiaron_se_descarta_el_previo(tienda):
    primera = asyncio.run(doi_validate.validar_proyecto(tienda, "main.tex", 5))
    tienda.write_bytes("refs.bib", SIN_DOI.replace("Revista", "Otra").encode(), None, "edición")
    previo = {"revision_bibs": primera["revision_bibs"],
              "entradas": [{"clave": "sinDoi", "estado": "OK", "doi": None}]}
    segunda = asyncio.run(doi_validate.validar_proyecto(tienda, "main.tex", 5, {}, previo))
    fila = next(f for f in segunda["entradas"] if f["clave"] == "sinDoi")
    assert "corrida anterior" not in fila.get("motivo", ""), "el previo se usó pese a que los .bib cambiaron"
