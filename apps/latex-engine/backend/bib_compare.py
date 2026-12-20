"""Parser de .bib, normalización y comparador determinista de referencias.

Portado del proyecto Validador DOI2BIB de este autor (MIT; repositorio
`validacion-doi2bib`, archivo referencias/services/bib.py), cuya lógica
viene del script verificado en producción contra doi2bib.org. La única
diferencia: es módulo plano del motor, sin Django.

Regla de oro: no cambiar los umbrales sin volver a verificar contra una
fuente de autoridad (Crossref/DataCite). Las pruebas doradas viven en
tests/test_bib_compare.py.
"""
import difflib
import html as htmllib
import re
import unicodedata

# --------------------------------------------------------------- parseo .bib

_TIPOS_IGNORAR = {"comment", "string", "preamble", "article-no-entry"}


def parsear_bib(texto):
    """Devuelve lista de dicts: clave, tipo, cuerpo, inicio, fin.

    Soporta entradas multi-línea y de una sola línea con abstracts enormes.
    Sanea claves malformadas tipo `@article{[MinonzioBDATMeasurements2022,`
    (corchete inicial).
    """
    entradas = []
    for m in re.finditer(r"@(\w+)\s*\{\s*([^,\n]+?)\s*,(.*?)(?=\n@|\Z)", texto, re.S):
        tipo = m.group(1).lower()
        if tipo in _TIPOS_IGNORAR:
            continue
        clave = m.group(2).strip().lstrip("[").strip()
        entradas.append({
            "clave": clave,
            "tipo": tipo,
            "cuerpo": m.group(3),
            "inicio": m.start(),
            "fin": m.end(),
        })
    return entradas


def valor_campo(cuerpo, campo):
    """Extrae el valor de un campo con balanceo de llaves; None si no está."""
    m = re.search(r"(?:^|[,{\n])\s*%s\s*=\s*" % campo, cuerpo, re.I)
    if not m:
        return None
    rest = cuerpo[m.end():].lstrip()
    if rest[:1] == "{":
        depth, i = 0, 0
        while i < len(rest):
            c = rest[i]
            if c == "{":
                depth += 1
            elif c == "}":
                depth -= 1
                if depth == 0:
                    return rest[1:i]
            i += 1
        return rest[1:]
    if rest[:1] == '"':
        end = rest.find('"', 1)
        return rest[1:end if end > 0 else len(rest)]
    return rest.split(",")[0].strip()


# ------------------------------------------------------------- normalización

def norm(s):
    """Normaliza un string BibTeX/autoridad para comparación: quita HTML,
    acentos LaTeX, llaves y comandos LaTeX residuales."""
    if not s:
        return ""
    s = re.sub(r"<[^>]+>", "", s)          # la autoridad mete <i>, <sub>, <sup>
    s = htmllib.unescape(s)
    s = re.sub(r"\{\\['`^\"~=.]\s*(\w)\}", r"\1", s)  # {\'i} -> i (Garc{\'i}a)
    s = re.sub(r"\\['`^\"~=.]\s*\{(\w)\}", r"\1", s)  # \"{o} -> o (K\"{o}hler)
    s = re.sub(r"\\['`^\"~=.]\s*(\w)", r"\1", s)      # \'i -> i suelto
    s = s.replace("\u2019", "").replace("'", "")      # D'Lima == Dlima
    # Guiones unicode que NFKD no descompone (Crossref: U+2010 "Three‐Dimensional")
    for g in ("\u2010", "\u2011", "\u2012", "\u2015"):
        s = s.replace(g, "-")
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    s = s.replace("{", " ").replace("}", " ")
    s = re.sub(r"\\[a-zA-Z]+", " ", s)     # comandos latex residuales
    s = re.sub(r"[^0-9a-zA-Z]+", " ", s)
    return " ".join(s.lower().split())


PARTICULAS = ("de ", "del ", "la ", "van ", "von ", "der ", "den ", "di ",
              "da ", "dos ", "el ")
