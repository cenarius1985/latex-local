"""Validación y reparación de referencias DOI→BibTeX de un proyecto.

Incorpora la funcionalidad del Validador DOI2BIB (MIT, mismo autor) en el
motor de LaTeX Local, en versión ligera: las autoridades se consultan por
API HTTP (Crossref/DataCite con la función fetch_bibtex existente), sin
navegador headless. El árbitro de los casos de borde es el modelo que el
usuario elija en Ajustes › Asistente de IA (local o de nube, vía API).

Política anti-invención heredada: nada se inventa. Solo se acepta un DOI
que resolvió antes en una autoridad; el árbitro SOLO clasifica casos
cercanos ya resueltos. El .bib original nunca se modifica: la reparación se
escribe en `referencias-corregidas.bib` vía SafeStore.
"""
import asyncio
import hashlib
import json
import re
from datetime import datetime, timezone
from pathlib import Path

import httpx

from safety import atomic_write
from bib_compare import parsear_bib, valor_campo, doi_limpio, comparar
from doi_lookup import fetch_bibtex, LookupError

# Entradas sin doi verificable pero con arXiv: se reportan aparte (v1: solo aviso).
_ARXIV = re.compile(r"arxiv\.org/(?:abs|pdf)/([0-9]{4}\.\d{4,5}|[a-z-]+/\d{7})", re.I)


class ValidationError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


async def _crossref_candidatos(client, titulo, filas=3):
    """Búsqueda bibliográfica en Crossref para entradas sin DOI."""
    consulta = re.sub(r"[^0-9a-zA-Z ]+", " ", titulo).strip()
    if len(consulta) < 12:
        return []
    try:
        respuesta = await client.get(
            "https://api.crossref.org/works",
            params={"query.bibliographic": consulta, "rows": filas,
                    "select": "DOI,title,author,issued,container-title"},
            headers={"User-Agent": "LaTeXLocal/2.0 (validador de referencias; mailto:local@latex-local.app)"},
        )
        respuesta.raise_for_status()
        items = respuesta.json().get("message", {}).get("items", [])
    except (httpx.HTTPError, ValueError):
        return []
    candidatos = []
    for item in items:
        titulo_rem = (item.get("title") or [""])[0]
        autores = ", ".join(
            (a.get("family") or "") + ", " + (a.get("given") or "")
            for a in item.get("author", []) if a.get("family")
        )
        issued = (item.get("issued", {}).get("date-parts") or [[None]])[0]
        candidatos.append({
            "doi": item.get("doi", ""),
            "titulo": titulo_rem,
            "autor": autores,
            "anio": str(issued[0]) if issued and issued[0] else "",
            "journal": (item.get("container-title") or [""])[0],
            "fuente": "Crossref",
        })
    return candidatos


def _cuerpo_candidato(candidato):
    """Arma un pseudo-cuerpo BibTeX para el comparador determinista."""
    return "title={%s}\nauthor={%s}\nyear={%s}\njournal={%s}" % (
        candidato.get("titulo", ""), candidato.get("autor", ""),
        candidato.get("anio", ""), candidato.get("journal", ""))


def _arxiv_de(cuerpo):
    texto = cuerpo.lower()
    m = _ARXIV.search(texto)
    if m:
        return m.group(1)
    url = valor_campo(cuerpo, "url") or ""
    m = _ARXIV.search(url.lower())
    return m.group(1) if m else None


