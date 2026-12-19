import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useAppearanceConfig, useApplyAppearance } from '@/hooks/useAppearanceConfig';

const state = vi.hoisted(() => ({ organization: 'a' as string | null }));
vi.mock('@/contexts/OrganizationContext', () => ({
  useOrganization: () => ({ activeOrganizationId: state.organization }),
}));
function Preview() {
  const { config, save } = useAppearanceConfig();
  useApplyAppearance();
  return <><p>{config.primaryColor}</p><button onClick={() => save({primaryColor:'142 76% 36%', darkMode:true, fontSize:'large'})}>Salvar</button></>;
}
afterEach(() => { cleanup(); localStorage.clear(); state.organization = 'a'; });

it('restaura a aparência de cada organização sem importar a preferência global antiga', () => {
  localStorage.setItem('pontowebpro_aparencia_config', JSON.stringify({primaryColor:'0 84% 60%'}));
  const view = render(<Preview />);
  expect(screen.getByText('210 10% 26%')).toBeInTheDocument();
  act(() => screen.getByRole('button', {name:'Salvar'}).click());
  expect(document.documentElement.classList.contains('dark')).toBe(true);
  state.organization = 'b';
  view.rerender(<Preview />);
  expect(screen.getByText('210 10% 26%')).toBeInTheDocument();
  expect(document.documentElement.classList.contains('dark')).toBe(false);
  state.organization = 'a';
  view.rerender(<Preview />);
  expect(screen.getByText('142 76% 36%')).toBeInTheDocument();
});
