// Local preview of public/app at http://localhost:8090/app/ with the same routes as vercel.json,
// so that refreshing a page such as /app/kelimeler works.   npm run preview
const fs = require('fs');
const http = require('http');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const { routes } = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.ttf': 'font/ttf', '.ico': 'image/x-icon', '.json': 'application/json' };
const port = Number(process.env.PORT) || 8090;

http.createServer((req, res) => {
  let url = '/';
  try { url = decodeURIComponent(req.url.split('?')[0]); } catch { /* malformed address */ }
  const route = routes.find((r) => new RegExp(`^${r.src}$`).test(url));
  const match = route && url.match(new RegExp(`^${route.src}$`));
  const file = path.normalize(path.join(root, route ? route.dest.replace(/\$(\d)/g, (_, i) => match[i] || '') : 'none'));
  if (!file.startsWith(path.join(root, 'public')) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404).end('Not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}).listen(port, 'localhost', () => console.log(`http://localhost:${port}/app/`));
