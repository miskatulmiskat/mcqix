// Notification inbox: announcements are published by editing
// /notifications.json on the live site (no app update needed). The
// bundled fallback below ships with the app so the inbox works offline
// and before the first fetch. Read state is stored on-device.
import { useEffect, useState } from "react";

export type AppNotification = {
  id: string;
  title: string;
  body: string;
  link?: string;
  linkText?: string;
  action?: "update";
  date: string;
};

export const FALLBACK_NOTIFICATIONS: AppNotification[] = [
  {
    id: "update-v2-9-1-2026-12-26",
    title: "নতুন অ্যাপ আপডেট এসেছে, আপডেট করুন",
    body: "নতুন অ্যাপ আপডেট এসেছে, আপডেট করুন।",
    action: "update",
    date: "2026-12-26",
  },
];

const READ_KEY = "ict-kaj-notifications-read";
const CACHE_KEY = "ict-kaj-notifications-cache-v291";

function loadRead(): Set<string> {
  try {
    const raw = localStorage.getItem(READ_KEY);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch { return new Set(); }
}
function saveRead(ids: Set<string>) {
  try { localStorage.setItem(READ_KEY, JSON.stringify([...ids])); } catch { /* ignore */ }
}
function loadCache(): AppNotification[] | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    const parsed = raw ? (JSON.parse(raw) as AppNotification[]) : null;
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch { return null; }
}

let listeners: Array<() => void> = [];
function emit() { for (const fn of listeners) fn(); }

export function markNotificationRead(id: string) {
  const read = loadRead();
  if (!read.has(id)) { read.add(id); saveRead(read); emit(); }
}
export function markAllNotificationsRead(ids: string[]) {
  const read = loadRead();
  for (const id of ids) read.add(id);
  saveRead(read);
  emit();
}

export function useNotifications(): { items: AppNotification[]; unread: number; readIds: Set<string> } {
  const [items, setItems] = useState<AppNotification[]>(() => loadCache() ?? FALLBACK_NOTIFICATIONS);
  const [readIds, setReadIds] = useState<Set<string>>(loadRead);
  useEffect(() => {
    const onChange = () => setReadIds(loadRead());
    listeners.push(onChange);
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/notifications.json", { cache: "no-cache" });
        if (!res.ok) return;
        const data = (await res.json()) as { notifications?: AppNotification[] } | AppNotification[];
        const list = Array.isArray(data) ? data : data.notifications;
        if (!cancelled && Array.isArray(list) && list.length > 0) {
          const clean = list.filter((n) => n && n.id && n.title && n.body);
          if (clean.length > 0) {
            setItems(clean);
            try { localStorage.setItem(CACHE_KEY, JSON.stringify(clean)); } catch { /* ignore */ }
          }
        }
      } catch { /* offline: fallback/cache stays */ }
    })();
    return () => {
      cancelled = true;
      listeners = listeners.filter((fn) => fn !== onChange);
    };
  }, []);
  const unread = items.filter((n) => !readIds.has(n.id)).length;
  return { items, unread, readIds };
}