async def validar_proyecto(store, main_file, limite=60, decisiones=None, previo=None):
    """Valida todas las entradas .bib del proyecto contra Crossref/DataCite.

    `decisiones` opcional: dict clave → 'aceptar' con la adjudicación del
    árbitro (el usuario la confirmó en la interfaz); solo afecta el estado
    reportado de los casos de borde y la reparación. Devuelve el informe y
    el texto de `referencias-corregidas.bib` (sin escribirlo).
    """
    decisiones = decisiones or {}
    # Reunir el BibTeX del proyecto: el declarado en el main + todos los .bib.
    bibs = sorted(p.relative_to(store.root).as_posix()
                  for p in store.files() if p.suffix.lower() == ".bib")
    textos = []
    for ruta in bibs:
        textos.append((ruta, store.read(ruta)["content"]))
    if not textos:
        raise ValidationError("El proyecto no tiene archivos .bib que validar.")

    entradas = []
    for ruta, texto in textos:
        for e in parsear_bib(texto):
            entradas.append({**e, "archivo": ruta})
    if not entradas:
        raise ValidationError("Los .bib del proyecto no tienen entradas que validar.")

    # Reanudación (R-19/PRD 24): el informe anterior se guarda junto al historial;
    # si los .bib no cambiaron, las entradas ya OK no gastan el límite de la
    # corrida y el presupuesto avanza hacia las que faltan.
    revision_bibs = sorted(ruta + ":" + hashlib.sha256(texto.encode()).hexdigest()[:16]
                           for ruta, texto in textos)
    prev_estados = {}
    if previo and previo.get("revision_bibs") == revision_bibs:
        prev_estados = {fila["clave"]: fila for fila in previo.get("entradas", [])
                        if fila.get("estado") == "OK"}

    transporte = httpx.AsyncHTTPTransport(retries=1)
    async with httpx.AsyncClient(timeout=httpx.Timeout(20, connect=8), transport=transporte) as client:
        reporte = []
        dups = {}
        pendientes_borde = []
        procesadas = 0
        for e in entradas:
            if procesadas >= limite:
                reporte.append({"clave": e["clave"], "estado": "SIN_VALIDAR",
                                "motivo": f"límite de {limite} entradas por corrida"})
                continue
            doi = doi_limpio(valor_campo(e["cuerpo"], "doi"))
            arxiv = _arxiv_de(e["cuerpo"])
            fila = {"clave": e["clave"], "archivo": e["archivo"], "tipo": e["tipo"],
                    "doi": doi, "arxiv": arxiv}
            if doi in dups:
                fila["estado"] = "DUPLICADO"
                fila["motivo"] = "mismo DOI que " + dups[doi]
                reporte.append(fila)
                continue
            if doi:
                dups[doi] = e["clave"]
            previa_ok = prev_estados.get(e["clave"])
            if previa_ok and previa_ok.get("doi") == doi:
                # Ya verificada contra la autoridad en la corrida anterior y el
                # DOI no cambió: se conserva sin gastar el límite de esta corrida.
                fila["estado"] = "OK"
                fila["motivo"] = "verificada en una corrida anterior (DOI sin cambios)"
                reporte.append(fila)
                continue
            procesadas += 1

            if not doi:
                fila["estado"] = "SIN_DOI"
                if arxiv:
                    fila["motivo"] = "preprint de arXiv (" + arxiv + ")"
                else:
                    try:
                        titulo = valor_campo(e["cuerpo"], "title") or ""
                        candidatos = await _crossref_candidatos(client, titulo)
                        fila["candidatos"] = candidatos[:3]
                        fila["motivo"] = ("sin DOI; candidatos de Crossref para revisión"
                                          if candidatos else "sin DOI y sin candidatos claros")
                    except Exception:
                        fila["motivo"] = "sin DOI"
                reporte.append(fila)
                continue
            try:
                # fetch_bibtex devuelve {bibtex, source, source_url, ...}: el
                # comparador y el informe usan el TEXTO BibTeX del registro.
                bibtex_autoridad = (await asyncio.to_thread(fetch_bibtex, doi))["bibtex"]
            except LookupError as error:
                fila["estado"] = "BROKEN" if error.status in (404, 400) else "ERROR"
                fila["motivo"] = str(error)
                reporte.append(fila)
                continue
            res = comparar(e["cuerpo"], bibtex_autoridad, e["tipo"])
            fila.update(estado=res["estado"], detalles=res["detalles"],
                        similitud=res["similitud"], borde=res["borde"],
                        bibtex_autoridad=bibtex_autoridad)
            if res["borde"] and decisiones.get(e["clave"]) in ("aceptar", "rechazar"):
                decision = decisiones[e["clave"]]
                fila["arbitraje"] = decision
                fila["estado"] = "WARN" if decision == "aceptar" else "MISMATCH"
                fila["detalles"] = fila["detalles"] + ["árbitro: " + decision]
                fila["borde"] = False
            elif res["borde"]:
                pendientes_borde.append({
                    "clave": e["clave"],
                    "titulo_local": valor_campo(e["cuerpo"], "title"),
                    "autores_local": valor_campo(e["cuerpo"], "author"),
                    "anio_local": (valor_campo(e["cuerpo"], "year")
                                   or valor_campo(e["cuerpo"], "date")),
                    "titulo_autoridad": valor_campo(bibtex_autoridad, "title"),
                    "autores_autoridad": valor_campo(bibtex_autoridad, "author"),
                    "anio_autoridad": (valor_campo(bibtex_autoridad, "year")
                                       or valor_campo(bibtex_autoridad, "issued")),
                    "similitud": res["similitud"],
                    "detalles": res["detalles"],
                })
            reporte.append(fila)

    resumen = {}
    for fila in reporte:
        resumen[fila["estado"]] = resumen.get(fila["estado"], 0) + 1
    corregido = generar_corregido(reporte, decisiones)
    informe = {"resumen": resumen, "total": len(entradas), "validadas": procesadas,
               "entradas": reporte, "borde": pendientes_borde,
               "corregido_bib": corregido, "revision_bibs": revision_bibs,
               "generado_en": datetime.now(timezone.utc).isoformat()}
    # El informe se guarda en el proyecto: sobrevive a cerrar el navegador o
    # cambiar de proyecto, y la próxima corrida reanuda desde aquí.
    atomic_write(store.home / "validacion-doi.json",
                 json.dumps(informe, ensure_ascii=False).encode())
    return informe


