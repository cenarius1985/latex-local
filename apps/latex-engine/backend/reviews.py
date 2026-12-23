"""Ramas privadas de revisión. El repositorio del artículo nunca cambia de rama."""
import asyncio
import difflib
import json
import os
import re
import subprocess
import tempfile
import uuid
from datetime import datetime, timezone
from pathlib import Path
from collections import defaultdict

from compiler import compile_latex
from safety import SafeStore, ConflictError, TEXT_EXTENSIONS, atomic_write, digest

locks = defaultdict(asyncio.Lock)


def now():
    return datetime.now(timezone.utc).isoformat()


def checked_id(value):
    return str(uuid.UUID(str(value)))


def text_of(path, data):
    if Path(path).suffix.lower() not in TEXT_EXTENSIONS or data is None:
        return None
    try:
        return data.decode('utf-8') if len(data) <= 1024 * 1024 else None
    except UnicodeError:
        return None


def merge_text(base, official, proposed):
    if None in (base, official, proposed):
        return None
    with tempfile.TemporaryDirectory() as temp:
        files = [Path(temp) / key for key in ('oficial', 'base', 'propuesta')]
        for path, content in zip(files, (official, base, proposed)):
            path.write_bytes(content.encode())
        result = subprocess.run(['git', 'merge-file', '-p', *files], capture_output=True, timeout=15)
        return result.stdout.decode() if result.returncode == 0 else None


def pending_reviews(root, projects, user):
    """Una sola lectura por índice autorizado, sin abrir borradores ni ejecutar Git."""
    result = []
    for entry in projects:
        project = checked_id(entry['id'])
        path = root / '.reviews' / project / 'reviews.json'
        if not path.is_file():
            continue
        for item in json.loads(path.read_text())['items']:
            if item['status'] == 'pendiente' and item['user'] != user:
                result.append(dict(project=project, id=item['id'], title=item['title'], author=item['author']))
    return result


