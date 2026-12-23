// Screen <-> URL hash. Hash routes survive a refresh on any static host.
const SCREENS = new Set([
  'Dashboard', 'Profile', 'OtherProfile', 'WordList', 'WordQuiz', 'WordMatch', 'Mentor',
  'DirectMessage', 'Sohbetler', 'Chat', 'MockInterview', 'VideoCall', 'Progress', 'DailyReview', 'Pro',
]);
// Only identifiers go into the URL; objects such as custom scenarios stay in memory.
const URL_PARAMS = ['partner', 'targetUsername'];
const REQUIRED = { DirectMessage: 'partner', OtherProfile: 'targetUsername' };

export function toHash(screen, params = {}) {
  if (screen === 'Dashboard') return '#/';
  const query = new URLSearchParams();
  URL_PARAMS.forEach((key) => {
    if (typeof params?.[key] === 'string' && params[key]) query.set(key, params[key]);
  });
  const text = query.toString();
  return `#/${screen}${text ? `?${text}` : ''}`;
}

export function fromHash(hash) {
  const home = { screen: 'Dashboard', params: {} };
  const [name, query = ''] = String(hash || '').replace(/^#\/?/, '').split('?');
  if (!SCREENS.has(name)) return home;
  const search = new URLSearchParams(query);
  const params = {};
  URL_PARAMS.forEach((key) => {
    if (search.get(key)) params[key] = search.get(key);
  });
  if (REQUIRED[name] && !params[REQUIRED[name]]) return home;
  return { screen: name, params };
}

export function stackFor(entry) {
  const home = { screen: 'Dashboard', params: {} };
  return entry.screen === 'Dashboard' ? [home] : [home, entry];
}
