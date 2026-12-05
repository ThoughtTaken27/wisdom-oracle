import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(process.argv[2] || '.');
const port = Number(process.argv[3] || 5199);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (req.method === 'POST' && u.pathname === '/__save') {
    const name = path.basename(u.searchParams.get('name') || '');
    if (!/^[\w.-]+\.png$/.test(name)) { res.writeHead(400).end(); return; }
    const chunks = []; req.on('data', (c) => chunks.push(c));
    req.on('end', () => { const b64 = Buffer.concat(chunks).toString().replace(/^data:image\/png;base64,/, ''); fs.writeFileSync(path.join(root, 'icons', name), Buffer.from(b64, 'base64')); res.writeHead(200, { 'access-control-allow-origin': '*' }).end('ok'); });
    return;
  }
  let p = path.join(root, decodeURIComponent(u.pathname));
  if (!p.startsWith(root)) { res.writeHead(403).end(); return; }
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
  fs.readFile(p, (err, data) => {
    if (err) { res.writeHead(404).end('not found'); return; }
    res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(data);
  });
}).listen(port, '127.0.0.1', () => console.log(`serving ${root} on http://127.0.0.1:${port}`));
