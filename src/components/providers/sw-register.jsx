"use client";

import { useEffect } from "react";

export function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV !== "production") return; // keep dev reloads simple
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return null;
}
