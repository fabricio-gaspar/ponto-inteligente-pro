import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import FuncionarioForm from '@/pages/cadastros/FuncionarioForm';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), update: vi.fn(), toast: vi.fn(), requested: false, pending: false }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'manager' } }) }));
vi.mock('@/contexts/OrganizationContext', () => ({ useOrganization: () => ({ activeOrganizationId: 'tenant-a' }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }) }));
vi.mock('@/components/layout', () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/components/funcionario/TabDadosAdicionais', () => ({ TabDadosAdicionais: () => null }));
vi.mock('@/components/funcionario/TabCentral', () => ({ TabCentral: () => null }));
vi.mock('@/components/funcionario/TabAfastamentos', () => ({ TabAfastamentos: () => null }));
vi.mock('@/components/funcionario/TabArquivos', () => ({ TabArquivos: () => null }));
vi.mock('@/components/funcionario/TabEquipamentos', () => ({ TabEquipamentos: () => null }));
vi.mock('@/components/funcionario/BiometricReferenceCapture', () => ({ BiometricReferenceCapture: () => null }));
vi.mock('@/components/ui/select', () => ({
  Select: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SelectTrigger: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SelectItem: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: mocks.rpc,
    from: (table: string) => {
      const employee = { id: 'employee-a', nome: 'Pessoa', cpf: '123', numero_folha: '1', matricula: '1', empresa_id: 'company-a', horario_id: 'schedule-a', foto_base64: 'foto', facial_enabled: mocks.requested, biometric_requested: mocks.requested || mocks.pending, ativo: true };
      const data = table === 'employees' ? employee : table === 'companies' ? [{ id: 'company-a', nome: 'Empresa' }] : table === 'schedules' ? [{ id: 'schedule-a', descricao: 'Horário' }] : table === 'biometric_administrative_authorizations' ? (mocks.requested ? { id: 'authorization' } : null) : table === 'biometric_consents' || table === 'audit_logs' ? null : [];
      const result = { data, error: null };
      const query = {
        select: () => query, eq: () => query, is: () => query, order: () => query, limit: () => query,
        update: (data: unknown) => { mocks.update(data); return query; },
        maybeSingle: async () => result,
        then: (resolve: (value: typeof result) => unknown) => Promise.resolve(result).then(resolve),
      };
      return query;
    },
  },
}));

beforeEach(() => {
  mocks.rpc.mockReset(); mocks.update.mockReset(); mocks.toast.mockReset(); mocks.requested = false; mocks.pending = false;
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
});

async function prepare(justification = 'Justificativa administrativa') {
  render(<MemoryRouter initialEntries={['/cadastros/funcionarios/employee-a']}><Routes><Route path="/cadastros/funcionarios/:id" element={<FuncionarioForm />} /><Route path="/cadastros/funcionarios" element={<p>Lista de funcionários</p>} /></Routes></MemoryRouter>);
  await screen.findByDisplayValue('Pessoa');
  fireEvent.mouseDown(screen.getByRole('tab', { name: /biometrias/i }), { button: 0, ctrlKey: false });
  fireEvent.click(await screen.findByRole('switch', { name: 'Habilitar biometria facial administrativamente' }));
  fireEvent.change(screen.getByLabelText(mocks.requested ? 'Motivo da revogação' : 'Fundamento ou justificativa para autorização'), { target: { value: justification } });
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
}

it('salva o cadastro e envia a escolha administrativa pela RPC, sem gravar consentimento', async () => {
  mocks.rpc.mockResolvedValue({ error: null });
  await prepare();
  await screen.findByText('Lista de funcionários');
  expect(mocks.rpc).toHaveBeenCalledWith('set_biometric_administrative_authorization', { p_organization_id: 'tenant-a', p_employee_id: 'employee-a', p_authorize: true, p_legal_basis: 'Justificativa administrativa', p_revocation_reason: null });
  expect(mocks.update).toHaveBeenCalledOnce();
  expect(mocks.update.mock.calls[0][0]).not.toHaveProperty('biometric_requested');
  expect(mocks.update.mock.calls[0][0]).not.toHaveProperty('facial_enabled');
  expect(mocks.update.mock.calls[0][0]).not.toHaveProperty('consentimento');
});

it('envia a revogação com motivo, sem alterar consentimentos pessoais', async () => {
  mocks.requested = true;
  mocks.rpc.mockResolvedValue({ error: null });
  await prepare('Motivo administrativo');
  await screen.findByText('Lista de funcionários');
  expect(mocks.rpc).toHaveBeenCalledWith('set_biometric_administrative_authorization', { p_organization_id: 'tenant-a', p_employee_id: 'employee-a', p_authorize: false, p_legal_basis: null, p_revocation_reason: 'Motivo administrativo' });
  expect(mocks.update.mock.calls[0][0]).not.toHaveProperty('facial_enabled');
});

it('não salva quando a justificativa contém apenas espaços', async () => {
  await prepare('   ');
  expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Justificativa necessária' }));
  expect(mocks.update).not.toHaveBeenCalled();
  expect(mocks.rpc).not.toHaveBeenCalled();
});

it('informa salvamento parcial quando a RPC falha', async () => {
  mocks.rpc.mockResolvedValue({ error: { message: 'indisponível' } });
  await prepare();
  await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Cadastro salvo; biometria não confirmada', variant: 'destructive' })));
  expect(mocks.update).toHaveBeenCalledOnce();
  expect(screen.queryByText('Lista de funcionários')).not.toBeInTheDocument();
});

it('permite ativar pedido antigo pendente sem tratá-lo como autorização', async () => {
  mocks.pending = true;
  mocks.rpc.mockResolvedValue({ error: null });
  await prepare();
  await screen.findByText('Lista de funcionários');
  expect(mocks.rpc).toHaveBeenCalledWith('set_biometric_administrative_authorization', expect.objectContaining({p_authorize: true}));
});
