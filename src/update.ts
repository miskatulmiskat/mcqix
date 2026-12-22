// Auto-update: version check via /notifications.json + service worker.
// Tap "Update করুন" -> waiting SW skipWaiting -> reload; fallback clears
// shell caches (book/question images kept) and reloads to latest.
import { useEffect, useState } from "react";

export function useUpdateAvailable(currentVersion: string): boolean {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      try {
        const res = await fetch("/notifications.json", { cache: "no-cache" });
        if (!res.ok) return;
        const data = (await res.json()) as { version?: string };
        if (!cancelled && data.version && data.version !== currentVersion.replace(/^v/, "")) {
          setAvailable(true);
        }
      } catch { /* offline: no banner */ }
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