# "Melton III", "Smith Jr.": el sufijo no es parte del apellido.
SUFIJOS = {"jr", "sr", "ii", "iii", "iv", "v", "jr.", "sr."}


def apellidos(campo_autor):
    """Set de apellidos normalizados de un campo `author` BibTeX."""
    if not campo_autor:
        return set()
    out = set()
    for a in re.split(r"\s+and\s+", campo_autor):
        a = a.strip()
        if not a or a.lower() in ("others",):
            continue
        fam = a.split(",")[0] if "," in a else a.split()[-1]
        low = fam.lower()
        changed = True
        while changed:
            changed = False
            for p in PARTICULAS:
                if low.startswith(p):
                    fam = fam[len(p):]
                    low = fam.lower()
                    changed = True
        palabras = fam.split()
        while palabras and palabras[-1].lower().strip(".") in SUFIJOS:
            palabras.pop()
        fam = " ".join(palabras)
        if fam:
            out.add(norm(fam))
    return {x for x in out if x}


def doi_limpio(campo_doi):
    """Extrae el DOI de un campo doi (o de texto suelto); None si no hay."""
    if not campo_doi:
        return None
    m = re.search(r"(10\.\d{4,9}/\S+)", campo_doi.strip())
    if not m:
        return None
    return m.group(1).rstrip(".,;)")


def anio_de(*campos):
    for f in campos:
        if f:
            m = re.search(r"\d{4}", f)
            if m:
                return m.group(0)
    return None


def parecido(a, b):
    if not a or not b:
        return 0.0
    return difflib.SequenceMatcher(None, a, b).ratio()


def _sin_subtitulo(titulo):
    """Parte antes de ':' de un título crudo ('' si no hay subtítulo)."""
    if not titulo or ":" not in titulo:
        return ""
    return titulo.split(":", 1)[0]


def parecido_titulo(t_loc_raw, t_rem_raw):
    """Similitud de títulos tolerante a subtítulos añadidos/quitados."""
    a, b = norm(t_loc_raw), norm(t_rem_raw)
    if not a or not b:
        return 0.0
    mejor = parecido(a, b)
    sa, sb = _sin_subtitulo(t_loc_raw), _sin_subtitulo(t_rem_raw)
    if sa:
        mejor = max(mejor, parecido(norm(sa), b))
    if sb:
        mejor = max(mejor, parecido(a, norm(sb)))
    if sa and sb:
        mejor = max(mejor, parecido(norm(sa), norm(sb)))
    return mejor


# ---------------------------------------------------------------- comparador

ARBITRAJE_SIM_MIN = 0.60   # franja dudosa donde conviene árbitro LLM
SIM_ACEPTA = 0.90       # aceptación determinista plena del título
SOLAPA_CORTO = 0.60     # guardia: el título corto debe estar contenido
SOLAPA_LARGO = 0.55     # guardia: el largo debe conservar mayoría
SIM_SOLAPA_MIN = 0.45   # vía para palabras intercaladas/reordenadas
SOLAPA_FUERTE = 0.80

_STOPWORDS = {"of", "the", "a", "an", "in", "for", "and", "with", "to",
              "on", "by", "from", "at", "as", "de", "la", "el", "y", "en"}


def solapamiento_palabras(a_raw, b_raw):
    """(solapa_local, solapa_remoto): fracción de palabras útiles de CADA
    título presentes en el otro. Bidireccional para rechazar títulos remotos
    ultra-cortos contenidos en el local (capítulo de enciclopedia distinto)."""
    ta = {t for t in norm(a_raw).split() if len(t) >= 3 and t not in _STOPWORDS}
    tb = {t for t in norm(b_raw).split() if len(t) >= 3 and t not in _STOPWORDS}
    if not ta or not tb:
        return 0.0, 0.0
    inter = len(ta & tb)
    return inter / len(ta), inter / len(tb)


