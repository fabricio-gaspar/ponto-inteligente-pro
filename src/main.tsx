import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import RecoveryCallback from "./pages/RecoveryCallback";
import "./index.css";
import "./portal-design.css";
import { RuntimeErrorBoundary } from "@/components/system/RuntimeErrorBoundary";
import { initializeServiceWorker } from "@/services/serviceWorker";

initializeServiceWorker();

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error("Elemento raiz da aplicação não encontrado");
}

createRoot(rootElement).render(
  <StrictMode>
    <RuntimeErrorBoundary>
      {window.location.pathname === "/auth-recovery" ? <RecoveryCallback /> : <App />}
    </RuntimeErrorBoundary>
  </StrictMode>
);

rootElement.dataset.appReady = "true";
