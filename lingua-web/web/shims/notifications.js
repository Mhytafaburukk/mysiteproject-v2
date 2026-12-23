// Notification API backed replacement. Reminders fire only while the site is open;
// a closed site would need Web Push, which the backend does not offer.
export const AndroidImportance = { MAX: 5, HIGH: 4 };
export const SchedulableTriggerInputTypes = { TIME_INTERVAL: 'timeInterval', DATE: 'date' };

const MAX_TIMEOUT = 2 ** 31 - 1;
const timers = new Map();
const shown = new Map();
let handler = null;

const api = () => (typeof window !== 'undefined' && 'Notification' in window ? window.Notification : null);
const status = () => ({ granted: api()?.permission === 'granted', status: api()?.permission || 'denied' });

export const setNotificationHandler = (next) => { handler = next; };
export const setNotificationChannelAsync = async () => null;
export const getPermissionsAsync = async () => status();

export async function requestPermissionsAsync() {
  // Browsers penalise prompts that do not follow a user action.
  if (api()?.permission === 'default' && navigator.userActivation?.isActive) {
    await api().requestPermission().catch(() => {});
  }
  return status();
}

async function show(identifier, content) {
  const behaviour = await handler?.handleNotification?.({ request: { identifier, content } });
  if (!status().granted || (behaviour && !behaviour.shouldShowBanner)) return;
  try {
    const item = new (api())(content.title || 'Lingua', { body: content.body || '', tag: identifier });
    item.onclick = () => { window.focus(); item.close(); };
    shown.set(identifier, item);
  } catch (_) { /* Android Chrome only allows service-worker notifications */ }
}

export async function scheduleNotificationAsync({ identifier, content = {}, trigger = null }) {
  const id = identifier || `n_${Date.now()}`;
  await cancelScheduledNotificationAsync(id);
  let delay = 0;
  if (trigger?.seconds) delay = trigger.seconds * 1000;
  else if (trigger?.date) delay = new Date(trigger.date).getTime() - Date.now();
  if (delay <= 0) await show(id, content);
  else if (delay <= MAX_TIMEOUT) {
    timers.set(id, setTimeout(() => { timers.delete(id); show(id, content); }, delay));
  }
  return id;
}

export async function cancelScheduledNotificationAsync(id) {
  clearTimeout(timers.get(id));
  timers.delete(id);
}

export async function dismissNotificationAsync(id) {
  shown.get(id)?.close();
  shown.delete(id);
}

export async function dismissAllNotificationsAsync() {
  shown.forEach((item) => item.close());
  shown.clear();
}
