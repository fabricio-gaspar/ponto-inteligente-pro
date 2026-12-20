import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import Master from '@/pages/master/Master';

const mock = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'test-user' }, loading: false, signOut: vi.fn() }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: mock.rpc, functions: { invoke: vi.fn() } } }));
afterEach(() => { cleanup(); mock.rpc.mockReset(); });

it('permite editar a minuta e salva apenas como rascunho', async () => {
  mock.rpc.mockImplementation(async (_name, args) => {
    if (args.p_action === 'session') return { data: { user_id: 'test-user', name: 'Teste', role: 'admin', permissions: ['contracts.read', 'contracts.write'] }, error: null };
    if (args.p_action === 'customers.list') return { data: { items: [{ id: 'org-teste', nome: 'Cliente fictício' }], total: 1 }, error: null };
    return { data: { items: [] }, error: null };
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/master/contratos']}><Routes><Route path="/master/*" element={<Master/>}/></Routes></MemoryRouter></QueryClientProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'Novo contrato' }));
  const content = screen.getByLabelText('Conteúdo do contrato') as HTMLTextAreaElement;
  expect(content.value).toContain('12 (doze) meses');
  expect(content.value).toContain('cancelar a qualquer momento, sem multa');
  expect(content.value).toContain('R$ 6,99');
  expect(content.value).toContain('pagamento mensal antecipado');
  expect(content.value).toContain('REVISÃO JURÍDICA PENDENTES');
  const edited = `${content.value}\nTexto editado para o cliente.`;
  fireEvent.change(content, { target: { value: edited } });
  fireEvent.change(screen.getByLabelText('Cliente'), { target: { value: 'org-teste' } });
  fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Contrato de teste' } });
  fireEvent.click(screen.getByRole('button', { name: 'Salvar rascunho' }));
  await waitFor(() => expect(mock.rpc).toHaveBeenCalledWith('master_saas', { p_action: 'contracts.create', p_payload: { organization_id: 'org-teste', title: 'Contrato de teste', content: edited } }));
  expect(mock.rpc.mock.calls.some(([, args]) => args.p_action === 'contracts.offer')).toBe(false);
});
