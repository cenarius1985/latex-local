"""Cambios de rama MCP con revisión optimista. El índice temporal nunca toca el árbol activo."""
import os
import re
import subprocess
import tempfile
from pathlib import Path


def git(root, *args, index=None, data=None, codes=(0,)):
    env = dict(os.environ, GIT_TERMINAL_PROMPT='0')
    if index:
        env['GIT_INDEX_FILE'] = str(index)
    r = subprocess.run(['git', *args], cwd=root, input=data, env=env,
                       capture_output=True, timeout=90)
    if r.returncode not in codes:
        raise ValueError('Git no pudo realizar la operación.')
    return r.stdout.decode('utf-8')


def validate(root, tree):
    for entry in git(root, 'ls-tree', '-rz', tree).split('\0'):
        if not entry:
            continue
        info, path = entry.split('\t', 1)
        if (not info.startswith(('100644 ', '100755 ')) or '\\' in path or
                any(x.startswith('.') for x in path.split('/')) and path != '.gitignore'):
            raise ValueError('Entrada Git no admitida.')
    if git(root, 'diff', '--name-only', 'HEAD', tree, '--', 'config.json', '.gitignore').strip():
        raise ValueError('Revisa los cambios de configuración desde el editor.')


def merge(root, head, target, choices):
    # merge-tree genera objetos y deja intactos el índice y el directorio activo.
    raw = git(root, 'merge-tree', '--write-tree', '--name-only', '-z', head, target, codes=(0, 1))
    tree, *parts = raw.split('\0')
    conflicts = parts[:parts.index('')] if '' in parts else parts
    if not re.fullmatch('[a-f0-9]{40}', tree):
        raise ValueError('No se pudo calcular la fusión.')
    validate(root, tree)
    if conflicts:
        versions = {}
        for path in conflicts:
            if not path or any(part.startswith('.') for part in path.split('/')) or ':' in path:
                raise ValueError('Conflicto no admitido.')
            versions[path] = {}
            for label, ref in [('official', head), ('proposed', target), ('merged', tree)]:
                record = git(root, 'ls-tree', '-z', ref, '--', ':(literal)' + path)
                if not record:
                    versions[path][label] = None
                    continue
                mode, kind, oid = record.split('\t', 1)[0].split()
                if kind != 'blob' or mode != '100644':
                    raise ValueError('Conflicto de tipo de archivo.')
                content = None
                if int(git(root, 'cat-file', '-s', oid)) <= 100000:
                    try:
                        value = git(root, 'cat-file', 'blob', oid)
                        if '\0' not in value:
                            content = value
                    except UnicodeError:
                        pass
                versions[path][label] = dict(oid=oid, text=content)
        if not isinstance(choices, dict) or set(choices) != set(versions):
            return dict(conflicts=versions, head=head, target=target)
        with tempfile.TemporaryDirectory() as tmp:
            index = Path(tmp) / 'index'
            git(root, 'read-tree', tree, index=index)
            for path, versions_for_path in versions.items():
                resolution = choices[path]
                choice = resolution.get('choice')
                if choice in ('official', 'proposed'):
                    selected = versions_for_path[choice]
                    if selected is None:
                        git(root, 'update-index', '--force-remove', '--', path, index=index)
                        continue
                    oid = selected['oid']
                elif choice == 'manual':
                    value = resolution.get('text')
                    if (not isinstance(value, str) or re.search(r'^(<<<<<<<|=======|>>>>>>>)', value, re.M)
                            or not path.lower().endswith(('.tex', '.bib', '.md', '.txt', '.csv', '.sty', '.cls', '.json'))):
                        raise ValueError('Resolución no válida.')
                    oid = git(root, 'hash-object', '-w', '--stdin', data=value.encode()).strip()
                else:
                    raise ValueError('Selecciona una resolución.')
                git(root, 'update-index', '--add', '--cacheinfo', '100644', oid, path, index=index)
            tree = git(root, 'write-tree', index=index).strip()
    validate(root, tree)
    return git(root, 'commit-tree', tree, '-p', head, '-p', target, '-m', 'Merge reviewed in MCP').strip()


def apply(store, data):
    root = store.root
    action = data.get('action')
    name = data.get('rama')
    if (not isinstance(name, str) or not re.fullmatch(r'[A-Za-z0-9_][A-Za-z0-9_./-]{0,159}', name)
            or name == 'HEAD' or action not in ('git_branch', 'git_switch', 'git_pull', 'git_merge')):
        raise ValueError('Solicitud Git no válida.')
    if not (root / '.git').is_dir() or (root / '.git').is_symlink():
        raise ValueError('Repositorio no disponible.')
    git(root, 'check-ref-format', '--branch', name)
    checkpoint = getattr(store, 'checkpoint', None) or store.snapshot
    before = checkpoint('MCP ' + action, True)
    with store.locked():
        current = git(root, 'symbolic-ref', '--short', 'HEAD').strip()
        head = git(root, 'rev-parse', '--verify', 'HEAD').strip()
        if action == 'git_branch':
            git(root, 'checkout', '-b', name)
        else:
            if git(root, 'status', '--porcelain').strip():
                raise ValueError('Guarda los cambios en un commit antes de continuar.')
            remote = action == 'git_pull'
            ref = ('refs/remotes/origin/' if remote else 'refs/heads/') + name
            target = git(root, 'rev-parse', '--verify', ref).strip()
            validate(root, target)
            if action == 'git_switch':
                git(root, 'switch', '--no-guess', name)
            else:
                if remote:
                    if current != name or target != data.get('commit'):
                        raise ValueError('La rama cambió durante la descarga.')
                else:
                    if head != data.get('head') or target != data.get('target') or head == target:
                        raise ValueError('Vuelve a comprobar ambas ramas.')
                    target = merge(root, head, target, data.get('resolutions'))
                    if isinstance(target, dict):
                        return target
                if git(root, 'rev-parse', 'HEAD').strip() != head or git(root, 'symbolic-ref', '--short', 'HEAD').strip() != current:
                    raise ValueError('La rama cambió.')
                git(root, 'merge', '--ff-only', '--no-autostash', target)
        commit = git(root, 'rev-parse', 'HEAD').strip()
    after = checkpoint('MCP ' + action, True)
    return dict(ok=True, commit=commit, before=before['id'], after=after['id'])
