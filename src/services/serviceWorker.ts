import { allowApplicationWorker } from './serviceWorkerPolicy';
const APP_CACHE_PREFIX = "pontowebpro-";
const RELOAD_GUARD_KEY = "pontowebpro-sw-reloaded";

export async function clearApplicationRuntimeCache(): Promise<void> {
  if ("serviceWorker" in navigator) {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(registrations.filter((registration) =>
      [registration.active, registration.waiting, registration.installing].some((worker) =>
        worker && new URL(worker.scriptURL).pathname === '/sw.js',
      ),
    ).map((registration) => registration.unregister()));
  }

  if ("caches" in window) {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((key) => key.startsWith(APP_CACHE_PREFIX))
        .map((key) => caches.delete(key)),
    );
  }
}

async function registerProductionServiceWorker(): Promise<void> {
  const hadController = Boolean(navigator.serviceWorker.controller);

  if (hadController) {
    navigator.serviceWorker.addEventListener(
      "controllerchange",
      () => {
        if (sessionStorage.getItem(RELOAD_GUARD_KEY)) return;
        sessionStorage.setItem(RELOAD_GUARD_KEY, "true");
        window.location.reload();
      },
      { once: true },
    );
  }

  const registration = await navigator.serviceWorker.register("/sw.js", {
    updateViaCache: "none",
  });

  await registration.update();
  registration.waiting?.postMessage({ type: "SKIP_WAITING" });

  window.setTimeout(() => {
    sessionStorage.removeItem(RELOAD_GUARD_KEY);
  }, 30_000);
}

export function initializeServiceWorker(): void {
  if (!("serviceWorker" in navigator)) return;

  if (import.meta.env.PROD && allowApplicationWorker(window.location.hostname, window.location.search, window.self !== window.top)) {
    window.addEventListener(
      "load",
      () => {
        void registerProductionServiceWorker().catch((error) => {
          console.warn("Falha ao atualizar o modo offline", error);
        });
      },
      { once: true },
    );
    return;
  }

  void clearApplicationRuntimeCache().catch((error) => {
    console.warn("Falha ao limpar o cache de desenvolvimento", error);
  });
}

