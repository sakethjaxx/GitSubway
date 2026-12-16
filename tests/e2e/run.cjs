const { execFileSync, spawnSync } = require('node:child_process');
const { mkdtempSync, writeFileSync, mkdirSync, rmSync } = require('node:fs');
const { join, resolve } = require('node:path');
const { tmpdir } = require('node:os');

const code = process.env.VSCODE_EXECUTABLE_PATH || (process.platform === 'win32'
  ? join(process.env.LOCALAPPDATA, 'Programs', 'Microsoft VS Code', 'Code.exe')
  : '/usr/share/code/code');
const temp = mkdtempSync(join(tmpdir(), 'gitsubway-host-'));
const cwd = join(temp, 'metro');
const git = (...args) => execFileSync('git', args, { cwd, windowsHide: true });
try {
  mkdirSync(cwd);
  git('init', '-b', 'main');
  git('config', 'user.name', 'Metro Team');
  git('config', 'user.email', 'metro@example.test');
  function commit(file, message) {
    writeFileSync(join(cwd, file), message + '\n');
    git('add', file);
    git('commit', '-m', message);
  }
  commit('routes.txt', 'Lay the first track');
  git('checkout', '-b', 'feature/express');
  commit('express.txt', 'Introduce express service');
  commit('express.txt', 'Skip local stops during rush hour');
  git('checkout', 'main');
  commit('routes.txt', 'Add a station at Central Park');
  git('merge', '--no-ff', 'feature/express', '-m', 'Connect express and local lines');
  git('tag', 'v1.0');
  commit('routes.txt', 'Extend blue line to the waterfront');
  for (const mode of ['open', 'stations']) {
    const profile = join(temp, mode);
    const env = { ...process.env, GITSUBWAY_TRIGGER: mode };
    delete env.ELECTRON_RUN_AS_NODE;
    mkdirSync(join(profile, 'User'), {recursive: true});
    writeFileSync(join(profile, 'User', 'settings.json'), JSON.stringify({
      'workbench.startupEditor': 'none', 'telemetry.telemetryLevel': 'off',
      'update.mode': 'none', 'git.enabled': false, 'window.restoreWindows': 'none'
    }));
    const result = spawnSync(code, [
      '--disable-extensions', '--disable-workspace-trust', '--skip-welcome', '--skip-release-notes',
      '--user-data-dir=' + profile, '--extensions-dir=' + join(temp, 'extensions'),
      '--extensionDevelopmentPath=' + resolve(__dirname, '../..'),
      '--extensionTestsPath=' + join(__dirname, 'suite.cjs'), cwd
    ], { env, stdio: 'inherit', windowsHide: true, timeout: 90000 });
    if (result.error) throw result.error;
    if (result.status !== 0) throw Error(mode + ' host failed: ' + result.status);
  }
} finally {
  rmSync(temp, { recursive: true, force: true, maxRetries: 6, retryDelay: 300 });
}
