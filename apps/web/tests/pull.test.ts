import { expect, it, vi } from 'vitest';

const git = vi.hoisted(() => ({
  getRemotes: vi.fn(async () => [{ name: 'origin', refs: { fetch: 'https://github.com/test/paper.git' } }]),
  env: vi.fn().mockReturnThis(),
  raw: vi.fn(async (args: string[]) => args[0] === 'symbolic-ref' ? 'main\n' : ''),
  revparse: vi.fn(async () => 'a'.repeat(40)),
}));
vi.mock('simple-git', () => ({ simpleGit: () => git }));
vi.mock('@/lib/db', () => ({ db: async () => [{ id: '1', token_cifrado: 'test' }] }));
vi.mock('@/lib/crypto', () => ({ descifrar: () => 'test-only' }));
import { descargar } from '../src/lib/git';

it('descarga la rama explícita con la credencial solo en el entorno HTTPS de GitHub', async () => {
  expect(await descargar('paper')).toEqual({ rama: 'main', commit: 'a'.repeat(40) });
  expect(git.env).toHaveBeenCalledWith(expect.objectContaining({
    GIT_CONFIG_KEY_2: 'http.https://github.com/.extraHeader',
    GIT_CONFIG_VALUE_2: 'Authorization: Basic ' + Buffer.from('x-access-token:test-only').toString('base64'),
  }));
  expect(git.raw).toHaveBeenLastCalledWith(['fetch', '--no-tags', '--no-recurse-submodules', '--no-write-fetch-head',
    'https://github.com/test/paper.git', '+refs/heads/main:refs/remotes/origin/main']);
});

it('no entrega la credencial GitHub a un dominio distinto', async () => {
  git.getRemotes.mockResolvedValueOnce([{ name: 'origin', refs: { fetch: 'https://github.com.example.org/test/paper.git' } }]);
  await descargar('paper');
  expect(git.env.mock.calls.at(-1)?.[0]).not.toHaveProperty('GIT_CONFIG_VALUE_2');
});
