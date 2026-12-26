import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
from suggestions import suggestions
from safety import SafeStore


def test_graph(tmp_path):
    store = SafeStore(tmp_path)
    store.write('main.tex', r"""\input{chap}
\bibliography{a,b,missing}
\addbibresource{c.bib}
\input{\unknown}
\input{../escape}
\verb|\label{bad}|
\begin{minted}{tex}\label{code}\end{minted}
% \label{hidden}
\bibitem[Note]{Manual}
\end{document}\label{tail}""")
    store.write('chap.tex', r"""\input{main}
\begin{figure}\caption{Plot}\label{image}\end{figure}
\begin{equation}\label{eq:1}\end{equation}""")
    store.write('a.bib', '@article{A, author={García},year={2024},title={Foo},doi={10.1234/abc}}')
    store.write('b.bib', '@misc{A,title="Other"}')
    store.write('c.bib', '@misc{C,title={Three}}')
    store.write('extra.bib', '@misc{Unlinked,title={No}}')
    result = suggestions(store, 'main.tex')
    assert result['issues'] == ['main.tex']
    rows = result['rows']
    assert sorted(r['key'] for r in rows) == ['A','A','C','Manual','eq:1','image']
    assert next(r for r in rows if r['key']=='image')['title']=='Plot'
    assert next(r for r in rows if r['key']=='eq:1')['kind']=='equation'
    assert next(r for r in rows if r['path']=='a.bib')['author']=='García'
    assert str(tmp_path) not in str(result)


def test_private_stores_and_revisions(tmp_path):
    for name in ['owner','draft','other']:
        root = tmp_path/name
        root.mkdir()
        store = SafeStore(root)
        store.write('paper.tex',r'\section{'+name+r'}\label{common}\bibliography{broken}')
        store.write('broken.bib','@article{A,')
        result = suggestions(store, 'paper.tex')
        assert result['issues'] and result['rows'][0]['title'] == name
        store.write('paper.tex',r'\label{new}',result['revisions']['paper.tex'])
        assert [r['key'] for r in suggestions(store,'paper.tex')['rows']] == ['new']


def test_http_and_compile(tmp_path, monkeypatch):
    import subprocess
    import shutil
    import main
    import pytest
    from projects import ProjectManager
    from fastapi.testclient import TestClient

    pm = ProjectManager(tmp_path/'registry')
    monkeypatch.setattr(main, 'project_manager', pm)
    with TestClient(main.app) as client:
        for tool in ('bibtex','biber'):
            pm.create_project(tool)
            store = pm.store(tool)
            pre = r'\usepackage[backend=biber]{biblatex}\addbibresource{refs.bib}' if tool=='biber' else ''
            post = r'\printbibliography' if pre else r'\bibliographystyle{plain}\bibliography{refs}'
            template = (r'\documentclass{article}' + pre + r'\begin{document}\section{Test}\label{sec:test}'
                        r'\ref{REF}\cite{KEY}' + post + r'\end{document}')
            store.write('main.tex',template)
            store.write('refs.bib','@misc{Example,author={A. Author},title={'+tool+'},year={2024}}')
            result = client.get('/api/projects/'+tool+'/references/suggestions')
            assert result.status_code == 200
            data = result.json()
            label, cite = data['rows']
            assert cite['title']==tool and label['key']=='sec:test'
            if not shutil.which(tool) or not shutil.which('pdflatex'):
                pytest.skip('TeX missing')
            store.write('main.tex',template.replace('REF',label['key']).replace('KEY',cite['key']),
                        data['revisions']['main.tex'])
            latex = ['pdflatex','-halt-on-error','-interaction=batchmode','-no-shell-escape','main.tex']
            for command in (latex,[tool,'main'],latex,latex):
                subprocess.run(command,cwd=store.root,timeout=45,check=True,capture_output=True)
            assert 'undefined' not in (store.root/'main.log').read_text(errors='replace').lower()


def test_http_draft_isolation(tmp_path, monkeypatch):
    import uuid
    import main
    from fastapi.testclient import TestClient
    from projects import ProjectManager
    from reviews import Reviews

    pm = ProjectManager(tmp_path/'registry')
    pm.create_project('demo')
    pm.store('demo').write('main.tex',r'\section{Official}\label{shared}')
    project = str(uuid.uuid4())
    user = str(uuid.uuid4())
    Reviews(pm,'demo',project).draft(user).write('main.tex', r'\section{Private}\label{shared}')
    monkeypatch.setattr(main,'project_manager',pm)
    monkeypatch.setattr(main,'ENGINE_TOKEN','test')
    auth = {'authorization':'Bearer test'}
    private = {**auth,'x-draft-user':user,'x-draft-project':project}
    other = {**private,'x-draft-user':str(uuid.uuid4())}
    url = '/api/projects/demo/references/suggestions'
    with TestClient(main.app) as client:
        assert client.get(url).status_code == 401
        for headers, title in [(private,'Private'),(auth,'Official'),(other,'Official')]:
            response = client.get(url,headers=headers)
            assert response.status_code == 200
            assert [r['title'] for r in response.json()['rows']] == [title]
