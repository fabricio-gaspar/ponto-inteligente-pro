import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PortalCartaoPonto from '@/pages/portal/PortalCartaoPonto';
const portalFetch = vi.hoisted(() => vi.fn());
const employee = vi.hoisted(() => ({ id: 'employee-test' }));
vi.mock('@/contexts/PortalContext', () => ({ usePortal: () => ({ employee, portalFetch }) }));
afterEach(() => { cleanup(); portalFetch.mockReset(); });
describe('personal timecard signature', () => {
 it('requires reading and password confirmation before sending the personal signature', async () => {
  portalFetch.mockImplementation(async (action: string) => {
   if (action === 'assinaturas') return [{ closureId: 'closure-test', ano: 2026, mes: 12, assinatura: null }];
   if (action === 'cartao-ponto') return { timecard: { rows: [{ day: '01', weekday: 'Ter', e1: '08:00', s1: '12:00', e2: '13:00', s2: '17:00', e3: '', s3: '' }] } };
   if (action === 'assinar') return { signature: { id: 'signature-test', timestamp: '2026-12-11T10:00:00Z', hash: 'test' } };
  });
  render(<PortalCartaoPonto />);
  const sign = await screen.findByRole('button', { name: 'Assinar' });
  await screen.findByText('08:00');
  fireEvent.change(screen.getByLabelText('Senha para assinar espelho'), { target: { value: 'synthetic-test-password' } });
  expect(sign).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Li o espelho e confirmo minha assinatura' }));
  expect(sign).toBeEnabled();
  fireEvent.click(sign);
  await waitFor(() => expect(portalFetch).toHaveBeenCalledWith('assinar', { closureId: 'closure-test', senha: 'synthetic-test-password', confirmed: true }));
  await screen.findByText('Espelho assinado eletronicamente');
 });
});
