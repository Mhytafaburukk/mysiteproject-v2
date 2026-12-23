import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fromHash, stackFor, toHash } from '../web/lib/navHash.mjs';
import { detectBase64Audio } from '../web/lib/audioFormat.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('screens round-trip through the URL hash, including non-ASCII user names', () => {
  for (const [screen, params] of [
    ['Dashboard', {}],
    ['Progress', {}],
    ['DirectMessage', { partner: 'Şule & Can' }],
    ['OtherProfile', { targetUsername: 'elif ece' }],
  ]) assert.deepEqual(fromHash(toHash(screen, params)), { screen, params });
});

test('unknown or incomplete hashes open the dashboard; objects never reach the URL', () => {
  assert.equal(fromHash('#/Nope').screen, 'Dashboard');
  assert.equal(fromHash('#/DirectMessage').screen, 'Dashboard');
  assert.equal(toHash('VideoCall', { customScenarioObj: { a: 1 } }), '#/VideoCall');
  assert.equal(stackFor(fromHash('#/Progress')).length, 2);
});

test('audio container is detected from content', () => {
  const b64 = (...bytes) => Buffer.from([...bytes, ...new Array(24).fill(0)]).toString('base64');
  assert.equal(detectBase64Audio(b64(0x1a, 0x45, 0xdf, 0xa3)).filename, 'voice.webm');
  assert.equal(detectBase64Audio(b64(0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70)).mimeType, 'audio/mp4');
  assert.equal(detectBase64Audio(`data:audio/wav;base64,${b64(0x52, 0x49, 0x46, 0x46)}`).mimeType, 'audio/wav');
  assert.equal(detectBase64Audio('not audio'), null);
});

// Applies vercel.json top to bottom, as Vercel does.
function route(url) {
  for (const { src, dest } of JSON.parse(read('vercel.json')).routes) {
    const m = url.match(new RegExp(`^${src}$`));
    if (m) return dest.replace(/\$(\d)/g, (_, i) => m[Number(i)] || '');
  }
  return null;
}

test('Vercel routes: app deep links resolve, assets and old pages keep their files', () => {
  for (const url of ['/app', '/app/', '/app/progress', '/app/a/b']) assert.equal(route(url), '/public/app/index.html');
  for (const page of ['giris.html', 'kelime.html', 'style.css', 'design-system.js']) {
    assert.equal(route(`/${page}`), `/public/${page}`);
    assert.ok(fs.existsSync(path.join(root, 'public', page)));
  }
  assert.equal(route('/app/_expo/missing.js'), '/public/app/_expo/missing.js');
});

test('every asset referenced by the build exists and no API key is published', () => {
  const dir = path.join(root, 'public', 'app');
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  const script = html.match(/src="(\/app\/[^"]+\.js)"/)[1];
  assert.ok(fs.existsSync(path.join(root, route(script))));
  const js = fs.readFileSync(path.join(root, route(script)), 'utf8');
  assert.ok(!js.includes('/assets/node_modules/'));
  assert.ok(!/gsk_[A-Za-z0-9]{30,}/.test(js));
});
