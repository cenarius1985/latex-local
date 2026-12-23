import base64
import sys
import uuid
from pathlib import Path

from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).parent.parent / 'backend'))
import main
from projects import ProjectManager


def test_images_in_markdown_draft(tmp_path, monkeypatch):
    root = tmp_path / 'demo'
    root.mkdir()
    (root / 'main.tex').write_text('Original')
    monkeypatch.setattr(main, 'project_manager', ProjectManager(tmp_path))
    token = str(uuid.uuid4())
    monkeypatch.setattr(main, 'ENGINE_TOKEN', token)
    owner = {'authorization': 'Bearer ' + token}
    draft = dict(owner, **{'x-draft-user': str(uuid.uuid4()), 'x-draft-project': str(uuid.uuid4())})
    image = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=')
    path = 'imagenes/figura.png'
    base = '/api/projects/demo/'
    with TestClient(main.app) as client:
        files = {'file': ('figura.png', image, 'image/png')}
        result = client.post(base + 'assets', params={'path': path}, files=files, headers=draft)
        assert result.status_code == 200 and result.json()['backup']
        assert client.post(base + 'assets', params={'path': path}, files=files, headers=draft).status_code == 409
        assert client.get(base + 'raw/' + path, headers=draft).content == image
        assert client.get(base + 'raw/' + path, headers=owner).status_code == 404
        note = '![Figura](../imagenes/figura.png "80% · centro")'
        saved = client.put(base + 'files/notas/acta.md', headers=draft,
                           json={'content': note, 'revision': 'missing'})
        assert saved.status_code == 200
        assert client.get(base + 'files/notas/acta.md', headers=draft).json()['content'] == note
        assert not (root / 'notas/acta.md').exists()
