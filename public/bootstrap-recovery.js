(function bootstrapRecovery() {
  const RECOVERY_DELAY_MS = 12_000;
  const APP_CACHE_PREFIX = "pontowebpro-";

  window.setTimeout(function showRecovery() {
    const root = document.getElementById("root");
    if (!root || root.dataset.appReady === "true") return;

    root.innerHTML = [
      '<main style="min-height:100vh;display:grid;place-items:center;background:#f8fafc;padding:24px;font-family:system-ui,sans-serif;color:#0f172a">',
      '<section role="alert" style="width:min(100%,480px);border:1px solid #e2e8f0;border-radius:16px;background:#fff;padding:32px;box-shadow:0 4px 20px rgba(15,23,42,.08)">',
      '<strong style="color:#0891b2">PontoWeb Pro</strong>',
      '<h1 style="font-size:24px;margin:12px 0">A atualização não foi carregada</h1>',
      '<p style="line-height:1.6;color:#475569">Limpe os arquivos antigos deste sistema e carregue novamente a versão publicada.</p>',
      '<button id="bootstrap-recovery-button" type="button" style="width:100%;margin-top:20px;border:0;border-radius:10px;background:#0891b2;color:#fff;padding:12px;font-weight:700;cursor:pointer">Limpar cache e recarregar</button>',
      "</section>",
      "</main>",
    ].join("");

    document
      .getElementById("bootstrap-recovery-button")
      ?.addEventListener("click", async function recover() {
        if ("serviceWorker" in navigator) {
          const registrations = await navigator.serviceWorker.getRegistrations();
          await Promise.all(
            registrations.map(function unregister(registration) {
              return registration.unregister();
            }),
          );
        }

        if ("caches" in window) {
          const keys = await caches.keys();
          await Promise.all(
            keys
              .filter(function isApplicationCache(key) {
                return key.startsWith(APP_CACHE_PREFIX);
              })
              .map(function removeCache(key) {
                return caches.delete(key);
              }),
          );
        }

        window.location.reload();
      });
  }, RECOVERY_DELAY_MS);
})();

