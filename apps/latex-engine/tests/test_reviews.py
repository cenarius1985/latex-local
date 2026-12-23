import asyncio
from pathlib import Path
import sys
import uuid

import pytest
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
from projects import ProjectManager
from reviews import Reviews
from safety import ConflictError

SOURCE = r"""\documentclass{article}
\begin{document}
Original
\end{document}
"""


def example(tmp_path):
    (tmp_path / 'demo').mkdir()
    (tmp_path / 'demo' / 'main.tex').write_text(SOURCE)
    return Reviews(ProjectManager(tmp_path), 'demo', str(uuid.uuid4()))


def test_isolation_merge(tmp_path):
    space = example(tmp_path)
    user, owner = str(uuid.uuid4()), str(uuid.uuid4())
    draft = space.draft(user)
    draft.write('main.tex', SOURCE.replace('Original', 'Propuesta'))
    assert space.official.read('main.tex')['content'] == SOURCE
    item = space.submit(user, 'Autor', 'Cambios')
    space.official.write('main.tex', SOURCE.replace('Original', 'Oficial'))
    diff = space.compare(item)[1]
    assert diff['changes'][0]['conflict']
    data = dict(version=diff['version'], id=item['id'], action='approve',
                user=user, role='revisor', author='Autor')
    with pytest.raises(ValueError):
        asyncio.run(space.action(data))
    with pytest.raises(ConflictError):
        space.prepare(item, data)
    data['resolutions'] = {'main.tex': dict(choice='manual', text=SOURCE.replace('Original', 'Ambos'))}
    preview = asyncio.run(space.preview(item, data, owner))
    space.approve(item, preview, owner, 'Editor')
    assert 'Ambos' in space.official.read('main.tex')['content']
    assert space.official.path('main.pdf').exists()
    assert 'Ambos' in space.draft(user).read('main.tex')['content']
    assert item['status'] == 'aprobada'


def test_stale_and_rollback(tmp_path):
    space = example(tmp_path)
    user = str(uuid.uuid4())
    draft = space.draft(user)
    draft.write('main.tex', SOURCE + '%change')
    item = space.submit(user, 'Autor', 'Comentario')
    diff = space.compare(item)[1]
    space.official.write('new.tex', 'new')
    with pytest.raises(ConflictError):
        space.prepare(item, diff)
    with space.official.locked(), pytest.raises(RuntimeError):
        def fail():
            raise RuntimeError()
        space.official.apply_review_locked({'main.tex': b'x', 'new.tex': None}, 'test', fail)
    assert space.official.read('main.tex')['content'] == SOURCE
    assert space.official.read('new.tex')['content'] == 'new'


def test_private_engine_routes(tmp_path, monkeypatch):
    import main
    from fastapi.testclient import TestClient
    space = example(tmp_path)
    monkeypatch.setattr(main, 'project_manager', space.manager)
    monkeypatch.setattr(main, 'ENGINE_TOKEN', 'test')
    user = str(uuid.uuid4())
    auth = {'authorization': 'Bearer test'}
    personal = {**auth, 'x-draft-user': user, 'x-draft-project': space.project}
    url = '/api/projects/demo/files/main.tex'
    with TestClient(main.app) as client:
        original = client.get(url, headers=personal).json()
        assert original['content'] == SOURCE
        res = client.put(url, headers=personal, json={**original, 'content': SOURCE + '%draft'})
        assert res.status_code == 200
        assert client.get(url, headers=auth).json()['content'] == SOURCE
        assert client.get(url, headers=personal).json()['content'] == SOURCE + '%draft'
        other = {**personal, 'x-draft-user': str(uuid.uuid4())}
        assert client.get(url, headers=other).json()['content'] == SOURCE
        res = client.post('/api/projects/demo/compile/stream', headers=personal, json={})
        assert '"success": true' in res.text
        assert not (space.official.root / 'main.pdf').exists()
        assert client.get('/api/projects/demo/pdf', headers=personal).status_code == 200
        data = dict(project=space.project, user=user, role='miembro', author='Author', title='Title', action='submit')
        assert client.post('/internal/reviews/demo', headers=auth, json=data).status_code == 200
        assert client.post('/internal/reviews/demo', json=data).status_code == 401