def generar_corregido(reporte, decisiones=None):
    """BibTeX corregido: las entradas OK/MISMATCH conservan su cuerpo; las
    WARN y las borde aceptadas se reemplazan por el BibTeX de la autoridad
    conservando la clave local (así los \\cite no se rompen). Nunca incluye
    duplicados ni eliminables."""
    decisiones = decisiones or {}
    lineas = ["% Referencias corregidas por el validador DOI de LaTeX Local.",
              "% El .bib original no se modificó. Clave conservada para no romper \\cite.",
              ""]
    contadas = set()
    for fila in reporte:
        clave = fila["clave"]
        if clave in contadas or fila["estado"] in ("DUPLICADO", "SIN_VALIDAR"):
            continue
        contadas.add(clave)
        autoridad = fila.get("bibtex_autoridad")
        if not autoridad:
            continue
        reparar = fila["estado"] in ("WARN",) or (
            fila.get("arbitraje") == "aceptar")
        if not reparar:
            continue
        cuerpo = re.sub(r"^@\w+\s*\{\s*[^,\n]+,\s*", "", autoridad.strip(),
                        count=1).rstrip()
        tipo = "article" if fila["estado"] == "WARN" else "article"
        # Conserva el tipo local cuando la autoridad es genérica @misc.
        tipo = fila.get("tipo", tipo) if fila.get("tipo") not in ("misc",) else tipo
        lineas.append("@%s{%s,\n%s}\n" % (tipo, clave, cuerpo))
    if len(lineas) <= 3:
        return ""
    return "\n".join(lineas)


def guardar_corregido(store, texto):
    """Escribe referencias-corregidas.bib vía SafeStore (nueva revisión)."""
    if not texto.strip():
        raise ValidationError("No hay correcciones que guardar: todas las "
                              "entradas están OK o son duplicados.")
    return store.write_bytes("referencias-corregidas.bib", texto.encode("utf-8"),
                             None, "corrección del validador DOI")
