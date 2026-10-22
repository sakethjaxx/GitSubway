import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';

describe('GitSubway Milestone M1 Smoke Test Suite', () => {
  const startTime = Date.now();

  it('1. Node.js Runtime Environment is compatible', () => {
    // Assert Node version is 20+ (host currently running v24.18.0)
    const [major] = process.versions.node.split('.').map(Number);
    assert.ok(major >= 20, `Node.js major version must be >= 20, detected: ${process.version}`);

    // Assert standard Node globals and built-in modules are available
    assert.strictEqual(typeof process, 'object');
    assert.strictEqual(typeof Buffer, 'function');
    assert.ok(typeof fs.readFileSync === 'function');
    assert.ok(typeof path.resolve === 'function');
  });

  it('2. TypeScript & node:assert/strict primitives operate cleanly', () => {
    // Value equality
    assert.strictEqual(1 + 1, 2);
    assert.notStrictEqual('subway', 'metro');

    // Deep structural equality
    const nodeA = { id: 'station-1', lane: 0, tags: ['main'] };
    const nodeB = { id: 'station-1', lane: 0, tags: ['main'] };
    assert.deepStrictEqual(nodeA, nodeB);

    // Exception handling assertion
    assert.throws(() => {
      throw new Error('Test subway error');
    }, /Test subway error/);

    // Asynchronous resolution
    return Promise.resolve(42).then((val) => {
      assert.strictEqual(val, 42);
    });
  });

  it('3. Zero Runtime Dependencies: package.json has strictly empty dependencies', () => {
    // Locate package.json relative to tests/unit/
    const packageJsonPath = path.resolve(process.cwd(), 'package.json');
    assert.ok(fs.existsSync(packageJsonPath), `package.json must exist at ${packageJsonPath}`);

    const rawContent = fs.readFileSync(packageJsonPath, 'utf-8');
    const pkg = JSON.parse(rawContent);

    // Extension metadata assertions
    assert.strictEqual(pkg.name, 'gitsubway', 'Extension name must be "gitsubway"');
    assert.ok(pkg.version, 'Extension must have a version defined');

    // STRICT ZERO-RUNTIME-DEPENDENCIES ASSERTION
    const dependencies = pkg.dependencies || {};
    const depKeys = Object.keys(dependencies);
    assert.strictEqual(
      depKeys.length,
      0,
      `VIOLATION: package.json must have 0 runtime dependencies! Found: ${depKeys.join(', ')}`
    );

    // Confirm essential build tools exist in devDependencies
    const devDeps = pkg.devDependencies || {};
    assert.ok(devDeps['typescript'], 'typescript must be in devDependencies');
    assert.ok(devDeps['esbuild'], 'esbuild must be in devDependencies');
    assert.ok(devDeps['tsx'], 'tsx must be in devDependencies');
    assert.ok(devDeps['@types/vscode'], '@types/vscode must be in devDependencies');
    assert.ok(devDeps['@types/node'], '@types/node must be in devDependencies');
  });

  it('4. Directory Skeleton contains all required milestone folders and entry points', () => {
    const cwd = process.cwd();
    const requiredDirs = [
      'src',
      'src/git',
      'src/graph',
      'src/webview',
      'tests/unit',
      'tests/fixtures',
      'tests/e2e',
      'preview'
    ];

    for (const dir of requiredDirs) {
      const fullPath = path.resolve(cwd, dir);
      assert.ok(fs.existsSync(fullPath), `Required directory missing: ${dir}`);
      assert.ok(fs.statSync(fullPath).isDirectory(), `${dir} must be a directory`);
    }

    // Required initial source entry points
    const requiredFiles = [
      'src/extension.ts',
      'src/webview/index.ts'
    ];

    for (const file of requiredFiles) {
      const fullPath = path.resolve(cwd, file);
      assert.ok(fs.existsSync(fullPath), `Required source entry point missing: ${file}`);
      assert.ok(fs.statSync(fullPath).isFile(), `${file} must be a file`);
    }
  });

  it('5. Execution performance benchmark check', () => {
    // In-memory performance benchmark: allocating 1,000 station node structures should complete in < 50ms
    const benchStart = performance.now();
    const nodes = [];
    for (let i = 0; i < 1000; i++) {
      nodes.push({ id: `station-${i}`, lane: i % 4, hash: `hash-${i}` });
    }
    const benchElapsed = performance.now() - benchStart;
    assert.ok(
      benchElapsed < 50,
      `In-memory allocation of 1,000 stations took too long: ${benchElapsed.toFixed(2)}ms (budget: < 50ms)`
    );

    // Suite-level safety threshold: prevents hanging processes or infinite loops
    const elapsedMs = Date.now() - startTime;
    assert.ok(
      elapsedMs < 10000,
      `Smoke test suite exceeded safety threshold: ${elapsedMs}ms (budget: < 10000ms)`
    );
  });

  it('6. Packaging readiness and artifact inclusion/exclusion integrity', async () => {
    // Dynamically import @vscode/vsce programmatic engine
    const { listFiles, PackageManager } = await import('@vscode/vsce');

    // listFiles with PackageManager.None skips slow npm/yarn dependency scans (runs in ~300ms)
    const rawFiles = await listFiles({ packageManager: PackageManager.None });
    const packagedFiles = rawFiles.map((f: string) => f.replace(/\\/g, '/'));

    // --- 1. NEGATIVE ASSERTIONS: Strict Exclusions ---

    // A. Source maps MUST NOT be packaged (resolves M1 Challenger #2 Challenge 1)
    const mapFiles = packagedFiles.filter(
      (f: string) => f.endsWith('.map') || f.includes('.map')
    );
    assert.strictEqual(
      mapFiles.length,
      0,
      `VIOLATION: Build source maps (.map) detected in packaged files: ${mapFiles.join(', ')}`
    );

    // B. Test files and test directories MUST NOT be packaged
    const testFiles = packagedFiles.filter(
      (f: string) => f.startsWith('tests/') || f.includes('.test.') || f.includes('.spec.')
    );
    assert.strictEqual(
      testFiles.length,
      0,
      `VIOLATION: Test files detected in packaged files: ${testFiles.join(', ')}`
    );

    // C. TypeScript source files MUST NOT be packaged (only dist/ bundles allowed)
    const sourceFiles = packagedFiles.filter((f: string) => f.startsWith('src/'));
    assert.strictEqual(
      sourceFiles.length,
      0,
      `VIOLATION: Raw source files (src/) detected in packaged files: ${sourceFiles.join(', ')}`
    );

    // D. Stray internal documentation and scratch files MUST NOT be packaged
    const strayDocs = packagedFiles.filter(
      (f: string) => (f.endsWith('.md') && f !== 'README.md') || (f.endsWith('.txt') && !f.startsWith('LICENSE'))
    );
    assert.strictEqual(
      strayDocs.length,
      0,
      `VIOLATION: Stray docs or scratch files detected in packaged files: ${strayDocs.join(', ')}`
    );

    // --- 2. POSITIVE ASSERTIONS: Mandatory Production Artifacts ---

    const mandatoryArtifacts = [
      'package.json',
      'dist/extension.js',
      'dist/webview.js'
    ];

    for (const artifact of mandatoryArtifacts) {
      assert.ok(
        packagedFiles.includes(artifact),
        `VIOLATION: Mandatory production artifact missing from package: ${artifact}`
      );
    }

    // --- 3. PACKAGING ASSET INTEGRITY: Manifest Icons & Legal Files ---

    const packageJsonPath = path.resolve(process.cwd(), 'package.json');
    const pkg = JSON.parse(fs.readFileSync(packageJsonPath, 'utf-8'));

    // Verify main extension icon declared in package.json
    if (pkg.icon) {
      const normalizedIcon = pkg.icon.replace(/\\/g, '/');
      assert.ok(
        packagedFiles.includes(normalizedIcon),
        `VIOLATION: package.json declares "icon": "${pkg.icon}", but file is missing from package`
      );
      assert.ok(
        fs.existsSync(path.resolve(process.cwd(), normalizedIcon)),
        `VIOLATION: Declared icon does not exist on disk: ${normalizedIcon}`
      );
    }

    // Verify activity bar container icon if declared
    const containerIcon = pkg.contributes?.viewsContainers?.activitybar?.[0]?.icon;
    if (containerIcon) {
      const normalizedContainerIcon = containerIcon.replace(/\\/g, '/');
      assert.ok(
        packagedFiles.includes(normalizedContainerIcon),
        `VIOLATION: Activity bar container declares "icon": "${containerIcon}", but file is missing from package`
      );
    }

    // --- 4. EXACT WHITELIST INTEGRITY ---
    // Ensure no unexpected files inflate the lean VSIX footprint (< 150 KB budget)
    const allowedExactSet = new Set([
      'package.json',
      'README.md',
      'LICENSE',
      'LICENSE.txt',
      'resources/icon.png',
      'resources/subway-icon.svg',
      'dist/extension.js',
      'dist/webview.js'
    ]);

    const unexpectedFiles = packagedFiles.filter((f: string) => !allowedExactSet.has(f));
    assert.strictEqual(
      unexpectedFiles.length,
      0,
      `VIOLATION: Packaging list contains unexpected extraneous files: ${unexpectedFiles.join(', ')}`
    );
  });
});

