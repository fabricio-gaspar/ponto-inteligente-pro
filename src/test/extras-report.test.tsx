import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ employees: vi.fn(), generate: vi.fn(), toast: vi.fn() }));
vi.mock('@/components/layout', () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }) }));
vi.mock('@/services/databaseService', () => ({ getEmployees: mocks.employees }));
vi.mock('@/services/downloadBlob', () => ({ downloadBlob: vi.fn() }));
vi.mock('@/services/commercialAccessService', () => ({ requireCommercialFeature: vi.fn() }));
vi.mock('@/services/exportService', () => ({ csvRow: () => '' }));
vi.mock('@/services/timecardService', () => ({
  generateTimecard: mocks.generate,
  getExtrasBreakdown: (card: { minutes: number }) => ({ ex50: `${String(card.minutes / 60).padStart(2, '0')}:00`, ex70: '', ex100: '', total: '', minutos: { ex50: card.minutes, ex70: 0, ex100: 0, total: card.minutes } }),
  getTotalsByDayType: () => ({}),
}));
vi.mock('@/components/ui/select', () => ({
  Select: ({ value, onValueChange, children }: { value: string; onValueChange: (value: string) => void; children: React.ReactNode }) => <select value={value} onChange={(event) => onValueChange(event.target.value)}>{children}</select>,
  SelectTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  SelectItem: ({ value }: { value: string }) => <option value={value}>{value}</option>,
}));

import Extras from '@/pages/relatorios/Extras';

beforeEach(() => {
  mocks.employees.mockResolvedValue([{ id: 'employee', nome: 'Pessoa Sintética', matricula: '001', ativo: true }]);
  mocks.generate.mockReset();
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('relatório de horas extras', () => {
  it('não apresenta totais fictícios e bloqueia exportação quando o cálculo falha', async () => {
    mocks.generate.mockRejectedValue(new Error('erro sintético'));
    render(<Extras />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível calcular');
    expect(screen.queryByText('Extras 50%')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Exportar/ })).toBeDisabled();
  });

  it('aponta para a configuração vigente e oferece o próximo ano', async () => {
    mocks.generate.mockResolvedValue({ minutes: 60 });
    render(<Extras />);
    expect(await screen.findByText('Pessoa Sintética')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Exportar/ })).toBeEnabled();
    expect(screen.getByText(/Cálculo de extras/)).toBeInTheDocument();
    expect(screen.queryByText(/Configurações de Extras/)).not.toBeInTheDocument();
    const year = screen.getAllByRole('combobox')[2];
    expect(within(year).getByRole('option', { name: String(new Date().getFullYear() + 1) })).toBeInTheDocument();
  });

  it('descarta resultado atrasado quando o período muda', async () => {
    const currentMonth = new Date().getMonth() + 1;
    const otherMonth = currentMonth === 12 ? 11 : currentMonth + 1;
    let finishOther!: (value: { minutes: number }) => void;
    let currentCalls = 0;
    mocks.generate.mockImplementation((_id: string, _year: number, month: number) => {
      if (month === otherMonth) return new Promise((resolve) => { finishOther = resolve; });
      return Promise.resolve({ minutes: ++currentCalls === 1 ? 60 : 180 });
    });
    render(<Extras />);
    await screen.findByText('Pessoa Sintética');
    const month = screen.getAllByRole('combobox')[1];
    fireEvent.change(month, { target: { value: String(otherMonth) } });
    expect(screen.getByRole('button', { name: /Exportar/ })).toBeDisabled();
    expect(screen.queryByText('Pessoa Sintética')).not.toBeInTheDocument();
    await waitFor(() => expect(finishOther).toBeDefined());
    fireEvent.change(month, { target: { value: String(currentMonth) } });
    await waitFor(() => expect(screen.getAllByText('03:00').length).toBeGreaterThan(0));
    await act(async () => finishOther({ minutes: 540 }));
    expect(screen.queryByText('09:00')).not.toBeInTheDocument();
    expect(screen.getAllByText('03:00').length).toBeGreaterThan(0);
  });
});
