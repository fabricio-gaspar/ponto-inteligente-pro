import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import Departamentos from '@/pages/cadastros/Departamentos';
import Funcoes from '@/pages/cadastros/Funcoes';

vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
const state = vi.hoisted(() => ({ toast: vi.fn(), results: [] as Array<{ data: unknown; error: unknown }>, mutations: [] as string[] }));
vi.mock('@/components/layout', () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/contexts/OrganizationContext', () => ({ useOrganization: () => ({ activeOrganizationId: 'org-a' }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: state.toast }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: (table: string) => {
  const builder = {
    select: () => builder, eq: () => builder, order: () => builder, in: () => builder,
    delete: () => { state.mutations.push(`delete:${table}`); return builder; },
    update: () => { state.mutations.push(`update:${table}`); return builder; },
    insert: () => { state.mutations.push(`insert:${table}`); return builder; },
    maybeSingle: () => Promise.resolve(state.results.shift() || { data: null, error: null }),
    then: (resolve: (value: unknown) => unknown) => Promise.resolve(state.results.shift() || { data: [], error: null }).then(resolve),
  };
  return builder;
} } }));
afterEach(() => { cleanup(); state.results.length = 0; state.mutations.length = 0; vi.clearAllMocks(); vi.restoreAllMocks(); });

for (const fixture of [
  { label: 'departamentos', singular: 'departamento', Component: Departamentos },
  { label: 'funções', singular: 'função', Component: Funcoes },
]) {
  it(`${fixture.label}: edição acessível e exclusão depende de confirmação`, async () => {
    state.results.push({ data: [{ id: '1', codigo: 1, descricao: 'TESTE', n_folha: '', cbo: '' }], error: null });
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<fixture.Component />);
    const edit = await screen.findByRole('button', { name: `Editar ${fixture.singular} TESTE` });
    fireEvent.click(screen.getByRole('checkbox', { name: `Selecionar ${fixture.singular} TESTE` }));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    expect(window.confirm).toHaveBeenCalledOnce();
    expect(state.mutations).toHaveLength(0);
    fireEvent.click(edit);
    expect(screen.getByDisplayValue('TESTE')).toBeInTheDocument();
  });

  it(`${fixture.label}: não informa sucesso ao atualizar registro não encontrado`, async () => {
    state.results.push({ data: [{ id: '1', codigo: 1, descricao: 'TESTE', n_folha: '', cbo: '' }], error: null }, { data: null, error: null });
    render(<fixture.Component />);
    fireEvent.click(await screen.findByRole('button', { name: `Editar ${fixture.singular} TESTE` }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(state.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Erro', variant: 'destructive' })));
    expect(screen.getByDisplayValue('TESTE')).toBeInTheDocument();
  });

  it(`${fixture.label}: informa exclusão parcial quando um registro não é retornado`, async () => {
    const records = [{ id: '1', codigo: 1, descricao: 'UM', n_folha: '', cbo: '' }, { id: '2', codigo: 2, descricao: 'DOIS', n_folha: '', cbo: '' }];
    state.results.push({ data: records, error: null }, { data: [{ id: '1' }], error: null }, { data: [records[1]], error: null });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<fixture.Component />);
    fireEvent.click(await screen.findByRole('checkbox', { name: `Selecionar ${fixture.label} desta página` }));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    await waitFor(() => expect(state.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Exclusão parcial', description: '1 excluído(s); 1 não puderam ser excluído(s).' })));
    expect(screen.getByText('DOIS')).toBeInTheDocument();
  });

  it(`${fixture.label}: pesquisar retorna à primeira página`, async () => {
    const records = Array.from({ length: 11 }, (_, index) => ({ id: String(index), codigo: index + 1, descricao: `ITEM ${index + 1}`, n_folha: '', cbo: '' }));
    state.results.push({ data: records, error: null });
    render(<fixture.Component />);
    fireEvent.click(await screen.findByRole('button', { name: 'Próxima página' }));
    expect(screen.getByText('ITEM 11')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: `Pesquisar ${fixture.label}` }), { target: { value: 'ITEM 1' } });
    expect(screen.getByText('Página 1 de 1')).toBeInTheDocument();
    expect(screen.getByText('ITEM 1')).toBeInTheDocument();
  });

  it(`${fixture.label}: falha de carga permite tentar novamente`, async () => {
    state.results.push({ data: null, error: new Error('falha') }, { data: [], error: null });
    render(<fixture.Component />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar');
    expect(screen.getByRole('button', { name: 'Adicionar' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Adicionar' })).toBeEnabled());
  });
}
