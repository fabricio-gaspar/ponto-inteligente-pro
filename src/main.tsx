// Force Vite dep cache invalidation
import React from "react";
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

// Register Service Worker for offline support
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.log('SW registration failed:', err);
    });
  });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
