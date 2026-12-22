import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { afterEach, expect, it } from 'vitest';
import { CompanySettingsNavigation } from '@/components/layout/CompanySettingsNavigation';
import { companySettings, isCompanySettingsPath } from '@/components/layout/settingsDestinations';

afterEach(cleanup);

it('exibe as configurações em navegação horizontal e mantém assinatura separada', () => {
  function Navigate() {
    const navigate = useNavigate();
    return <button onClick={() => navigate('/config/biometria')}>Biometria</button>;
  }
  render(<MemoryRouter initialEntries={['/config/geral']}><CompanySettingsNavigation /><Navigate /></MemoryRouter>);
  expect(screen.getByRole('link', { name: 'Geral' })).toHaveAttribute('aria-current', 'page');
  expect(screen.getAllByRole('link')).toHaveLength(companySettings.length);
  expect(screen.queryByRole('link', { name: 'Minha assinatura' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Biometria' }));
  expect(screen.getByRole('link', { name: 'Biometria facial' })).toHaveAttribute('aria-current', 'page');
  expect(isCompanySettingsPath('/config/minha-assinatura')).toBe(false);
});
