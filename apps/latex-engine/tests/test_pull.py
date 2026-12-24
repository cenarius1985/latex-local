import subprocess

import pytest

from git_ops import traer_cambios
from safety import ConflictError, SafeStore


def test_pull_protegido(tmp_path):
    def git(*args):
        return subprocess.check_output(['git', '-C', str(tmp_path), *args], text=True).strip()

    git('init', '-b', 'main')
    git('config', 'user.email', 'test@example.org')
    git('config', 'user.name', 'Test')
    archivo = tmp_path / 'paper.tex'
    archivo.write_text('original')
    git('add', 'paper.tex')
    git('commit', '-m', 'base')
    git('switch', '-c', 'nuevo')
    archivo.write_text('actualizado')
    git('commit', '-am', 'remoto')
    destino = git('rev-parse', 'HEAD')
    git('update-ref', 'refs/remotes/origin/main', destino)
    git('switch', 'main')
    store = SafeStore(tmp_path)
    for rama, commit in [('otra', destino), ('main', '0' * 40)]:
        with pytest.raises(ConflictError):
            traer_cambios(store, rama, commit)
    archivo.write_text('edicion local')
    with pytest.raises(ConflictError):
        traer_cambios(store, 'main', destino)
    assert archivo.read_text() == 'edicion local'
    archivo.write_text('original')
    assert traer_cambios(store, 'main', destino)['ok']
    assert archivo.read_text() == 'actualizado'
    assert git('rev-parse', 'HEAD') == destino
    git('switch', '-c', 'otra', 'HEAD~1')
    archivo.write_text('divergente')
    git('commit', '-am', 'divergente')
    git('update-ref', 'refs/remotes/origin/otra', destino)
    with pytest.raises(ConflictError):
        traer_cambios(store, 'otra', destino)
    assert archivo.read_text() == 'divergente'