def test_nonoverlapping_changes_and_bad_tex(tmp_path):
    space = example(tmp_path)
    user, owner = str(uuid.uuid4()), str(uuid.uuid4())
    draft = space.draft(user)
    draft.write('main.tex', SOURCE + '% draft')
    space.official.write('main.tex', '% official\n' + SOURCE)
    item = space.submit(user, 'Autor', 'Comentario')
    diff = space.compare(item)[1]
    assert diff['changes'][0]['merged'] == '% official\n' + SOURCE + '% draft'
    draft.write('main.tex', r'\invalid')
    item = space.submit(user, 'Autor', 'Error')
    data = space.compare(item)[1]
    data['resolutions'] = {'main.tex': {'choice': 'proposed'}}
    with pytest.raises(ValueError, match='no compila'):
        asyncio.run(space.preview(item, data, owner))
    assert space.official.read('main.tex')['content'] == '% official\n' + SOURCE


def test_revision_numbers_and_revert(tmp_path):
    space = example(tmp_path)
    user, owner = str(uuid.uuid4()), str(uuid.uuid4())
    space.official.write('main.tex', SOURCE.replace('Original', '10'))
    draft = space.draft(user)
    draft.write('main.tex', SOURCE.replace('Original', '15'))
    item = space.submit(user, 'User', 'Result')
    data = space.compare(item)[1]
    with pytest.raises(ConflictError):
        space.prepare(item, data)
    data['resolutions'] = {'main.tex': {'choice': 'proposed', 'checked': True}}
    preview = asyncio.run(space.preview(item, data, owner))
    with pytest.raises(ConflictError):
        space.approve(item, preview, str(uuid.uuid4()), 'other')
    space.approve(item, preview, owner, 'Owner')
    inverse = space.revert(item, owner, 'Owner')
    undo = space.compare(inverse)[1]
    undo['resolutions'] = data['resolutions']
    check = asyncio.run(space.preview(inverse, undo, owner))
    space.approve(inverse, check, owner, 'Owner')
    assert space.official.read('main.tex')['content'] == SOURCE.replace('Original', '10')


def test_changed_draft_requires_resubmission(tmp_path):
    space = example(tmp_path)
    user, owner = str(uuid.uuid4()), str(uuid.uuid4())
    draft = space.draft(user)
    draft.write('main.tex', SOURCE + '%first')
    item = space.submit(user, 'User', 'First')
    data = space.compare(item)[1]
    preview = asyncio.run(space.preview(item, data, owner))
    draft.write('main.tex', SOURCE + '%second')
    with pytest.raises(ConflictError):
        space.approve(item, preview, owner, 'Owner')
    assert space.official.read('main.tex')['content'] == SOURCE
    space.submit(user, 'User', 'Second')
    assert item['status'] == 'sustituida'


def test_pending_review_notifications(tmp_path):
    from reviews import pending_reviews
    space = example(tmp_path)
    writer, reviewer = str(uuid.uuid4()), str(uuid.uuid4())
    projects = [dict(id=space.project)]
    space.root.mkdir(parents=True, exist_ok=True)
    space.state['items'] = [dict(id='a', status='pendiente', title='Texto', user=writer, author='Ana'),
                            dict(id='b', status='aprobada', user=writer)]
    space.save()
    assert pending_reviews(tmp_path, projects, reviewer) == [
        dict(project=space.project, id='a', title='Texto', author='Ana')]
    assert pending_reviews(tmp_path, projects, writer) == []
    assert pending_reviews(tmp_path, [], reviewer) == []
