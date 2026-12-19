import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';

const state = vi.hoisted(() => ({ organization: 'a' }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user' }, role: 'admin', loading: false }) }));
vi.mock('@/contexts/OrganizationContext', () => ({ useOrganization: () => ({ activeOrganization: { id: state.organization }, activeRole: 'owner', loading: false, error: null }) }));
vi.mock('react-router-dom', () => ({ Navigate: () => null }));
afterEach(() => { cleanup(); state.organization = 'a'; });

function Page() {
  const [value, setValue] = useState('');
  return <input aria-label="Dados da página" value={value} onChange={event => setValue(event.target.value)} />;
}
it('descarta estado anterior quando a organização ativa muda', () => {
  const view = render(<ProtectedRoute><Page /></ProtectedRoute>);
  fireEvent.change(screen.getByLabelText('Dados da página'), { target: { value: 'dado da empresa A' } });
  state.organization = 'b';
  view.rerender(<ProtectedRoute><Page /></ProtectedRoute>);
  expect(screen.getByLabelText('Dados da página')).toHaveValue('');
});
