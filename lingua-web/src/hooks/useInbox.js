// Announcements and personal notices, with the unread count for the bell.
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import Api from '../services/api';
import Storage from '../services/storage';

export default function useInbox(enabled = true) {
  const { user, notificationsEnabled = true, setUnreadCount } = useAuth();
  const [items, setItems] = useState([]);
  const username = user?.username;
  const seenKey = `@lingua_seen_inbox_${String(username).toLowerCase()}`;

  useEffect(() => {
    if (!enabled || !username) {
      setItems([]);
      return undefined;
    }
    let active = true;
    (async () => {
      const [remote, seenIds] = await Promise.all([
        Api.fetchNotificationInbox().catch(() => ({ items: [] })),
        Storage.get(seenKey, []).catch(() => []),
      ]);
      if (!active) return;
      const own = (Array.isArray(user?.inboxNotifications) ? user.inboxNotifications : [])
        .map((x) => ({ ...x, type: 'personal', createdAtMs: Number(x?.createdAtMs || 0) }));
      const byId = new Map();
      [...(remote?.items || []), ...own].forEach((item) => {
        if (item?.id && item?.message && !byId.has(item.id)) byId.set(item.id, item);
      });
      const sorted = [...byId.values()].sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0)).slice(0, 20);
      setItems(sorted);
      const seen = new Set(Array.isArray(seenIds) ? seenIds : []);
      const unseen = sorted.filter((it) => !seen.has(it.id)).length;
      if (unseen > 0 && notificationsEnabled !== false) setUnreadCount(unseen);
    })();
    return () => { active = false; };
  }, [enabled, username, user?.inboxNotifications, notificationsEnabled]);

  const markSeen = useCallback(() => {
    setUnreadCount(0);
    if (username && items.length > 0) Storage.set(seenKey, items.map((x) => x.id).slice(0, 50)).catch(() => {});
  }, [items, username]);

  return { items, markSeen };
}
