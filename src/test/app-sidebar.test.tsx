// @vitest-environment-options {"url":"https://empresa-exemplo.wfponto.com.br/"}
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { HashRouter, MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppSidebar, workspaceLocation } from '@/components/layout/AppSidebar';

const state = vi.hoisted(() => ({
  role: 'manager' as string | null,
  organization: null as { slug: string; domain_slug: string | null } | null,
  signOut: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/contexts/OrganizationContext', () => ({
  useOrganization: () => ({ activeRole: state.role, activeOrganization: state.organization }),
}));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ signOut: state.signOut }) }));
vi.mock('@/hooks/useSystemConfig', () => ({ useSystemConfig: () => ({ config: { logo: null, systemTitle: 'Ponto' } }) }));
afterEach(() => {
  cleanup();
  state.role = 'manager';
  state.organization = null;
  state.signOut.mockClear();
  window.history.replaceState(null, '', '/');
});

function sidebar(path = '/dashboard', component = <AppSidebar />) {
  return render(<MemoryRouter initialEntries={[path]}>{component}</MemoryRouter>);
}

const modules = [
  { title: 'Empresa e estrutura', links: [
    ['Empresas', '/cadastros/empresas'],
    ['Estrutura operacional', '/cadastros/estrutura-operacional'],
    ['Departamentos', '/cadastros/departamentos'],
    ['Funções', '/cadastros/funcoes'],
    ['Feriados', '/cadastros/feriados'],
  ] },
  { title: 'Pessoas e horários', links: [
    ['Horários', '/cadastros/horarios'],
    ['Funcionários', '/cadastros/funcionarios'],
    ['Funcionários desligados', '/cadastros/funcionarios-demitidos'],
  ] },
  { title: 'Planejamento e escalas', links: [
    ['Planejamento de jornada', '/movimentacoes/planejamento-jornada'],
    ['Escala mensal', '/movimentacoes/escala-mensal'],
  ] },
  { title: 'Ponto e ajustes', links: [
    ['Batidas', '/movimentacoes/batidas'],
    ['Cartão de ponto', '/cartao-ponto'],
    ['Justificativas', '/movimentacoes/justificativas'],
    ['Abonos', '/movimentacoes/abonos'],
  ] },
  { title: 'Relatórios', links: [
    ['Espelho de ponto', '/relatorios/espelho'],
    ['Resumo mensal', '/relatorios/resumo'],
    ['Horas extras', '/relatorios/extras'],
    ['Auditoria de jornada', '/relatorios/auditoria'],
    ['Resumo para escritório', '/relatorios/resumo-escritorio'],
  ] },
  { title: 'Configurações', links: [
    ['Geral', '/config/geral'],
    ['Aparência', '/config/aparencia'],
    ['Cálculo de extras', '/config/extras'],
    ['Jornada e dispositivos', '/config/rep'],
    ['Controle de acesso', '/config/usuarios'],
    ['Minha assinatura', '/config/minha-assinatura'],
    ['Backup e dados', '/config/backup'],
    ['Integrações', '/config/integracoes'],
    ['Biometria facial', '/config/biometria'],
  ] },
];

