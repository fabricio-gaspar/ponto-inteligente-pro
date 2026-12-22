import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { CompanySettingsNavigation } from '@/components/layout/CompanySettingsNavigation';
import { companySettings, isCompanySettingsPath } from '@/components/layout/settingsDestinations';
import { OrganizationIdentifier } from '@/components/layout/OrganizationIdentifier';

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

it('mostra o identificador completo da empresa para suporte', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  render(<OrganizationIdentifier id="12345678-1234-1234-1234-123456789abc" />);
  fireEvent.click(screen.getByRole('button', { name: 'Consultar ID da empresa' }));
  expect(screen.getByLabelText('Identificador completo da empresa')).toHaveValue('12345678-1234-1234-1234-123456789abc');
  fireEvent.click(screen.getByRole('button', { name: 'Copiar ID' }));
  expect(writeText).toHaveBeenCalledWith('12345678-1234-1234-1234-123456789abc');
  expect(await screen.findByRole('button', { name: 'Copiado' })).toBeInTheDocument();
});
