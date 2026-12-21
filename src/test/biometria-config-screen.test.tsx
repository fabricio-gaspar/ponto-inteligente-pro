import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { HashRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BiometriaConfig from '@/pages/config/BiometriaConfig';

const backend = vi.hoisted(() => ({ from: vi.fn(), invoke: vi.fn() }));

vi.mock('@/components/layout', () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: backend.from, functions: { invoke: backend.invoke } },
}));

function renderScreen() {
  return render(
    <HashRouter>
      <Routes>
        <Route path="/config/biometria" element={<BiometriaConfig />} />
        <Route path="/config/rep" element={<h1>Configuração de Jornada</h1>} />
      </Routes>
    </HashRouter>,
  );
}

beforeEach(() => {
  window.location.hash = '#/config/biometria';
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.location.hash = '';
});

describe('configuração de biometria', () => {
  it('explica a validação UniFace e distingue os limites do motor dos critérios de identificação', async () => {
    renderScreen();

    expect(await screen.findByRole('heading', { name: 'Biometria Facial' })).toBeInTheDocument();
    expect(screen.getByText(/UniFace no servidor/)).toBeInTheDocument();
    expect(screen.getByText(/limites de verificação facial e vivacidade/)).toHaveTextContent(
      'não podem ser consultados ou alterados nesta tela',
    );
    expect(screen.getByText(/identificação sem matrícula usa critérios adicionais/)).toBeInTheDocument();
    expect(screen.queryByText(/AWS/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/compara somente o funcionário identificado pela matrícula/i)).not.toBeInTheDocument();
  });

  it('encaminha à configuração efetiva do quiosque preservando as rotas com hash', async () => {
    renderScreen();

    const link = await screen.findByRole('link', { name: /Jornada e dispositivos/ });
    expect(link).toHaveAttribute('href', '#/config/rep');
    fireEvent.click(link);
    expect(screen.getByRole('heading', { name: 'Configuração de Jornada' })).toBeInTheDocument();
  });

  it('não oferece controles inoperantes nem ações para regravar configurações ou fotos', async () => {
    renderScreen();

    await screen.findByRole('heading', { name: 'Biometria Facial' });
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /salvar|normalizar/i })).not.toBeInTheDocument();
    expect(screen.getByText(/não há ação de normalização ou recorte em lote/)).toBeInTheDocument();
    expect(backend.from).not.toHaveBeenCalled();
    expect(backend.invoke).not.toHaveBeenCalled();
  });
});
