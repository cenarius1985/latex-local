# Motor LaTeX de LaTeX Local: TeX Live completo + Python + git.
#
# La imagen base se fija por digest (texlive/texlive:latest del 2026-12-13)
# para que dos máquinas construyan exactamente lo mismo (ADR-11: versión
# estable fijada; el digest se actualiza por automatización, no a mano).
ARG TEXLIVE_IMAGE=texlive/texlive@sha256:4817e449593b3a0ae547200910a337721633926d5dbcd3116ec718e3be1f988d
FROM ${TEXLIVE_IMAGE}

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 python3-venv git ca-certificates \
 && rm -rf /var/lib/apt/lists/*

# Dependencias de Python en un entorno virtual propio del contenedor.
# Se incluyen las de desarrollo (pytest, PyMuPDF) porque la suite completa
# se ejecuta dentro del contenedor: make test / CP-E0-05 del PRD de la Etapa 0.
RUN python3 -m venv /opt/venv
ENV PATH="/opt/venv/bin:${PATH}"
COPY apps/latex-engine/requirements.txt apps/latex-engine/requirements-dev.txt /tmp/
RUN pip install --no-cache-dir -r /tmp/requirements-dev.txt

WORKDIR /app
COPY apps/latex-engine/backend ./backend
COPY apps/latex-engine/frontend ./frontend
COPY apps/latex-engine/latex-cli ./latex-cli
COPY apps/latex-engine/start.sh ./start.sh
COPY apps/latex-engine/scripts ./scripts
COPY apps/latex-engine/tests ./tests
RUN chmod +x ./latex-cli ./start.sh ./scripts/*.sh \
 && ln -s /app/latex-cli /usr/local/bin/latex-cli \
 && useradd --uid 10001 --create-home app

# Los proyectos viven fuera del contenedor y sobreviven a rebuilds.
ENV LATEX_PROJECTS_DIR=/data/projects \
    LATEX_CONFIG_FILE=/data/projects/workspace.json \
    PYTHONDONTWRITEBYTECODE=1
VOLUME /data/projects
EXPOSE 8765
USER app

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s \
  CMD ["python3", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8765/api/projects', timeout=4)"]

# proxy-headers respetan X-Forwarded-* cuando se sirve detrás de un proxy.
CMD ["python3", "-m", "uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8765", "--proxy-headers", "--forwarded-allow-ips=*"]
