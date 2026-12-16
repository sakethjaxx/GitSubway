// Zero-dependency static server for the standalone preview (`npm run preview`).
// Serves preview/ and maps /webview.js to the freshly built dist/webview.js.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT) || 4173;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.map': 'application/json' };

http.createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  const file = rel === 'webview.js' ? path.join(root, '..', 'dist', 'webview.js') : path.join(root, rel);
  if (!file.startsWith(path.join(root, '..'))) { res.writeHead(403).end(); return; }
  fs.readFile(file, (err, body) => {
    if (err) { res.writeHead(404).end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(body);
  });
}).listen(port, () => console.log(`GitSubway preview: http://localhost:${port}  (add ?theme=light for the light theme)`));
