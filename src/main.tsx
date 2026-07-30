import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { seedDemoData, seedFuncionariosCliente, seedPunchesForAdemir, seedEscalaMensalForAdemir } from "./services/databaseService";

// Inicializar dados automaticamente ao carregar a aplicação
seedDemoData();
seedFuncionariosCliente();
seedPunchesForAdemir();
seedEscalaMensalForAdemir();

// Service Worker: apenas em produção (em desenvolvimento causa tela branca por cache).
if ('serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch((err) => {
        console.log('SW registration failed:', err);
      });
    });
  } else {
    // Remove qualquer service worker/cache antigo que possa servir um build quebrado.
    navigator.serviceWorker.getRegistrations().then((registrations) => {
      registrations.forEach((registration) => registration.unregister());
    });
    if ('caches' in window) {
      caches.keys().then((keys) => keys.forEach((key) => caches.delete(key)));
    }
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
