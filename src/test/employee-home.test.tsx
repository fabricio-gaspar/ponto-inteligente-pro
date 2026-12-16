import { fireEvent, render, screen } from '@testing-library/react';
import { CalendarDays, History, Home } from 'lucide-react';
import { expect, it, vi } from 'vitest';
import { EmployeeHome } from '@/components/ponto/EmployeeHome';

it('usa somente o nome, as marcações e as ações recebidas', () => {
  const register = vi.fn();
  const history = vi.fn();
  render(<EmployeeHome brand="AnjoLav Ponto" employeeName="Ana Silva" date="Segunda-feira, 14 de dezembro"
    time="08:30" status="Em expediente" location="Unidade Centro" steps={[{ id: '1', label: 'Entrada', time: '08:29' }]}
    onRegister={register} actions={[{ id: 'history', label: 'Histórico', icon: CalendarDays, onClick: history }]}
    navigation={[{ id: 'home', label: 'Início', icon: Home, active: true, onClick: vi.fn() },
      { id: 'history', label: 'Histórico', icon: History, onClick: history }]} />);
  expect(screen.getByRole('heading', { name: 'Olá, Ana!' })).toBeInTheDocument();
  expect(screen.getByText('08:29')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Notificações' })).not.toBeInTheDocument();
  expect(screen.queryByText('Solicitações')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Registrar ponto' }));
  expect(register).toHaveBeenCalledOnce();
  fireEvent.click(screen.getAllByRole('button', { name: 'Histórico' })[0]);
  expect(history).toHaveBeenCalledOnce();
});

it('não inventa o nome da pessoa antes da identificação', () => {
  render(<EmployeeHome brand="PontoWeb Pro" date="Terça-feira" time="10:00" status="Aguardando identificação"
    onRegister={vi.fn()} actions={[]} navigation={[]} />);
  expect(screen.getByRole('heading', { name: 'Olá!' })).toBeInTheDocument();
  expect(screen.queryByText('Acesso rápido')).not.toBeInTheDocument();
});
