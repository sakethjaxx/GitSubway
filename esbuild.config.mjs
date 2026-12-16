/**
 * GitSubway — High-Performance Dual-Target esbuild Configuration & Size Auditor
 *
 * Targets:
 *   1. Extension Host (Node.js / CommonJS) -> dist/extension.js (external: ['vscode'])
 *   2. Webview App   (Browser / IIFE)     -> dist/webview.js
 *
 * Capabilities:
 *   - Production vs Development mode toggle (--production)
 *   - Continuous watch mode with live diagnostics (--watch)
 *   - Optional deep metafile module inspector (--analyze)
 *   - Automated bundle size auditor enforcing strict < 150 KB budget
 */

import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Native root path resolution with fallback
const PROJECT_ROOT = import.meta.dirname ?? path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(PROJECT_ROOT, 'dist');

// CLI Arguments & Environment Flags
const isProd = process.argv.includes('--production') || process.env.NODE_ENV === 'production';
const isWatch = process.argv.includes('--watch');
const isAnalyze = process.argv.includes('--analyze');

// Hard Budget Limit: 150 KB (153,600 bytes) with test override capability
const DEFAULT_BUDGET_KB = 150.0;
const BUDGET_KB = process.env.GITSUBWAY_BUDGET_KB
  ? parseFloat(process.env.GITSUBWAY_BUDGET_KB)
  : DEFAULT_BUDGET_KB;
const BUDGET_BYTES = Math.floor(BUDGET_KB * 1024);

/**
 * Common configuration options shared by both build targets
 * @type {Partial<import('esbuild').BuildOptions>}
 */
const baseOptions = {
  bundle: true,
  minify: isProd,
  sourcemap: true, // Emits external .map files side-by-side
  sourcesContent: !isProd, // In production, omit TS source code from .map files
  treeShaking: true,
  metafile: isAnalyze || isProd,
  logLevel: 'info',
};

/**
 * Build Target 1: VS Code Extension Host
 * Executes in Node.js runtime inside VS Code's extension host process.
 * Format MUST be CommonJS ('cjs') and externalize the runtime 'vscode' API module.
 *
 * @type {import('esbuild').BuildOptions}
 */
export const extensionConfig = {
  ...baseOptions,
  entryPoints: [path.join(PROJECT_ROOT, 'src', 'extension.ts')],
  outfile: path.join(DIST_DIR, 'extension.js'),
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  external: ['vscode'],
};

/**
 * Build Target 2: Webview Application
 * Executes in Chromium browser runtime inside a sandboxed <iframe>.
 * Format MUST be IIFE ('iife') to execute immediately in browser scope without module loader.
 *
 * @type {import('esbuild').BuildOptions}
 */
export const webviewConfig = {
  ...baseOptions,
  entryPoints: [path.join(PROJECT_ROOT, 'src', 'webview', 'index.ts')],
  outfile: path.join(DIST_DIR, 'webview.js'),
  platform: 'browser',
  target: 'chrome120',
  format: 'iife',
  globalName: 'GitSubwayWebview',
};

/**
 * Format bytes to 2-decimal-place KB string
 * @param {number} bytes
 * @returns {string}
 */
function formatKB(bytes) {
  return (bytes / 1024).toFixed(2);
}

/**
 * Format bytes with comma thousands separator
 * @param {number} bytes
 * @returns {string}
 */
function formatBytes(bytes) {
  return bytes.toLocaleString('en-US');
}

/**
 * Reads file size on disk, throwing immediately if missing
 * @param {string} filePath
 * @returns {number}
 */
