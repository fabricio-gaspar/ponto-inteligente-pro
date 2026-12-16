import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { EmployeeTimeClock } from '@/components/ponto/EmployeeTimeClock';

it('exibe as marcações fornecidas sem limitar os intervalos e executa a ação recebida', () => {
  const register = vi.fn();
  const steps = [
    { id: '1', label: 'Entrada', time: '08:29' },
    { id: '2', label: 'Saída', time: '12:43' },
    { id: '3', label: 'Retorno', time: '14:09' },
    { id: '4', label: 'Saída', time: '17:20' },
    { id: '5', label: 'Retorno', time: '18:00' },
  ];
  render(<EmployeeTimeClock time="18:15" status="Em expediente" steps={steps}>
    <button onClick={register}>Registrar ponto</button>
  </EmployeeTimeClock>);
  expect(screen.getByRole('list', { name: 'Marcações da jornada' }).children).toHaveLength(5);
  expect(screen.getByText('18:00')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Registrar ponto' }));
  expect(register).toHaveBeenCalledOnce();
});

it('não apresenta horários quando os dados da jornada ainda não estão disponíveis', () => {
  render(<EmployeeTimeClock time="09:00" status="Aguardando identificação" steps={null}
    emptyMessage="Identifique-se para consultar as marcações.">
    <button>Registrar ponto</button>
  </EmployeeTimeClock>);
  expect(screen.getByText('Identifique-se para consultar as marcações.')).toBeInTheDocument();
  expect(screen.queryByText('--:--')).not.toBeInTheDocument();
});
