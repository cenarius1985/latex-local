"""Pruebas Git sobre repositorios temporales, sin red ni credenciales."""
from contextlib import nullcontext
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
import mcp_git


class GitMcpTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.git('init', '-b', 'main')
        self.git('config', 'user.name', 'Test')
        self.git('config', 'user.email', 'test@example.invalid')
        self.git('config', 'commit.gpgsign', 'false')
        self.file = self.root / 'main.tex'
        self.write('base')

    def git(self, *args):
        return mcp_git.git(self.root, *args).strip()

    def write(self, value):
        self.file.write_text(value)
        self.git('add', 'main.tex')
        self.git('commit', '-m', value)
        return self.git('rev-parse', 'HEAD')

    def locked(self):
        return nullcontext()

    def checkpoint(self, reason, force):
        return {'id': self.git('rev-parse', 'HEAD')}

    def test_merge(self):
        mcp_git.apply(self, dict(action='git_branch', rama='edi/test'))
        target = self.write('proposed')
        mcp_git.apply(self, dict(action='git_switch', rama='main'))
        head = self.write('original')
        data = dict(action='git_merge', rama='edi/test', head=head, target=target)
        result = mcp_git.apply(self, data)
        self.assertEqual(result['conflicts']['main.tex']['official']['text'], 'original')
        self.assertEqual(self.file.read_text(), 'original')
        self.assertFalse((self.root / '.git' / 'MERGE_HEAD').exists())
        with self.assertRaises(ValueError):
            mcp_git.apply(self, dict(data, head='0'*40))
        data['resolutions'] = {'main.tex': dict(choice='manual', text='resolved')}
        self.assertTrue(mcp_git.apply(self, data)['ok'])
        self.assertEqual(self.file.read_text(), 'resolved')
        self.assertEqual(self.git('rev-parse', 'HEAD^2'), target)

    def test_pull(self):
        mcp_git.apply(self, dict(action='git_branch', rama='update'))
        sha = self.write('updated')
        self.git('update-ref', 'refs/remotes/origin/main', sha)
        mcp_git.apply(self, dict(action='git_switch', rama='main'))
        data = dict(action='git_pull', rama='main', commit=sha)
        self.file.write_text('pending')
        with self.assertRaises(ValueError):
            mcp_git.apply(self, data)
        self.assertEqual(self.file.read_text(), 'pending')
        self.file.write_text('base')
        self.assertTrue(mcp_git.apply(self, data)['ok'])
        self.assertEqual(self.file.read_text(), 'updated')

    def test_config_protected(self):
        self.git('switch', '-c', 'config')
        (self.root / 'config.json').write_text('{}')
        self.git('add', 'config.json')
        self.git('commit', '-m', 'config')
        self.git('switch', 'main')
        with self.assertRaises(ValueError):
            mcp_git.apply(self, dict(action='git_switch', rama='config'))
        self.assertFalse((self.root / 'config.json').exists())


if __name__ == '__main__':
    unittest.main()