def _titulos_compatibles(t_raw_loc, t_raw_rem):
    """Guardia determinista antes de que el árbitro acepte un candidato."""
    l = norm(t_raw_loc)
    r = norm(t_raw_rem)
    if "book review" in r and "book review" not in l:
        return False
    s_loc, s_rem = solapamiento_palabras(t_raw_loc, t_raw_rem)
    corto, largo = (s_loc, s_rem) if s_loc <= s_rem else (s_rem, s_loc)
    return corto >= SOLAPA_CORTO and largo >= SOLAPA_LARGO


def _anios_cercanos(y_loc, y_rem):
    """±1 año cuenta como compatible (año online vs print: causa #1 de
    falsos MISMATCH)."""
    try:
        return abs(int(y_loc) - int(y_rem)) <= 1
    except (TypeError, ValueError):
        return y_loc == y_rem


TIPO_INCOMPATIBLE = {("book", "article"), ("article", "book")}


def comparar(cuerpo_local, cuerpo_remoto, tipo_local=None):
    """Compara una entrada local contra el BibTeX de la autoridad.

    Devuelve dict: estado (OK/WARN/MISMATCH), detalles[], similitud,
    borde (True si conviene consulta al árbitro LLM)."""
    detalles = []
    estado = "OK"

    def campo(b, nombre):
        v = valor_campo(b, nombre)
        return norm(v) if v else None

    t_raw_loc = valor_campo(cuerpo_local, "title")
    t_raw_rem = valor_campo(cuerpo_remoto, "title")
    t_loc, t_rem = norm(t_raw_loc or ""), norm(t_raw_rem or "")
    sim = parecido_titulo(t_raw_loc, t_raw_rem) if t_loc and t_rem else 0.0
    if t_loc and t_rem:
        if sim < SIM_ACEPTA:
            estado = "MISMATCH"
            detalles.append("title local='%s' vs autoridad='%s' (sim %.2f)"
                            % (t_loc[:70], t_rem[:70], sim))
        elif sim < 0.985:
            detalles.append("title casi identico (sim %.2f)" % sim)

    a_loc = apellidos(valor_campo(cuerpo_local, "author"))
    a_rem = apellidos(valor_campo(cuerpo_remoto, "author"))
    if a_loc and a_rem:
        faltan = a_loc - a_rem
        if faltan and not (a_loc & a_rem):
            estado = "MISMATCH"
            detalles.append("ningun autor coincide: local-%s vs autoridad-%s"
                            % (sorted(a_loc), sorted(a_rem)))
        elif faltan:
            if estado == "OK":
                estado = "WARN"
            detalles.append("apellidos local-%s no estan en autoridad-%s"
                            % (sorted(faltan), sorted(a_rem)))

    y_loc = anio_de(valor_campo(cuerpo_local, "year"), valor_campo(cuerpo_local, "date"))
    y_rem = anio_de(valor_campo(cuerpo_remoto, "year"), valor_campo(cuerpo_remoto, "issued"))
    if y_loc and y_rem and y_loc != y_rem:
        if _anios_cercanos(y_loc, y_rem):
            if estado == "OK":
                estado = "WARN"
            detalles.append("year local=%s vs autoridad=%s (±1, online vs print)"
                            % (y_loc, y_rem))
        elif sim >= SIM_ACEPTA and (a_loc & a_rem):
            # Mismo trabajo con el año mal citado en el .bib: se repara.
            if estado == "OK":
                estado = "WARN"
            detalles.append("year local=%s vs autoridad=%s (año local erróneo; "
                            "corregir con la autoridad)" % (y_loc, y_rem))
        else:
            estado = "MISMATCH"
            detalles.append("year local=%s vs autoridad=%s" % (y_loc, y_rem))

    # `number` también se compara: había páginas guardadas en number y pasaba OK.
    for f in ("journal", "volume", "pages", "number"):
        lv, rv = campo(cuerpo_local, f), campo(cuerpo_remoto, f)
        if lv and rv and parecido(lv, rv) < 0.75:
            if estado == "OK":
                estado = "WARN"
            detalles.append("%s local='%s' vs autoridad='%s'" % (f, lv[:50], rv[:50]))

    m_loc = re.match(r"\s*@(\w+)", cuerpo_local) if tipo_local is None else None
    tipo_loc = (tipo_local or (m_loc.group(1).lower() if m_loc else "")) or ""
    m_rem = re.match(r"\s*@(\w+)", cuerpo_remoto)
    tipo_rem = m_rem.group(1).lower() if m_rem else ""
    if tipo_loc and tipo_rem and (tipo_loc, tipo_rem) in TIPO_INCOMPATIBLE:
        if estado == "OK":
            estado = "WARN"
        detalles.append("tipo local=@%s vs autoridad=@%s (entrada mal etiquetada)"
                        % (tipo_loc, tipo_rem))

    if t_loc and t_rem and sim >= ARBITRAJE_SIM_MIN:
        borde = _titulos_compatibles(t_raw_loc, t_raw_rem)
    elif t_loc and t_rem and sim >= SIM_SOLAPA_MIN:
        s_loc, s_rem = solapamiento_palabras(t_raw_loc, t_raw_rem)
        borde = s_loc >= SOLAPA_FUERTE and s_rem >= SOLAPA_FUERTE
    else:
        borde = False
    borde = bool(borde and (sim < 0.985 or estado == "MISMATCH"))
    return {"estado": estado, "detalles": detalles, "similitud": round(sim, 3),
            "borde": borde}