describe('navegação da empresa', () => {
  it('mostra os módulos na ordem do fluxo, com todos os destinos visíveis', () => {
    state.role = 'admin';
    sidebar();
    const navigation = screen.getByRole('navigation', { name: 'Navegação da empresa' });
    expect(within(navigation).getAllByRole('region').map(region => region.getAttribute('aria-label'))).toEqual([
      'Visão geral', 'Empresa e estrutura', 'Pessoas e horários', 'Planejamento e escalas',
      'Ponto e ajustes', 'Relatórios', 'Acessos', 'Configurações',
    ]);
    expect(within(navigation).queryAllByRole('button')).toHaveLength(0);
    expect(within(within(navigation).getByRole('region', { name: 'Ponto e ajustes' })).getAllByRole('link').map(link => link.textContent)).toEqual([
      'Batidas', 'Justificativas', 'Abonos', 'Cartão de ponto',
    ]);
    expect(within(within(navigation).getByRole('region', { name: 'Configurações' })).getAllByRole('link').map(link => link.textContent)).toEqual([
      'Geral', 'Aparência', 'Jornada e dispositivos', 'Biometria facial', 'Cálculo de extras',
      'Controle de acesso', 'Integrações', 'Backup e dados', 'Minha assinatura',
    ]);
    for (const module of modules) {
      const section = within(navigation).getByRole('region', { name: module.title });
      for (const [title, href] of module.links) {
        expect(within(section).getByRole('link', { name: title })).toHaveAttribute('href', href);
      }
    }
    expect(within(navigation).getByRole('link', { name: 'Página inicial' })).toHaveAttribute('href', '/dashboard');
    expect(within(navigation).getByRole('link', { name: 'Quiosque' })).toHaveAttribute('href', '/terminal');
    expect(within(navigation).getByRole('link', { name: 'Portal do funcionário' })).toHaveAttribute('href', '/portal');
    expect(within(navigation).getAllByRole('link')).toHaveLength(31);
    expect(screen.getByRole('link', { name: 'Ajuda' })).toHaveAttribute('href', '/ajuda');
    expect(screen.getByRole('link', { name: 'Ir para a página inicial' })).toHaveAttribute('href', '/');
  });

  it.each([
    ['auditor', false, false, false],
    ['operator', true, false, false],
    ['manager', true, true, false],
    ['admin', true, true, true],
    ['owner', true, true, true],
    ['platform_admin', true, true, true],
    [null, false, false, false],
  ])('mantém as permissões do perfil %s', (role, kiosk, management, administration) => {
    state.role = role;
    sidebar();
    expect(screen.getByRole('link', { name: 'Página inicial' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Espelho de ponto' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Portal do funcionário' })).toBeInTheDocument();
    expect(Boolean(screen.queryByRole('link', { name: 'Quiosque' }))).toBe(kiosk);
    for (const title of ['Empresa e estrutura', 'Pessoas e horários', 'Planejamento e escalas', 'Ponto e ajustes']) {
      expect(Boolean(screen.queryByRole('region', { name: title }))).toBe(management);
    }
    expect(Boolean(screen.queryByRole('region', { name: 'Configurações' }))).toBe(administration);
    expect(Boolean(screen.queryByRole('link', { name: 'Controle de acesso' }))).toBe(administration);
  });

  it('marca somente a página ativa em rotas semelhantes ou aninhadas', () => {
    sidebar('/cadastros/funcionarios-demitidos');
    expect(screen.getByRole('link', { name: 'Funcionários desligados' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Funcionários' })).not.toHaveAttribute('aria-current');
    expect(workspaceLocation('/cadastros/funcionarios/123')).toEqual({ section: 'Pessoas e horários', page: 'Funcionários' });
    expect(workspaceLocation('/movimentacoes/escala-mensal')).toEqual({ section: 'Planejamento e escalas', page: 'Escala mensal' });
    expect(workspaceLocation('/config/extras')).toEqual({ section: 'Configurações', page: 'Cálculo de extras' });
    expect(workspaceLocation('/dashboard')).toEqual({ section: 'Visão geral', page: 'Página inicial' });
    expect(workspaceLocation('/desconhecida')).toEqual({ section: 'Gestão', page: 'Área de trabalho' });
  });

  it('atualiza a página ativa ao navegar, mantendo os demais links visíveis', () => {
    function SidebarWithNavigation() {
      const navigate = useNavigate();
      return <><AppSidebar /><button onClick={() => navigate('/movimentacoes/abonos')}>Ir para abonos</button></>;
    }
    sidebar('/dashboard', <SidebarWithNavigation />);
    fireEvent.click(screen.getByRole('button', { name: 'Ir para abonos' }));
    expect(screen.getByRole('link', { name: 'Abonos' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Empresas' })).toBeInTheDocument();
  });

  it('mantém URLs HashRouter e o domínio público do quiosque', () => {
    state.organization = { slug: 'nome-interno', domain_slug: 'nome-publico' };
    window.history.replaceState(null, '', '/#/dashboard');
    render(<HashRouter><AppSidebar /></HashRouter>);
    expect(screen.getByRole('link', { name: 'Escala mensal' })).toHaveAttribute('href', '#/movimentacoes/escala-mensal');
    expect(screen.getByRole('link', { name: 'Quiosque' })).toHaveAttribute('href', 'https://nome-publico-quiosque.wfponto.com.br/');
  });

  it('encerra a sessão e retorna para a autenticação', async () => {
    function CurrentPath() {
      return <span data-testid="current-path">{useLocation().pathname}</span>;
    }
    sidebar('/dashboard', <><AppSidebar /><CurrentPath /></>);
    fireEvent.click(screen.getByRole('button', { name: 'Sair' }));
    await waitFor(() => expect(screen.getByTestId('current-path')).toHaveTextContent('/auth'));
    expect(state.signOut).toHaveBeenCalledTimes(1);
  });
});
