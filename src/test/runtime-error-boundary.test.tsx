import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RuntimeErrorBoundary } from "@/components/system/RuntimeErrorBoundary";

const BrokenScreen = () => {
  throw new Error("falha de teste");
};

describe("RuntimeErrorBoundary", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("substitui uma falha de renderização por uma recuperação visível", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const suppressExpectedError = (event: ErrorEvent) => event.preventDefault();
    window.addEventListener("error", suppressExpectedError);

    render(
      <RuntimeErrorBoundary>
        <BrokenScreen />
      </RuntimeErrorBoundary>,
    );

    window.removeEventListener("error", suppressExpectedError);
    expect(
      screen.getByRole("heading", { name: "Não foi possível abrir esta tela" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Limpar cache e recarregar" }),
    ).toBeInTheDocument();
  });

  it("mantém a interface normal quando não existe erro", () => {
    render(
      <RuntimeErrorBoundary>
        <p>Sistema disponível</p>
      </RuntimeErrorBoundary>,
    );

    expect(screen.getByText("Sistema disponível")).toBeInTheDocument();
  });
});
