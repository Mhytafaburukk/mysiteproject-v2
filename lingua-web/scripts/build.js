// Exports the web app into ../public/app, which both Express and Vercel serve as /app/.
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');
const target = path.join(root, '..', 'public', 'app');

// Everything prefixed EXPO_PUBLIC_ is compiled into public JavaScript, so only the
// backend address is allowed through; shared Pro API keys must never be.
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('EXPO_PUBLIC_')));
Object.assign(env, {
  EXPO_NO_DOTENV: '1',
  EXPO_NO_TELEMETRY: '1',
  EXPO_OFFLINE: '1',
  CI: '1',
  EXPO_PUBLIC_AI_PROXY_URL: 'https://linguaapp.onrender.com',
});

const result = spawnSync('npx', ['--no-install', 'expo', 'export', '--platform', 'web', '--output-dir', 'dist'], {
  cwd: root,
  env,
  stdio: 'inherit',
});
if (result.status !== 0) process.exit(result.status || 1);

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? walk(full) : [full];
  });
}

// Hosts commonly skip any folder called node_modules, which is where Expo puts icon fonts.
const vendorFrom = path.join(dist, 'assets', 'node_modules');
if (fs.existsSync(vendorFrom)) fs.renameSync(vendorFrom, path.join(dist, 'assets', 'vendor'));

for (const file of walk(dist).filter((f) => /\.(js|html|css|json)$/.test(f))) {
  const text = fs.readFileSync(file, 'utf8');
  const fixed = text.replaceAll('/assets/node_modules/', '/assets/vendor/');
  if (fixed !== text) fs.writeFileSync(file, fixed);
  const leak = fixed.match(/gsk_[A-Za-z0-9]{30,}|EXPO_PUBLIC_PRO_[A-Z_]+["']?\s*[:=]\s*["'][^"']+/);
  if (leak) {
    console.error(`Refusing to publish: ${path.basename(file)} contains an API key.`);
    process.exit(1);
  }
}

if (!fs.existsSync(path.join(dist, 'index.html'))) throw new Error('Export produced no index.html');
fs.rmSync(target, { recursive: true, force: true });
fs.cpSync(dist, target, { recursive: true });
fs.rmSync(dist, { recursive: true, force: true });
console.log(`Published ${walk(target).length} files to public/app`);
