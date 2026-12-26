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
    id: "update-v2-9-0-2026-12-26",
    title: "নতুন আপডেট এসেছে — MCQix v2.9.0, আপডেট করুন! 🎉",
    body: "আসসালামু আলাইকুম! MCQix v2.9.0 এসেছে — নিচের \"Update করুন\" বাটনে ট্যাপ করুন, এক ট্যাপেই অটো আপডেট হয়ে যাবে।\n\nকী নতুন:\n✅ নতুন Shikho + Utshaho theme — dark navy + royal blue, light mode-ও পরিষ্কার পড়া যাবে\n✅ নতুন MCQix logo\n✅ Exam upgrade — Mock/Quick সরাসরি, Speed/Fast/Board/Custom, একসাথে অনেক বিষয়\n✅ Settings থেকে Download everything — এক ক্লিকে সব অফলাইন (প্রায় 75 MB, একবারই)\n✅ Card ছোট, লেখা পরিষ্কার, overlap fix, smooth animation\n\nসব আপডেট সবার আগে পেতে আমাদের WhatsApp চ্যানেলে জয়েন করুন 👇",
    link: "https://whatsapp.com/channel/0029Vb9hs0ZAInPjTiDNqH3X",
    linkText: "WhatsApp চ্যানেলে জয়েন করুন",
    action: "update",
    date: "2026-12-26",
  },
  {
    id: "welcome-2026-12-20",
    title: "স্বাগতম MCQix-এ!",
    body: "MCQix – HSC Prep App-এ স্বাগতম। বোর্ড ও কলেজ প্রশ্ন, Mock/Quick Test, দাগানো বই আর Memorizing — সব এক অ্যাপে। গেস্ট মোডেই সব ফিচার চলবে, চাইলে Google দিয়ে লগইনও করতে পারো।",
    date: "2026-12-20",
  },
  {
    id: "whatsapp-channel-2026-12-22",
    title: "WhatsApp চ্যানেলে জয়েন করো",
    body: "সব আপডেট, নতুন ফিচার আর ডাউনলোড লিংক সবার আগে পেতে আমাদের WhatsApp চ্যানেলে জয়েন করো।",
    link: "https://whatsapp.com/channel/0029Vb9hs0ZAInPjTiDNqH3X",
    linkText: "WhatsApp চ্যানেলে জয়েন করো",
    date: "2026-12-22",
  },
];

const READ_KEY = "ict-kaj-notifications-read";
const CACHE_KEY = "ict-kaj-notifications-cache";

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
