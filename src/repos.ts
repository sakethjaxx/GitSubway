import { readdir, access, realpath } from 'node:fs/promises';
import { join, normalize } from 'node:path';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';

export async function discoverWorkspaceRepos(roots: string[]): Promise<string[]> {
  const repos = new Set<string>();
  // Git reports canonical paths; workspace folders can differ in drive-letter case, 8.3 short names or symlinks.
  const add = async (path: string) => repos.add(await realpath(path).catch(() => normalize(path)));
  for (const root of roots) {
    try {
      const { stdout } = await promisify(execFile)('git', ['rev-parse', '--show-toplevel'], { cwd: root, windowsHide: true });
      await add(stdout.trim());
    } catch { /* Workspace may just contain other repositories. */ }
    const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
    const children = entries.filter(d => d.isDirectory() && d.name !== '.git');
    const paths = await Promise.all(children.map(async d => {
      const child = join(root, d.name);
      return access(join(child, '.git')).then(() => child, () => undefined);
    }));
    for (const child of paths) if (child) await add(child);
  }
  return [...repos];
}

export function parseDiffRef(uri: { path: string; authority: string }) {
  const ref = uri.path.replace(/^\//, '').replace(/\.diff$/, '') || uri.authority;
  return /^[0-9a-f]{4,64}$/i.test(ref) || ref === 'HEAD' ? ref : undefined;
}