def coincide_busqueda(cuerpo_local, cuerpo_remoto, mismo_doi=False):
    """Aceptación de un candidato hallado por nombre. Aceptado=True SOLO con
    coincidencia determinista plena (política anti-invención). `cercano`
    marca candidatos que fallaron por poco: van al árbitro LLM."""
    res = comparar(cuerpo_local, cuerpo_remoto)
    t_raw_loc = valor_campo(cuerpo_local, "title") or ""
    t_raw_rem = valor_campo(cuerpo_remoto, "title") or ""
    sim = parecido_titulo(t_raw_loc, t_raw_rem)
    if sim < SIM_SOLAPA_MIN:
        return False, res
    a_loc = apellidos(valor_campo(cuerpo_local, "author"))
    a_rem = apellidos(valor_campo(cuerpo_remoto, "author"))
    autores_ok = not (a_loc and a_rem) or bool(a_loc & a_rem)
    y_loc = anio_de(valor_campo(cuerpo_local, "year"))
    y_rem = anio_de(valor_campo(cuerpo_remoto, "year"), valor_campo(cuerpo_remoto, "issued"))
    anio_igual = not (y_loc and y_rem) or y_loc == y_rem
    anio_cercano = not (y_loc and y_rem) or _anios_cercanos(y_loc, y_rem)

    if sim >= SIM_ACEPTA and autores_ok and (anio_igual or mismo_doi):
        return True, res
    s_loc, s_rem = solapamiento_palabras(t_raw_loc, t_raw_rem)
    por_solapamiento = (s_loc >= SOLAPA_FUERTE and s_rem >= SOLAPA_FUERTE
                        and sim >= SIM_SOLAPA_MIN)
    if ((sim >= ARBITRAJE_SIM_MIN and autores_ok and anio_cercano
            and _titulos_compatibles(t_raw_loc, t_raw_rem))
            or (por_solapamiento and autores_ok and anio_cercano)):
        motivos = []
        if sim < SIM_ACEPTA:
            motivos.append("título sim %.2f < %.2f" % (sim, SIM_ACEPTA))
        if not anio_igual:
            motivos.append("año %s vs %s" % (y_loc, y_rem))
        res["cercano"] = True
        res["motivo_cercano"] = "; ".join(motivos) or "diferencias menores"
    return False, res
