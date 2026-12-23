from safety import ConflictError, SafeStore, atomic_write, TEXT_EXTENSIONS, GENERATED
from contextvars import ContextVar
import json

draft_context = ContextVar('draft_context', default=None)
import re
import shutil
from pathlib import Path
from typing import Any

TEMPLATES: dict[str, str] = {
    "basic": r"""\documentclass[12pt,a4paper]{article}
\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage{amsmath}
\usepackage{graphicx}

\title{Mi Documento}
\author{Autor}
\date{\today}

\begin{document}

\maketitle

\section{Introducción}
Escribe tu contenido aquí.

\end{document}
""",
    "article": r"""\documentclass[12pt,a4paper]{article}
\usepackage[utf8]{inputenc}
\usepackage[T1]{fontenc}
\usepackage{amsmath,amssymb}
\usepackage{graphicx}
\usepackage{hyperref}
\usepackage[margin=2.5cm]{geometry}

\title{Título del Artículo}
\author{Nombre Apellido}
\date{\today}

\begin{document}

\maketitle

\begin{abstract}
Resumen del artículo.
\end{abstract}

\section{Introducción}

\section{Metodología}

\section{Resultados}

\section{Conclusiones}

\end{document}
""",
    "beamer": r"""\documentclass{beamer}
\usepackage[utf8]{inputenc}
\usepackage[spanish]{babel}

\title{Mi Presentación}
\author{Autor}
\date{\today}

\begin{document}

\begin{frame}
\titlepage
\end{frame}

\begin{frame}{Contenido}
\tableofcontents
\end{frame}

\section{Introducción}
\begin{frame}{Introducción}
\begin{itemize}
    \item Punto 1
    \item Punto 2
    \item Punto 3
\end{itemize}
\end{frame}

\end{document}
""",
    "blank": "",
}

DEFAULT_CONFIG: dict[str, Any] = {
    "engine": "pdflatex",
    "mode": "final",
    "passes": 1,
    "main_file": "main.tex",
    "search_paths": [],  # carpetas donde TeX busca además de la del principal; «.» es la raíz del proyecto
    "linked_path": "",  # vacío = proyecto local copiado; ruta = vinculado al disco
}

SKIP_EXTENSIONS = {
    ".aux", ".log", ".out", ".toc", ".fls",
    ".fdb_latexmk", ".synctex.gz", ".bbl", ".blg",
    ".idx", ".ilg", ".ind", ".lof", ".lot",
}
SKIP_NAMES = {"config.json"}


