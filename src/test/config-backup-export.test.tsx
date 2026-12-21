import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import BackupConfig from '@/pages/config/BackupConfig';

const state = vi.hoisted(() => ({ download: vi.fn(), toast: vi.fn(), failTable: '' }));
vi.mock('@/components/layout', () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/contexts/OrganizationContext', () => ({ useOrganization: () => ({ activeOrganizationId: 'org-a' }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: state.toast }) }));
vi.mock('@/services/offlineStorage', () => ({ getSyncStatus: async () => ({ pending: 0, lastSync: null }) }));
vi.mock('@/services/commercialAccessService', () => ({ requireCommercialFeature: async () => undefined }));
vi.mock('@/services/downloadBlob', () => ({ downloadBlob: state.download }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: (table: string) => ({
  select: (_columns: string, options?: { head?: boolean }) => ({
    eq: (column: string, organization: string) => {
      const rows = [{ id: `${table}-a`, organization_id: 'org-a' }, { id: `${table}-b`, organization_id: 'org-b' }]
        .filter(row => column === 'organization_id' && row.organization_id === organization);
      if (options?.head) return Promise.resolve({ count: rows.length, error: null });
      return { order: () => ({ range: async (from: number, to: number) => state.failTable === table
        ? { data: null, error: new Error('Falha simulada') }
        : { data: rows.slice(from, to + 1), error: null } }) };
    },
  }),
}) } }));

beforeEach(() => { state.download.mockReset(); state.toast.mockReset(); state.failTable = ''; });
afterEach(cleanup);

async function blobText(blob: Blob) {
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

it('exporta os cinco conjuntos apenas da organização ativa', async () => {
  render(<BackupConfig />);
  fireEvent.click(screen.getByRole('button', { name: 'Exportar JSON' }));
  await waitFor(() => expect(state.download).toHaveBeenCalledTimes(1));
  const [blob, filename] = state.download.mock.calls[0] as [Blob, string];
  const exported = JSON.parse(await blobText(blob));
  expect(filename).toMatch(/^ponto_export_\d{4}-\d{2}-\d{2}\.json$/);
  expect(exported.organizationId).toBe('org-a');
  expect(exported.scope).toBe('partial-administrative-export-not-restorable-backup');
  for (const table of ['employees', 'companies', 'punches', 'schedules', 'holidays']) {
    expect(exported.data[table]).toEqual([{ id: `${table}-a`, organization_id: 'org-a' }]);
  }
});

it('não entrega arquivo incompleto quando uma das consultas falha', async () => {
  state.failTable = 'punches';
  render(<BackupConfig />);
  fireEvent.click(screen.getByRole('button', { name: 'Exportar JSON' }));
  await waitFor(() => expect(state.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Falha na exportação', variant: 'destructive' })));
  expect(state.download).not.toHaveBeenCalled();
  expect(state.toast).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'Exportação concluída' }));
});
