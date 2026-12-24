from uuid import uuid4
from fastapi.testclient import TestClient
from projects import ProjectManager
from safety import digest
import main


def test_mcp_assets(tmp_path, monkeypatch):
    monkeypatch.setattr(main, 'ENGINE_TOKEN', 'test')
    monkeypatch.setattr(main, 'PROJECTS_DIR', tmp_path)
    monkeypatch.setattr(main, 'project_manager', ProjectManager(tmp_path))
    headers = {'Authorization': 'Bearer test'}
    root = tmp_path / 'paper'

    root.mkdir(parents=True)
    (root / 'main.tex').write_text('main')
    client = TestClient(main.app, headers=headers)
    base = '/api/projects/paper/'
    path = 'figures/image.png'
    assert client.post(base+'folders', json={'path': 'figures'}).is_success

    def put(data, version, extra=None):
        return client.post(base+'assets', params={'path': path, 'revision': version},
                           files={'file': ('image.png', data)}, headers=extra or {})

    assert put(b'first', 'missing').is_success
    assert put(b'wrong', 'missing').status_code == 409
    assert put(b'second', digest(b'first')).is_success
    draft = {'x-draft-user': str(uuid4()), 'x-draft-project': str(uuid4())}
    assert put(b'personal', digest(b'second'), draft).is_success
    assert (root / path).read_bytes() == b'second'
    assert client.delete(base+'files/'+path, params={'revision': digest(b'first')}).status_code == 409
    response = client.delete(base+'files/'+path, params={'revision': digest(b'second')})
    assert response.json()['backup'] and not (root / path).exists()
    for content in [b'first', b'second']:
        assert (root / '.latex-local' / 'blobs' / digest(content)).read_bytes() == content
    assert not client.delete(base+'files/main.tex', params={'revision': digest(b'main')}).is_success
    assert (root / 'main.tex').read_text() == 'main'

    # El motor real protege el repositorio oficial y toma respaldos.
    assert client.post(base+'git/activar', json={'nombre':'Test','correo':'test@example.invalid'}).is_success
    from mcp_git import git
    git(root, 'add', 'main.tex', '.gitignore')
    git(root, '-c', 'commit.gpgsign=false', 'commit', '-m', 'initial')
    action = {'action':'git_branch','rama':'draft'}
    assert not client.post(base+'git/mcp', json=action, headers=draft).is_success
    assert git(root, 'branch', '--show-current').strip() == 'main'
    result = client.post(base+'git/mcp', json=action)
    assert result.is_success, result.text
    assert result.json()['before'] and result.json()['after']
    assert git(root, 'branch', '--show-current').strip() == 'draft'