class ProjectManager:
    def __init__(self, projects_dir: Path):
        self.root = projects_dir.resolve()
        self.root.mkdir(parents=True, exist_ok=True)

    def _project_dir(self, name):
        if not name or name in {'.', '..'} or '/' in name or '\\' in name or name.startswith('.'):
            raise ValueError('Nombre de proyecto inválido')
        p = (self.root / name).resolve()
        if not p.is_relative_to(self.root):
            raise ValueError('Proyecto fuera del registro')
        return p

    def _effective_dir(self, name):
        stub = self._project_dir(name)
        if not stub.is_dir():
            raise FileNotFoundError(f'Proyecto no encontrado: {name}')
        draft = draft_context.get()
        if draft:
            if draft[0] != name or not draft[1].is_dir():
                raise ValueError('Borrador no disponible')
            return draft[1]
        linked = self.get_config(name).get('linked_path', '')
        if linked:
            p = Path(linked).resolve()
            if not p.is_dir():
                raise FileNotFoundError(f'La carpeta vinculada no está disponible: {p}. No se guardará en otra ubicación.')
            return p
        return stub

    def store(self, name):
        return SafeStore(self._effective_dir(name))

    def list_projects(self):
        result = []
        for d in sorted(self.root.iterdir()):
            if not d.is_dir() or d.name.startswith('.'):
                continue
            try:
                cfg = self.get_config(d.name)
                linked = cfg.get('linked_path', '')
                available = not linked or Path(linked).is_dir()
                result.append(dict(name=d.name, linked=bool(linked), linked_path=linked,
                                   available=available, config=cfg, pdf=self._fecha_del_pdf(d.name)))
            except (ValueError, OSError):
                continue
        return result

    def pdf_path(self, name):
        """Ruta del PDF compilado del archivo principal, o None si el proyecto no se puede
        leer o todavía no tiene PDF. La usan la miniatura y la vista de proyectos."""
        try:
            pdf = self._safe_path(name, self.get_config(name)['main_file']).with_suffix('.pdf')
        except (ValueError, OSError):
            return None
        return pdf if pdf.is_file() else None

    def _fecha_del_pdf(self, name):
        """Fecha de modificación del PDF compilado (epoch); None si no hay PDF."""
        pdf = self.pdf_path(name)
        try:
            return int(pdf.stat().st_mtime) if pdf else None
        except OSError:
            return None

    def create_project(self, name, template='basic', sin_plantilla=False):
        safe = ''.join(c for c in name if c.isalnum() or c in '_ -').strip()
        project_dir = self._project_dir(safe)
        if project_dir.exists():
            raise ValueError('Ese proyecto ya existe. Ábrelo para continuar.')
        project_dir.mkdir()
        atomic_write(project_dir / 'config.json', json.dumps(DEFAULT_CONFIG).encode())
        if sin_plantilla:
            # Cargar un proyecto existente (PRD 24): solo el registro; los archivos
            # llegan de la zona de espera y no hay restos de plantilla que borrar.
            return dict(name=safe, config=DEFAULT_CONFIG.copy())
        self.write_file(safe, 'main.tex', TEMPLATES.get(template, TEMPLATES['basic']))
        # A new project starts organised: figures and chapters each have their folder.
        for folder in ('imagenes', 'capitulos'):
            self.store(safe).mkdir(folder)
        return dict(name=safe, config=DEFAULT_CONFIG.copy())

    def delete_project(self, name):
        # Unregister only. A linked thesis must never be removed by deleting its project card.
        self.store(name).snapshot('antes de archivar proyecto', force=True)
        folder = self.root / '.archived'
        folder.mkdir(exist_ok=True)
        import uuid
        shutil.move(str(self._project_dir(name)), str(folder / (name + '-' + uuid.uuid4().hex[:8])))

    def renombrar_proyecto(self, viejo, nuevo):
        """Renombra la carpeta del proyecto dentro del registro. El historial
        (.latex-local/ dentro de la carpeta) viaja con ella; en un proyecto
        vinculado solo se renombra el acceso (la tarjeta): la carpeta original
        del usuario no se toca."""
        origen = self._project_dir(viejo)
        if not origen.is_dir():
            raise FileNotFoundError(f'Proyecto no encontrado: {viejo}')
        limpio = ''.join(c for c in nuevo if c.isalnum() or c in '_ -').strip()
        if not limpio:
            raise ValueError('Nombre de proyecto inválido')
        if limpio == viejo:
            return limpio
        destino = self._project_dir(limpio)
        if destino.exists():
            raise ConflictError('Ya existe un proyecto con ese nombre')
        shutil.move(str(origen), str(destino))
        return limpio

    @staticmethod
    def _nombre_original_de_archivo(carpeta):
        """El nombre que tenía el proyecto antes de archivarlo: el archivado
        añade un sufijo -XXXXXXXX (8 hex) para no chocar con otro archivado."""
        return re.sub(r'-[0-9a-f]{8}$', '', carpeta) or carpeta

    def listar_archivados(self):
        """Los proyectos archivados: las carpetas que el archivado conservó en
        .archived/ (los documentos nunca se borran). Cada entrada trae su nombre
        original, su configuración y la fecha del PDF que tenía compilado."""
        carpeta = self.root / '.archived'
        if not carpeta.is_dir():
            return []
        resultado = []
        for d in sorted(carpeta.iterdir()):
            if not d.is_dir() or d.name.startswith('.'):
                continue
            try:
                config = json.loads((d / 'config.json').read_text())
            except (OSError, ValueError):
                config = {}
            principal = str(config.get('main_file') or 'main.tex')
            pdf = None
            if '..' not in Path(principal).parts:
                try:
                    compilado = (d / principal).with_suffix('.pdf')
                    pdf = int(compilado.stat().st_mtime) if compilado.is_file() else None
                except OSError:
                    pdf = None
            resultado.append(dict(
                carpeta=d.name,
                nombre=self._nombre_original_de_archivo(d.name),
                linked=bool(config.get('linked_path')),
                archivo_principal=principal,
                motor=config.get('engine') or 'pdflatex',
                pdf=pdf,
            ))
        return resultado

    def desarchivar(self, carpeta):
        """Devuelve un proyecto archivado al registro con su nombre original.
        Falla si ya existe otro proyecto con ese nombre: primero se renombra
        al que ocupa el lugar."""
        if not carpeta or carpeta in {'.', '..'} or '/' in carpeta or '\\' in carpeta or carpeta.startswith('.'):
            raise ValueError('Carpeta archivada inválida')
        origen = self.root / '.archived' / carpeta
        if not origen.is_dir():
            raise FileNotFoundError('No hay un proyecto archivado con ese nombre')
        original = self._nombre_original_de_archivo(carpeta)
        destino = self._project_dir(original)
        if destino.exists():
            raise ConflictError('Ya existe un proyecto con el nombre «' + original + '»: renómbralo primero')
        shutil.move(str(origen), str(destino))
        return original

    def get_config(self, name):
        path = self._project_dir(name) / 'config.json'
        if not path.exists():
            return DEFAULT_CONFIG.copy()
        config = json.loads(path.read_text())
        # La lista se copia: los valores por omisión son compartidos por todos los proyectos.
        return {**DEFAULT_CONFIG, **config, 'search_paths': list(config.get('search_paths', DEFAULT_CONFIG['search_paths']))}

    def save_config(self, name, config):
        project_dir = self._project_dir(name)
        if not project_dir.is_dir():
            raise FileNotFoundError(f'Proyecto {name} no encontrado')
        merged = {**self.get_config(name), **config}
        if merged['engine'] not in {'pdflatex', 'xelatex', 'lualatex', 'latex-dvips'}:
            raise ValueError('Motor de compilación inválido')
        if merged['mode'] not in {'draft', 'final'}:
            raise ValueError('Modo inválido')
        if Path(merged['main_file']).is_absolute() or '..' in Path(merged['main_file']).parts:
            raise ValueError('Archivo principal inválido')
        if 'search_paths' in config:
            merged['search_paths'] = self._carpetas_de_busqueda(name, config['search_paths'])
        if merged.get('linked_path'):
            target = Path(merged['linked_path']).expanduser().resolve()
            if not target.is_dir():
                raise FileNotFoundError('Carpeta vinculada no disponible')
            merged['linked_path'] = str(target)
        atomic_write(project_dir/'config.json', json.dumps(merged, ensure_ascii=False, indent=2).encode())

    def _carpetas_de_busqueda(self, name, rutas):
        """Una ruta de búsqueda es una carpeta existente del proyecto (o «.», su raíz):
        relativa, visible y sin salir de él."""
        if not isinstance(rutas, list) or any(not isinstance(r, str) for r in rutas):
            raise ValueError('Las rutas de búsqueda deben ser una lista de carpetas del proyecto')
        limpias = []
        for ruta in rutas:
            raiz = ruta.strip() == '.'
            partes = ruta.replace('\\', '/').split('/')
            if not raiz and any(p in ('', '.', '..') or p.startswith('.') for p in partes):
                raise ValueError('Ruta de búsqueda inválida: «' + ruta + '». Debe ser una carpeta del proyecto'
                                 + ' (o «.» para su raíz), sin carpetas ocultas ni salidas del proyecto.')
            limpia = '.' if raiz else '/'.join(partes)
            try:
                existe = raiz or self.store(name).path(limpia).is_dir()
            except ValueError as error:
                raise ValueError('Ruta de búsqueda inválida: «' + limpia + '». ' + str(error))
            if not existe:
                raise ValueError('La carpeta de búsqueda no existe en el proyecto: ' + limpia)
            if limpia not in limpias:
                limpias.append(limpia)
        return limpias

    def search_paths(self, name):
        """Carpetas donde TeX busca además de la del archivo principal, relativas al proyecto.
        Si el principal está en una subcarpeta y no se guardó ninguna, la raíz: un proyecto
        real guarda allí lo que el principal comparte (figuras, bibliografía, clase, estilos).
        Las que ya no existen se dejan fuera en vez de fallar."""
        config = self.get_config(name)
        rutas = [r for r in config.get('search_paths', []) if isinstance(r, str) and r]
        if not rutas and len(Path(config['main_file']).parts) > 1:
            rutas = ['.']
        store = self.store(name)
        vigentes = []
        for ruta in rutas:
            try:
                existe = ruta == '.' or store.path(ruta).is_dir()
            except ValueError:
                existe = False
            if existe and ruta not in vigentes:
                vigentes.append(ruta)
        return vigentes

    def list_dir(self, name, subpath=''):
        store = self.store(name)
        target = store.path(subpath) if subpath else store.root
        if not target.is_dir():
            raise FileNotFoundError('Carpeta no encontrada')
        result = []
        for item in sorted(target.iterdir(), key=lambda p: (p.is_file(), p.name.lower())):
            if item.name.startswith('.') or item.is_symlink() or item.name in SKIP_NAMES or item.suffix in GENERATED or item.name.endswith('.synctex.gz'):
                continue
            result.append(dict(type='dir' if item.is_dir() else 'file', name=item.name,
                               path=str(item.relative_to(store.root)), size=item.stat().st_size))
        return result

    def list_files(self, name):
        store = self.store(name)
        return [dict(name=p.name, path=str(p.relative_to(store.root)), size=p.stat().st_size) for p in store.files()]

    def list_entries(self, name):
        """Files first, then folders. Only the editor's tree asks for this:
        list_files() stays files-only for the CLI, MCP and the legacy interface."""
        store = self.store(name)
        entries = [dict(name=p.name, path=p.relative_to(store.root).as_posix(), size=p.stat().st_size, type='file') for p in store.files()]
        entries += [dict(name=p.name, path=p.relative_to(store.root).as_posix(), size=0, type='dir') for p in store.folders()]
        return entries

    def main_file(self, name):
        return self.get_config(name).get('main_file', 'main.tex')

    def _require_not_main(self, name, file_path):
        # Renaming or deleting it would leave the configuration pointing nowhere.
        main = self.main_file(name)
        if file_path == main:
            raise ValueError(main + ' es el archivo principal: no se renombra ni se elimina. Para compilar otro, usa «Usar como archivo principal» en ese archivo .tex.')

    def _require_main_outside(self, name, folder):
        main = self.main_file(name)
        folder = folder.rstrip('/')
        if main == folder or main.startswith(folder + '/'):
            raise ValueError('En esa carpeta está ' + main + ', el archivo principal. Cambia primero el archivo principal o mueve los demás archivos.')

    def _require_carpeta(self, name, folder):
        # Se comprueba antes que nada: lo que no es una carpeta da 404, no un aviso sobre el archivo principal.
        store = self.store(name)
        if not store.path(folder).is_dir():
            raise FileNotFoundError('Carpeta no encontrada')
        self._require_main_outside(name, folder)
        return store

    def read_file(self, name, file_path):
        return self.store(name).read(file_path)['content']

    def write_file(self, name, file_path, content, expected=None):
        return self.store(name).write(file_path, content, expected)

    def create_file(self, name, file_path):
        return self.store(name).write(file_path, '', expected='missing', reason='creación')

    def delete_file(self, name, file_path, expected=None):
        self._require_not_main(name, file_path)
        return self.store(name).delete(file_path, expected)

    def rename_file(self, name, file_path, new_path, expected=None):
        self._require_not_main(name, file_path)
        return self.store(name).move(file_path, new_path, expected)

    def create_folder(self, name, folder_path):
        return self.store(name).mkdir(folder_path)

    def delete_folder(self, name, folder_path, expected=None):
        return self._require_carpeta(name, folder_path).remove_tree(folder_path, expected)

    def move_folder(self, name, folder_path, new_path, expected=None):
        return self._require_carpeta(name, folder_path).move_tree(folder_path, new_path, expected)

    def _safe_path(self, name, file_path):
        return self.store(name).path(file_path)