function getFileSize(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Bundle audit failure: Missing required bundle file at "${filePath}"`);
  }
  return fs.statSync(filePath).size;
}

/**
 * Audits bundle sizes of dist/extension.js and dist/webview.js,
 * prints an ASCII audit report, and enforces the strict 150 KB limit.
 *
 * @throws {Error} if total size exceeds 150 KB or files are missing
 * @returns {{ extSize: number, webSize: number, totalSize: number, isBudgetExceeded: boolean }}
 */
export function auditBundleSizes() {
  const extFile = path.join(DIST_DIR, 'extension.js');
  const webFile = path.join(DIST_DIR, 'webview.js');

  const extSize = getFileSize(extFile);
  const webSize = getFileSize(webFile);
  const totalSize = extSize + webSize;

  const extKB = formatKB(extSize);
  const webKB = formatKB(webSize);
  const totalKB = formatKB(totalSize);

  const percentUsed = ((totalSize / BUDGET_BYTES) * 100).toFixed(1);
  const isBudgetExceeded = totalSize > BUDGET_BYTES;
  const headroomBytes = BUDGET_BYTES - totalSize;
  const headroomKB = formatKB(Math.abs(headroomBytes));

  console.log('\n================================================================================');
  console.log('                    GitSubway Bundle Size Audit Report                          ');
  console.log('================================================================================');
  console.log('  Target                    File              Size (KB)       Bytes    Status  ');
  console.log('--------------------------------------------------------------------------------');
  console.log(`  Extension Host (Node/CJS) extension.js    ${extKB.padStart(10)} KB  ${formatBytes(extSize).padStart(10)} B   [PASS]`);
  console.log(`  Webview App   (Web/IIFE)  webview.js      ${webKB.padStart(10)} KB  ${formatBytes(webSize).padStart(10)} B   [PASS]`);
  console.log('--------------------------------------------------------------------------------');
  console.log(`  Combined Runtime Total:                   ${totalKB.padStart(10)} KB  ${formatBytes(totalSize).padStart(10)} B   [${isBudgetExceeded ? 'FAIL' : 'PASS'}]`);
  console.log(`  Maximum Budget Threshold:                 ${BUDGET_KB.toFixed(2).padStart(10)} KB  ${formatBytes(BUDGET_BYTES).padStart(10)} B   [MAX] `);
  console.log('--------------------------------------------------------------------------------');

  if (isBudgetExceeded) {
    console.error(`  🚨 VIOLATION: Budget exceeded by +${headroomKB} KB (${percentUsed}% of budget)!`);
    console.log('================================================================================\n');
    throw new Error(
      `Bundle budget violation: Total bundle size (${totalKB} KB) exceeds strict budget limit of ${BUDGET_KB.toFixed(2)} KB!`
    );
  } else {
    console.log(`  ✨ HEADROOM: ${headroomKB} KB remaining (${percentUsed}% budget utilized, ${(100 - parseFloat(percentUsed)).toFixed(1)}% free)`);
    console.log('================================================================================\n');
  }

  return { extSize, webSize, totalSize, isBudgetExceeded };
}

/**
 * Creates an esbuild plugin to report rebuild events during watch mode
 * @param {string} targetName
 * @returns {import('esbuild').Plugin}
 */
function createWatchReporterPlugin(targetName) {
  return {
    name: `watch-reporter-${targetName.toLowerCase().replace(/\\s+/g, '-')}`,
    setup(build) {
      build.onEnd((result) => {
        const timestamp = new Date().toLocaleTimeString();
        if (result.errors.length > 0) {
          console.error(`[${timestamp}] ❌ ${targetName} build failed with ${result.errors.length} error(s).`);
        } else {
          console.log(`[${timestamp}] ⚡ ${targetName} rebuilt successfully.`);
        }
      });
    },
  };
}

/**
 * Main execution coordinator
 */
async function main() {
  // Ensure output directory exists before writing
  if (!fs.existsSync(DIST_DIR)) {
    fs.mkdirSync(DIST_DIR, { recursive: true });
  }

  if (isWatch) {
    console.log(`🚇 Starting GitSubway esbuild in WATCH mode (${isProd ? 'PRODUCTION' : 'DEVELOPMENT'})...`);

    const ctxExt = await esbuild.context({
      ...extensionConfig,
      plugins: [createWatchReporterPlugin('Extension Host')],
    });

    const ctxWeb = await esbuild.context({
      ...webviewConfig,
      plugins: [createWatchReporterPlugin('Webview App')],
    });

    await Promise.all([ctxExt.watch(), ctxWeb.watch()]);
    console.log('👀 Watching for file changes in src/... (Press Ctrl+C to terminate)\n');

    // Safe process signal termination for Windows PowerShell & POSIX
    const cleanup = async () => {
      console.log('\n🛑 Shutting down esbuild watchers...');
      await Promise.all([ctxExt.dispose(), ctxWeb.dispose()]);
      process.exit(0);
    };

    process.on('SIGINT', cleanup);
    process.on('SIGTERM', cleanup);
  } else {
    console.log(`🚇 Building GitSubway (${isProd ? 'PRODUCTION' : 'DEVELOPMENT'})...`);
    const startTime = performance.now();

    const [resultExt, resultWeb] = await Promise.all([
      esbuild.build(extensionConfig),
      esbuild.build(webviewConfig),
    ]);

    const duration = (performance.now() - startTime).toFixed(1);
    console.log(`✅ Build completed in ${duration} ms.`);

    // Output deep metafile analysis if --analyze was specified
    if (isAnalyze) {
      console.log('\n--- Extension Host Module Breakdown ---');
      console.log(await esbuild.analyzeMetafile(resultExt.metafile, { verbose: true }));
      console.log('\n--- Webview App Module Breakdown ---');
      console.log(await esbuild.analyzeMetafile(resultWeb.metafile, { verbose: true }));
    }

    // Run automated size auditor and enforce budget threshold
    auditBundleSizes();

    // The local VSIX ships without the source checkout's screenshots and contributor guide.
    if (isProd) {
      const readme = fs.readFileSync(path.join(PROJECT_ROOT, 'README.md'), 'utf8')
        .replace(/^!\[.*?\]\(docs\/.*?\)\r?\n\r?\n/gm, '')
        .replace('[CONTRIBUTING.md](CONTRIBUTING.md)', 'CONTRIBUTING.md in the source checkout')
        .replace('[MIT license](LICENSE)', 'MIT license');
      fs.writeFileSync(path.join(DIST_DIR, 'README.md'), readme);
    }
  }
}

// Global invocation with standard process exit error handling
main().catch((err) => {
  console.error('\n❌ Build Process Aborted:');
  console.error(err.message || err);
  process.exit(1);
});
