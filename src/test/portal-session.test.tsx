import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PortalProvider, usePortal } from '@/contexts/PortalContext';
function SessionProbe() {
  const portal = usePortal();
  return <><span>{portal.isAuthenticated ? 'Session active' : 'Session cleared'}</span><button onClick={() => void portal.logout().catch(() => {})}>Logout</button><button onClick={() => void portal.portalFetch('documentos').catch(() => {})}>Read</button></>;
}
beforeEach(() => { sessionStorage.setItem('portal_session', JSON.stringify({ employee: { id: 'employee-test', nome: 'Test' }, token: 'synthetic-test-token', expiresAt: new Date(Date.now() + 60000).toISOString() })); });
afterEach(() => { cleanup(); sessionStorage.clear(); vi.unstubAllGlobals(); });
describe('portal revocation', () => {
 it('clears private data immediately on logout without waiting for the network', async () => {
   vi.stubGlobal('fetch', vi.fn().mockImplementation(() => new Promise(() => {})));
   render(<PortalProvider><SessionProbe /></PortalProvider>);
   expect(screen.getByText('Session active')).toBeInTheDocument();
   fireEvent.click(screen.getByRole('button', { name: 'Logout' }));
   expect(screen.getByText('Session cleared')).toBeInTheDocument();
   expect(sessionStorage.getItem('portal_session')).toBeNull();
 });
 it('clears a revoked session on a server denial', async () => {
   vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({ error: 'Revoked', code: 'INVALID_PORTAL_SESSION' }) }));
   render(<PortalProvider><SessionProbe /></PortalProvider>);
   await waitFor(() => expect(screen.getByText('Session cleared')).toBeInTheDocument());
   expect(sessionStorage.getItem('portal_session')).toBeNull();
 });
});
