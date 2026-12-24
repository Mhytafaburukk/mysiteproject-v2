// A hidden tab must not read from Firestore. Runs on its own because it watches a whole polling cycle.
import { signIn } from './e2e.site.mjs';

export default async function run(t) {
  const { PEER, calls, js, until, has, open, ok, step, size, sleep } = t;
  await signIn(t);
  await size(390, 844);
  step('Hidden tab');
  await open(`#/DirectMessage?partner=${encodeURIComponent(PEER)}`);
  await until(has('Mobilden selam'), 'chat');
  await sleep(1500);
  await js(`(() => { Object.defineProperty(document, 'hidden', { get: () => true }); Object.defineProperty(document, 'visibilityState', { get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); })()`);
  await sleep(1500);
  const mark = calls.length;
  await sleep(32000);
  const reads = calls.slice(mark).filter((c) => c.host.startsWith('firestore') && !/Listen|Write/.test(c.path) && !(c.method === 'PATCH'));
  ok(reads.length === 0, `hidden tab makes no Firestore reads over a polling cycle ${reads.map((c) => c.path).join(', ')}`);
}