class Reviews:
    def __init__(self, manager, name, project):
        self.name = name
        self.project = checked_id(project)
        self.manager = manager
        self.official = manager.store(name)
        self.config = manager.get_config(name)
        self.pdf = Path(self.config['main_file']).with_suffix('.pdf').as_posix()
        self.root = manager.root / '.reviews' / self.project
        self.repo = self.root / 'history.git'
        self.index = self.root / 'reviews.json'
        self.state = json.loads(self.index.read_text()) if self.index.exists() else {'drafts': {}, 'items': []}

    def save(self):
        atomic_write(self.index, json.dumps(self.state, ensure_ascii=False).encode())

    def git(self, *args, data=None, cwd=None, index=None):
        env = dict(PATH=os.environ['PATH'], HOME=str(self.root), GIT_CONFIG_NOSYSTEM='1',
                   GIT_AUTHOR_NAME='LaTeX', GIT_AUTHOR_EMAIL='editor@localhost',
                   GIT_COMMITTER_NAME='LaTeX', GIT_COMMITTER_EMAIL='editor@localhost')
        if index:
            env['GIT_INDEX_FILE'] = str(index)
        result = subprocess.run(['git', '--git-dir=' + str(self.repo), *args], input=data,
                                capture_output=True, cwd=cwd or self.root, env=env, timeout=90)
        if result.returncode:
            raise ValueError('No se pudo preparar el historial privado de revisión.')
        return result.stdout

    def manifest(self, store):
        paths = sorted(p.relative_to(store.root).as_posix() for p in store.files())
        paths = [p for p in paths if p != self.pdf]
        if any('\n' in p or '\r' in p or '"' in p or '\\' in p for p in paths):
            raise ValueError('Nombre de archivo incompatible con las revisiones.')
        self.root.mkdir(parents=True, exist_ok=True)
        if not self.repo.exists():
            self.git('init', '--bare', '--initial-branch=main', str(self.repo))
        if not paths:
            return {}
        hashes = self.git('hash-object', '-w', '--no-filters', '--stdin-paths',
                          cwd=store.root, data=('\n'.join(paths) + '\n').encode()).decode().splitlines()
        if len(paths) != len(hashes):
            raise ConflictError('Cambió la lista de archivos durante la revisión.')
        return dict(zip(paths, hashes))

    def commit(self, manifest, message, parents=()):
        with tempfile.TemporaryDirectory(dir=self.root) as folder:
            index = Path(folder) / 'index'
            entries = ''.join(f'100644 {oid}\t{path}\0' for path, oid in manifest.items())
            self.git('update-index', '-z', '--index-info', data=entries.encode(), index=index)
            tree = self.git('write-tree', index=index).decode().strip()
        args = [a for parent in parents if parent for a in ('-p', parent)]
        return self.git('commit-tree', tree, *args, '-m', message).decode().strip()

    def files(self, commit):
        rows = self.git('ls-tree', '-rz', commit).decode().split('\0')
        return {r.split('\t', 1)[1]: r.split('\t', 1)[0].split()[2] for r in rows if r}

    def blob(self, oid):
        return self.git('cat-file', 'blob', oid) if oid else None

    def draft(self, user):
        user = checked_id(user)
        current = self.state['drafts'].get(user)
        if current:
            return SafeStore(self.root / current['folder'])
        with self.official.locked():
            manifest = self.manifest(self.official)
            base = self.commit(manifest, 'Versión inicial de trabajo', [self.state.get('head')])
            folder = str(uuid.uuid4())
            path = self.root / folder
            self.git('worktree', 'add', '--no-checkout', '-b', 'equipo/' + folder, str(path), base)
            store = SafeStore(path)
            for rel in manifest:
                store.write_bytes(rel, self.official.path(rel).read_bytes(), 'missing', 'inicio del borrador')
            if self.official.path(self.pdf).is_file():
                store.write_bytes(self.pdf, self.official.path(self.pdf).read_bytes(), 'missing', 'vista inicial')
            self.git('read-tree', base, index=self.repo / 'worktrees' / folder / 'index')
            if self.manifest(store) != manifest:
                raise ConflictError('La copia inicial no coincide con el original.')
            self.state['drafts'][user] = {'folder': folder, 'base': base}
            self.save()
            return store

    def submit(self, user, author, title):
        store = self.draft(user)
        draft = self.state['drafts'][user]
        with store.locked():
            files = self.manifest(store)
            if files == self.files(draft['base']):
                raise ValueError('Tu borrador no tiene cambios que enviar.')
            commit = self.commit(files, title, [draft.get('tip', draft['base'])])
            self.git('update-ref', 'refs/heads/equipo/' + draft['folder'], commit)
            draft['tip'] = commit
            for item in self.state['items']:
                if item['user'] == user and item['status'] == 'pendiente':
                    item['status'] = 'sustituida'
            review = dict(id=str(uuid.uuid4()), user=user, author=author, title=title, created=now(),
                          status='pendiente', base=draft['base'], tip=commit, comments=[])
            self.state['items'].insert(0, review)
            self.save()
            return review

    def find(self, key, user, reviewer):
        for item in self.state['items']:
            if item['id'] == key and (reviewer or item['user'] == user):
                return item
        raise ValueError('Revisión no disponible.')

    def compare(self, review):
        base, tip = self.files(review['base']), self.files(review['tip'])
        with self.official.locked():
            current = self.manifest(self.official)
        version = digest(json.dumps([current, self.config, review['tip']], sort_keys=True).encode())
        changes = []
        for rel in sorted(set(base) | set(tip)):
            a, b, c = base.get(rel), current.get(rel), tip.get(rel)
            if a == c or b == c:
                continue
            before, official, proposal = [text_of(rel, self.blob(oid)) for oid in (a, b, c)]
            conflict = b != a
            merged = merge_text(before, official, proposal) if conflict else proposal
            # Mostrar los fragmentos alterados y señalar cambios de cifras, sin decidir su valor.
            patch = ''.join(difflib.unified_diff((official or '').splitlines(True), (proposal or '').splitlines(True),
                                                fromfile='oficial', tofile='propuesta', n=2)) if max(
                                                    len(official or ''), len(proposal or '')) <= 150000 else ''
            numbers = (rel.endswith('.tex') and proposal is not None and official is not None
                       and re.findall(r'\d+(?:[.,]\d+)?', official) != re.findall(r'\d+(?:[.,]\d+)?', proposal))
            changes.append(dict(path=rel, base=before, official=official, proposed=proposal, patch=patch, numbers=numbers,
                                merged=merged, conflict=conflict and merged is None,
                                deleted=c is None, added=a is None, binary=all(x is None for x in (before, official, proposal))))
        return current, dict(version=version, changes=changes)

    def prepare(self, review, data):
        current, diff = self.compare(review)
        if data.get('version') != diff['version']:
            raise ConflictError('La versión oficial cambió. Vuelve a abrir la comparación.')
        if not diff['changes']:
            raise ValueError('La versión oficial ya contiene estos cambios.')
        tip = self.files(review['tip'])
        result = current.copy()
        for change in diff['changes']:
            path = change['path']
            resolution = data.get('resolutions', {}).get(path, {})
            choice = resolution.get('choice')
            if change['numbers'] and not resolution.get('checked'):
                raise ConflictError('Confirma la revisión de cifras en ' + path)
            if choice == 'official':
                continue
            if choice == 'manual' and not change['binary']:
                content = resolution.get('text')
                if not isinstance(content, str) or re.search(r'^(?:<<<<<<<|=======|>>>>>>>)', content, re.M):
                    raise ValueError('Revisa los marcadores de conflicto en ' + path)
                result[path] = self.git('hash-object', '-w', '--stdin', data=content.encode()).decode().strip()
            elif choice == 'proposed' or not change['conflict']:
                if path not in tip:
                    result.pop(path, None)
                elif choice != 'proposed' and change['merged'] is not None:
                    result[path] = self.git('hash-object', '-w', '--stdin', data=change['merged'].encode()).decode().strip()
                else:
                    result[path] = tip[path]
            else:
                raise ConflictError('Falta resolver ' + path)
        if result == current:
            raise ValueError('Sin cambios para integrar. Puedes rechazar la propuesta.')
        return current, result

    def materialize(self, path, result):
        path.mkdir()
        store = SafeStore(path)
        for rel, oid in result.items():
            store.write_bytes(rel, self.blob(oid), 'missing', 'prueba de integración')

    async def preview(self, review, data, user):
        current, result = await asyncio.to_thread(self.prepare, review, data)
        folder = self.root / 'preview' / str(uuid.uuid4())
        folder.parent.mkdir(exist_ok=True)
        try:
            await asyncio.to_thread(self.materialize, folder, result)
            cfg = self.config
            built = await compile_latex(folder, cfg['main_file'], cfg['engine'], 'final',
                                        cfg['passes'], self.manager.search_paths(self.name))
            if not built.success or not (folder / self.pdf).is_file():
                raise ValueError('La integración no compila. ' + built.log[-1000:])
            pdf = await asyncio.to_thread((folder / self.pdf).read_bytes)
            token = str(uuid.uuid4())
            atomic_write(self.root / 'pdfs' / (token + '.pdf'), pdf)
            review['preview'] = dict(token=token, version=data['version'], reviewer=user,
                                     result=result, pdf=digest(pdf))
            self.save()
            return dict(token=token, warnings=built.diagnostics[:30])
        finally:
            # Únicamente la zona temporal de compilación creada en esta llamada.
            import shutil
            if folder.is_dir():
                await asyncio.to_thread(shutil.rmtree, folder)

    def approve(self, review, data, user, author):
        preview = review.get('preview')
        if not preview or preview['token'] != data.get('token') or preview['reviewer'] != user:
            raise ConflictError('Compila y revisa la integración antes de aprobar.')
        current, diff = self.compare(review)
        if diff['version'] != preview['version']:
            raise ConflictError('El documento cambió. Vuelve a comparar y compilar.')
        pdf = (self.root / 'pdfs' / (preview['token'] + '.pdf')).read_bytes()
        if digest(pdf) != preview['pdf']:
            raise ConflictError('No se pudo verificar el PDF de la revisión.')
        result = preview['result']
        store = self.official
        draft = None if review.get('revert') else self.draft(review['user'])
        before = self.commit(current, 'Antes de integrar', [self.state.get('head')])
        head = self.commit(result, 'Aprobado por ' + author + ': ' + review['title'], [before, review['tip']])
        changes = {p: self.blob(result.get(p)) for p in set(current) | set(result) if current.get(p) != result.get(p)}
        changes[self.pdf] = pdf
        from contextlib import nullcontext
        with (draft.locked() if draft else nullcontext()), store.locked():
            if draft and self.manifest(draft) != self.files(review['tip']):
                raise ConflictError('El autor siguió editando. Debe enviar una nueva propuesta.')
            if self.manifest(store) != current or self.manager.get_config(self.name) != self.config:
                raise ConflictError('El documento cambió durante la revisión.')
            def finish():
                self.git('update-ref', 'refs/heads/main', head)
                review.update(status='aprobada', decided=now(), by=author, approver=user, before=before, head=head)
                review.pop('preview', None)
                self.state['head'] = head
                # La rama antigua se conserva. La siguiente edición partirá de la versión aprobada.
                if draft:
                    del self.state['drafts'][review['user']]
                self.save()
            store.apply_review_locked(changes, 'aprobación ' + review['id'], finish)
        return dict(ok=True)

    def revert(self, item, user, author):
        if item.get('head') != self.state.get('head') or item['status'] != 'aprobada':
            raise ConflictError('Solo se puede revertir la última integración vigente.')
        # Revertir también pasa por comparación, compilación y aprobación.
        inverse = dict(id=str(uuid.uuid4()), user=item['user'], author=author, title='Revertir ' + item['title'],
                       status='pendiente', base=item['head'], tip=item['before'], created=now(),
                       comments=[], revert=item['id'])
        self.state['items'].insert(0, inverse)
        self.save()
        return inverse

    async def action(self, body):
        user = checked_id(body['user'])
        author = body['author']
        reviewer = body['role'] in ('dueno', 'revisor')
        action = body['action']
        items = self.state['items']
        if action == 'list':
            return dict(items=[{k: v for k, v in item.items() if k != 'preview'}
                               for item in items if reviewer or item['user'] == user])
        if action == 'submit' and body['role'] in ('miembro', 'revisor'):
            return await asyncio.to_thread(self.submit, user, author, body['title'])
        item = self.find(body.get('id'), user, reviewer)
        if action == 'comment':
            item['comments'].append(dict(author=author, text=body['text'], created=now(),
                                         path=body.get('path', ''), line=body.get('line')))
            self.save()
            return dict(ok=True)
        if action == 'image':
            if not reviewer:
                raise ValueError('Solo revisores.')
            rel = body['path']
            if Path(rel).suffix.lower() not in ('.jpg', '.jpeg', '.png', '.webp'):
                raise ValueError('Formato no admitido.')
            oid = self.files(item['tip']).get(rel)
            if not oid:
                raise ValueError('La propuesta no incluye la imagen.')
            return await asyncio.to_thread(self.blob, oid)
        if action == 'compare':
            return (await asyncio.to_thread(self.compare, item))[1]
        if not reviewer or item['user'] == user:
            raise ValueError('Un revisor distinto del autor debe decidir.')
        if action == 'revert' and body['role'] == 'dueno':
            return self.revert(item, user, author)
        if item['status'] != 'pendiente':
            raise ConflictError('Esta propuesta ya no está pendiente.')
        if action in ('reject', 'return'):
            item.update(status='rechazada' if action == 'reject' else 'correcciones',
                        by=author, decided=now(), reason=body['text'])
            self.save()
            return dict(ok=True)
        if action == 'preview':
            return await self.preview(item, body, user)
        if action == 'approve':
            return await asyncio.to_thread(self.approve, item, body, user, author)
        raise ValueError('Acción no admitida.')
