// A link from the verification e-mail: /app/#/verify?p=signup|account&id=...&t=...
// It is read before the app starts and removed from the address bar and the history at once.
// Opening the link does nothing by itself; the person has to press a button, because mail
// scanners open links too.
const PREFIX = '#/verify?';
let link = null;

if (window.location.hash.startsWith(PREFIX)) {
  const query = new URLSearchParams(window.location.hash.slice(PREFIX.length));
  const [purpose, challengeId, token] = ['p', 'id', 't'].map((k) => query.get(k) || '');
  if (['signup', 'account'].includes(purpose) && challengeId && token) link = { purpose, challengeId, token };
  window.history.replaceState(null, '', '#/');
}
// Pasted into a tab where the app is already open.
window.addEventListener('hashchange', () => {
  if (window.location.hash.startsWith(PREFIX)) window.location.reload();
});

export const peekMailLink = (purpose) => (link?.purpose === purpose ? link : null);
export const clearMailLink = () => { link = null; };
