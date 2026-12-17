import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppSidebar } from '@/components/layout/AppSidebar';

const state = vi.hoisted(() => ({ role: 'manager' }));
vi.mock('@/contexts/OrganizationContext', () => ({ useOrganization: () => ({ activeRole: state.role }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ signOut: vi.fn() }) }));
vi.mock('@/hooks/useSystemConfig', () => ({ useSystemConfig: () => ({ config: { logo: null, systemTitle: 'Ponto' } }) }));
afterEach(() => { cleanup(); state.role = 'manager'; });

function sidebar(path = '/dashboard', component = <AppSidebar />) {
  return render(<MemoryRouter initialEntries={[path]}>{component}</MemoryRouter>);
}

describe('navegação da empresa', () => {
  it('agrupa o fluxo de cadastro e jornada sem mudar os destinos', () => {
    sidebar();
    fireEvent.click(screen.getByRole('button', { name: 'Pessoas e horários' }));
    expect(screen.getByRole('link', { name: 'Horários' })).toHaveAttribute('href', '/cadastros/horarios');
    expect(screen.getByRole('link', { name: 'Funcionários' })).toHaveAttribute('href', '/cadastros/funcionarios');
    fireEvent.click(screen.getByRole('button', { name: 'Ponto e jornada' }));
    expect(screen.getByRole('link', { name: 'Cartão de ponto' })).toHaveAttribute('href', '/cartao-ponto');
    expect(screen.getByRole('link', { name: 'Justificativas' })).toHaveAttribute('href', '/movimentacoes/justificativas');
    expect(screen.queryByRole('button', { name: 'Configurações' })).toBeNull();
  });

  it('mantém os acessos visíveis conforme o perfil', () => {
    state.role = 'auditor';
    sidebar();
    expect(screen.getByRole('button', { name: 'Relatórios' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Portal do funcionário' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Quiosque' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ponto e jornada' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Configurações' })).toBeNull();
  });

  it('mantém o quiosque para operadores e configurações somente para administradores', () => {
    state.role = 'operator';
    const view = sidebar();
    expect(screen.getByRole('link', { name: 'Quiosque' })).toHaveAttribute('href', '/terminal');
    expect(screen.queryByRole('button', { name: 'Pessoas e horários' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Configurações' })).toBeNull();
    view.unmount();
    state.role = 'admin';
    sidebar('/config/extras');
    expect(screen.getByRole('link', { name: 'Cálculo de extras' })).toHaveAttribute('aria-current', 'page');
  });

  it('abre o módulo correto para a rota de funcionários desligados', () => {
    sidebar('/cadastros/funcionarios-demitidos');
    expect(screen.getByRole('link', { name: 'Funcionários desligados' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Funcionários' })).not.toHaveAttribute('aria-current');
  });

  it('expande o menu recolhido ao abrir um módulo', () => {
    function CollapsedSidebar() {
      const [collapsed, setCollapsed] = React.useState(true);
      return <AppSidebar collapsed={collapsed} onToggle={() => setCollapsed(false)} />;
    }
    sidebar('/dashboard', <CollapsedSidebar />);
    fireEvent.click(screen.getByRole('button', { name: 'Ponto e jornada' }));
    expect(screen.getByRole('link', { name: 'Cartão de ponto' })).toHaveAttribute('href', '/cartao-ponto');
  });
});
