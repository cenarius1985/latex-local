"""Read-only metadata for completion. No catalog, document bodies or shared cache."""
from pathlib import Path
import re

from references import DECLARATION, _resolver, parse_bib, source_graph

_LITERAL = re.compile(
    r'\\begin\{(verbatim\*?|Verbatim|lstlisting|minted|comment)\}.*?(?:\\end\{\1\}|\Z)'
    r'|\\verb\*?([^a-zA-Z\s]).*?(?:\2|\n|\Z)|\\\\|\\%|%[^\n]*', re.S)
_TOKEN = re.compile(
    r'\\(begin|end|chapter|(?:sub)*section|caption|label|bibitem)\*?\s*'
    r'(?:\[[^]]*\]\s*)?\{((?:[^{}]|\{[^{}]*\})*)\}')
_TYPES = {'figure': 'figure', 'table': 'table', 'equation': 'equation',
          'align': 'equation', 'gather': 'equation', 'multline': 'equation',
          'subfigure': 'figure', 'subtable': 'table', 'alignat': 'equation'}


def brief(value, size=180):
    return ' '.join(value.replace('{', '').replace('}', '').split())[:size]


def tex_rows(path, text):
    sections = ('label', '')
    environments = []
    line, prev = 1, 0
    for m in _TOKEN.finditer(text):
        line += text.count('\n', prev, m.start())
        prev = m.start()
        command, value = m[1], m[2].strip()
        if command == 'begin':
            environments.append([value, _TYPES.get(value.rstrip('*')), ''])
        elif command == 'end':
            if environments and environments[-1][0] == value:
                environments.pop()
        elif command == 'caption':
            for env in reversed(environments):
                if env[1]:
                    env[2] = brief(value)
                    break
        elif command in ('label', 'bibitem'):
            if not value or re.search(r'[\\#{}\s,]', value):
                continue
            kind, title = next(((env[1], env[2]) for env in reversed(environments) if env[1]), sections)
            if command == 'bibitem':
                kind, title = 'cite', ''
            yield dict(key=value, kind=kind, title=title, path=path, line=line)
        else:
            sections = ('chapter' if command == 'chapter' else 'section', brief(value))


def suggestions(store, main, search_paths=()):
    revisions, rows, issues, bibs = {}, [], set(), set()
    roots = [Path(main).parent, *map(Path, search_paths)]

    def load(path):
        doc = store.read(path)
        revisions[path] = doc['revision']
        return doc['content']

    def tex(path):
        if Path(path).suffix.lower() not in ('.tex', '.ltx'):
            issues.add(path)
            return ''
        try:
            text = load(path)
        except (OSError, ValueError):
            issues.add(path)
            return ''
        masked = _LITERAL.sub(lambda m: '\n' * m[0].count('\n') + ' ', text)
        return masked.split(r'\end{document}', 1)[0]

    sources = source_graph(store, main, search_paths, reader=tex, issues=issues)
    for path, text in sources.items():
        rows.extend(tex_rows(path, text))
        for declaration in DECLARATION.finditer(text):
            for raw in declaration[1].split(','):
                try:
                    name = Path(raw.strip())
                    if not name.suffix:
                        name = name.with_suffix('.bib')
                    if name.suffix.lower() != '.bib':
                        raise ValueError()
                    rel = _resolver(store, name, roots)
                    rel = store.path(rel).relative_to(store.root).as_posix()
                    if rel in bibs:
                        continue
                    bibs.add(rel)
                    content = load(rel)
                    line, prev = 1, 0
                    for entry in parse_bib(content):
                        line += content.count('\n', prev, entry['start'])
                        prev = entry['start']
                        fields = entry['fields']
                        rows.append(dict(key=entry['key'], path=rel, kind='cite', line=line,
                                         **{k: brief(fields.get(k, ''), 420 if k == 'author' else 180)
                                            for k in ('author', 'year', 'title', 'doi')}))
                except (OSError, ValueError):
                    issues.add(path)
    return dict(main=main, revisions=revisions, rows=rows, issues=sorted(issues), bibs=sorted(bibs))
