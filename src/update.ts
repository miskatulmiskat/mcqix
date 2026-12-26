// Auto-update v2.9.0: version check via /version.json + /notifications.json
// + service worker. One tap on "আপডেট করো" -> waiting SW skipWaiting ->
// reload; fallback clears shell caches only (book/question-image caches
// and all user data in localStorage/IndexedDB are kept) and reloads.
// Existing v2.2.0 users get this via the notifications.json version bump
// through their existing Update button; this build also shows a banner.
import { useEffect, useState } from "react";

function isNewer(remote: string, current: string): boolean {
  const parse = (v: string) => v.replace(/^v/, "").split(".").map((n) => Number(n) || 0);
  const r = parse(remote); const c = parse(current);
  for (let i = 0; i < Math.max(r.length, c.length); i++) {
    if ((r[i] ?? 0) > (c[i] ?? 0)) return true;
    if ((r[i] ?? 0) < (c[i] ?? 0)) return false;
  }
  return false;
}

export function useUpdateAvailable(currentVersion: string): boolean {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      for (const url of ["/version.json", "/notifications.json"]) {
        try {
          const res = await fetch(url, { cache: "no-cache" });
          if (!res.ok) continue;
          const data = (await res.json()) as { version?: string };
          if (!cancelled && data.version && isNewer(data.version, currentVersion)) {
            setAvailable(true);
          }
        } catch { /* offline: no banner */ }
      }
      try {
        const reg = await navigator.serviceWorker?.getRegistration();
        if (!reg) return;
        await reg.update().catch(() => {});
        if (!cancelled && reg.waiting) setAvailable(true);
        reg.addEventListener("updatefound", () => {
          const sw = reg.installing;
          sw?.addEventListener("statechange", () => {
            if (!cancelled && sw.state === "installed" && navigator.serviceWorker.controller) {
              setAvailable(true);
            }
          });
        });
      } catch { /* no SW */ }
    };
    void check();
    const onVis = () => { if (document.visibilityState === "visible") void check(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { cancelled = true; document.removeEventListener("visibilitychange", onVis); };
  }, [currentVersion]);
  return available;
}

export async function applyUpdate(): Promise<void> {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      await reg.update().catch(() => {});
      if (reg.waiting) {
        const reloaded = new Promise<void>((resolve) => {
          navigator.serviceWorker.addEventListener("controllerchange", () => resolve(), { once: true });
          window.setTimeout(resolve, 2500);
        });
        reg.waiting.postMessage({ type: "SKIP_WAITING" });
        await reloaded;
        window.location.reload();
        return;
      }
    }
  } catch { /* fall through to cache clear */ }
  try {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((k) => !k.includes("mcqix-book") && !k.includes("mcqix-qimg"))
      .map((k) => caches.delete(k)));
  } catch { /* ignore */ }
  window.location.reload();
}
