"use client";

import { useEffect } from "react";

/** Registruje service worker (offline režim). Ve vývoji se nepoužívá, aby necachoval změny. */
export function ServiceWorkerRegistration() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Bez service workeru aplikace funguje dál, jen bez offline režimu.
    });
  }, []);
  return null;
}
