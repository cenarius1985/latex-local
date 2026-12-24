import { it, expect, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { transporteGit } from '../src/lib/git';

vi.mock('@/lib/db', () => ({ db: vi.fn() }));
vi.mock('@/lib/crypto', () => ({ descifrar: vi.fn() }));

it('simple-git acepta la cabecera temporal y puede descargar sin upstream', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-pull-'));
  try {
    const key = 'http.https://github.com/.extraHeader';
    const git = transporteGit(root, {
      GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_COUNT: '3',
      GIT_CONFIG_KEY_0: 'http.followRedirects', GIT_CONFIG_VALUE_0: 'false',
      GIT_CONFIG_KEY_1: 'credential.helper', GIT_CONFIG_VALUE_1: '',
      GIT_CONFIG_KEY_2: key, GIT_CONFIG_VALUE_2: 'Authorization: Basic test',
    });
    await git.raw(['init', '-b', 'main']);
    expect((await git.raw(['config', '--get', key])).trim()).toBe('Authorization: Basic test');
    await git.raw(['config', 'user.name', 'Test']);
    await git.raw(['config', 'user.email', 'test@example.org']);
    await git.raw(['commit', '--allow-empty', '-m', 'base']);
    await git.raw(['fetch', '--no-tags', '--no-recurse-submodules', '--no-write-fetch-head',
      '.', '+refs/heads/main:refs/remotes/origin/main']);
    expect(await git.revparse(['refs/remotes/origin/main'])).toBe(await git.revparse(['HEAD']));
    expect(await git.raw(['config', '--local', '--list'])).not.toContain('Authorization');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
