import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import BackupConfig from '@/pages/config/BackupConfig';

const state = vi.hoisted(() => ({ sync: vi.fn(), results: {} as Record<string, { count: number | null; error: unknown }> }));
vi.mock('@/components/layout', () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/contexts/OrganizationContext', () => ({ useOrganization: () => ({ activeOrganizationId: 'org-a' }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/services/offlineStorage', () => ({ getSyncStatus: state.sync }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: (table: string) => ({ select: () => ({ eq: () => Promise.resolve(state.results[table]) }) }) } }));
afterEach(() => { cleanup(); vi.clearAllMocks(); state.results = {}; });

it('distingue consulta indisponível de contagem zero, inclusive na fila offline', async () => {
  state.results = {
    employees: { count: null, error: new Error('indisponível') },
    companies: { count: 1, error: null },
    punches: { count: 0, error: null },
    schedules: { count: 2, error: null },
  };
  state.sync.mockRejectedValue(new Error('armazenamento indisponível'));
  render(<BackupConfig />);
  await waitFor(() => expect(screen.getByText('1')).toBeInTheDocument());
  expect(screen.getByText('0')).toBeInTheDocument();
  expect(screen.getAllByText('Indisponível')).toHaveLength(1);
  expect(screen.getByText('indisponível')).toBeInTheDocument();
  expect(screen.getByText(/Última sincronização:/)).toHaveTextContent('indisponível');
  expect(screen.getByText(/não um backup restaurável/)).toBeInTheDocument();
  expect(screen.queryByText(/Lovable Cloud/)).not.toBeInTheDocument();
});
