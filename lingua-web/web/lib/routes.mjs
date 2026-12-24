// Screen <-> page address. Every page has its own path under /app; the host answers all of them
// with index.html (vercel.json, scripts/preview.js). Old "#/Screen" links still open.
export const BASE = '/app';

const SEGMENTS = { quiz: 'test', match: 'eslestirme', sentence: 'cumle', mix: 'karisik' };
const PATHS = {
  WordList: '/kelimeler', WordQuiz: '/kelimeler/test', WordMatch: '/kelimeler/eslestirme', DailyReview: '/tekrar',
  Sohbetler: '/sohbetler', Mentor: '/egitmen', Chat: '/egitmen', VideoCall: '/senaryolar', MockInterview: '/mulakat',
  Progress: '/gelisim', Profile: '/profil', Pro: '/pro',
};
const LEGACY = new Set([...Object.keys(PATHS), 'Dashboard', 'DirectMessage', 'OtherProfile']);
const HOME = { screen: 'Dashboard', params: {} };
const enc = encodeURIComponent;
const dec = (v) => { try { return decodeURIComponent(v); } catch { return ''; } };

// Only identifiers go into the address; objects such as custom scenarios stay in memory.
export function toPath(screen, params = {}) {
  const p = params || {};
  const sub = (key) => (typeof p[key] === 'string' && p[key] ? `/${enc(p[key])}` : '');
  if (screen === 'DirectMessage') return `${BASE}/sohbetler${sub('partner')}`;
  if (screen === 'OtherProfile') return `${BASE}/uye${sub('targetUsername')}`;
  if (screen === 'WordList') return `${BASE}/kelimeler${SEGMENTS[p.segment] ? `/${SEGMENTS[p.segment]}` : ''}`;
  if (screen === 'VideoCall') return `${BASE}/senaryolar${sub('scenarioId')}`;
  if (screen === 'MockInterview') return `${BASE}/mulakat${sub('mode')}`;
  if (screen === 'Progress' || screen === 'Profile') return `${BASE}${PATHS[screen]}${sub('section')}`;
  return PATHS[screen] ? BASE + PATHS[screen] : `${BASE}/`;
}

export function fromUrl(pathname = '', hash = '') {
  if (hash.startsWith('#/')) return fromLegacyHash(hash);
  const [page = '', raw = ''] = String(pathname).replace(BASE, '').split('/').filter(Boolean);
  const sub = dec(raw);
  const at = (screen, params = {}) => ({ screen, params });
  switch (page) {
    case 'kelimeler': {
      if (sub === 'test') return at('WordQuiz');
      if (sub === 'eslestirme') return at('WordMatch');
      const segment = Object.keys(SEGMENTS).find((k) => SEGMENTS[k] === sub);
      return at('WordList', segment ? { segment } : {});
    }
    case 'sohbetler': return sub ? at('DirectMessage', { partner: sub }) : at('Sohbetler');
    case 'uye': return sub ? at('OtherProfile', { targetUsername: sub }) : HOME;
    case 'senaryolar': return at('VideoCall', sub ? { scenarioId: sub } : {});
    case 'gelisim': return at('Progress', sub ? { section: sub } : {});
    case 'profil': return at('Profile', sub ? { section: sub } : {});
    case 'tekrar': return at('DailyReview');
    case 'egitmen': return at('Mentor');
    case 'mulakat': return at('MockInterview', sub ? { mode: sub } : {});
    case 'pro': return at('Pro');
    default: return HOME;
  }
}

function fromLegacyHash(hash) {
  const [name, query = ''] = hash.replace(/^#\/?/, '').split('?');
  if (!LEGACY.has(name)) return HOME;
  const search = new URLSearchParams(query);
  const params = {};
  ['partner', 'targetUsername'].forEach((key) => { if (search.get(key)) params[key] = search.get(key); });
  if (name === 'DirectMessage' && !params.partner) return HOME;
  if (name === 'OtherProfile' && !params.targetUsername) return HOME;
  return { screen: name, params };
}

export const stackFor = (entry) => (entry.screen === 'Dashboard' ? [HOME] : [HOME, entry]);
