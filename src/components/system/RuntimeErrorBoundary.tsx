import { Component, type ErrorInfo, type ReactNode } from "react";
import { clearApplicationRuntimeCache } from "@/services/serviceWorker";

type RuntimeErrorBoundaryProps = {
  children: ReactNode;
};

type RuntimeErrorBoundaryState = {
  hasError: boolean;
};

export class RuntimeErrorBoundary extends Component<
  RuntimeErrorBoundaryProps,
  RuntimeErrorBoundaryState
> {
  state: RuntimeErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): RuntimeErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Erro não tratado na interface", error, info);
  }

  private recover = async () => {
    await clearApplicationRuntimeCache();
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <main className="min-h-screen bg-slate-50 px-6 py-12 text-slate-900">
        <section
          className="mx-auto mt-[10vh] max-w-lg rounded-2xl border border-slate-200 bg-white p-8 shadow-sm"
          role="alert"
        >
          <p className="text-sm font-semibold uppercase tracking-wide text-primary">
            PontoWeb Pro
          </p>
          <h1 className="mt-3 text-2xl font-bold">
            Não foi possível abrir esta tela
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            Uma versão antiga pode ter permanecido no navegador. Atualize os
            arquivos locais para carregar a versão mais recente com segurança.
          </p>
          <button
            type="button"
            onClick={() => void this.recover()}
            className="mt-6 w-full rounded-lg bg-primary px-4 py-3 font-semibold text-primary-foreground transition-opacity hover:opacity-90"
          >
            Limpar cache e recarregar
          </button>
        </section>
      </main>
    );
  }
}

