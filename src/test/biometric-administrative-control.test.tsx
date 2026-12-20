import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { BiometricAdministrativeControl } from '@/components/funcionario/BiometricAdministrativeControl';

describe('habilitação administrativa da biometria', () => {
  it('altera a escolha administrativa sem apresentar a biometria como ativa ou consentida', () => {
    const onChange = vi.fn();
    function Form() {
      const [requested, setRequested] = useState(false);
      return <BiometricAdministrativeControl hasPhoto requested={requested} savedRequested={false} facialEnabled={false} justification="" onJustificationChange={() => {}} onRequestedChange={(value) => { onChange(value); setRequested(value); }} />;
    }
    render(<Form />);
    const control = screen.getByRole('switch', { name: 'Habilitar biometria facial administrativamente' });
    fireEvent.click(control);
    expect(control).toBeChecked();
    expect(onChange).toHaveBeenCalledWith(true);
    expect(screen.getByLabelText('Fundamento ou justificativa para autorização')).toBeRequired();
    expect(screen.getByText(/Estado atual da biometria: inativa/)).toBeInTheDocument();
    expect(screen.getByText(/não registra consentimento em nome do funcionário/)).toBeInTheDocument();
    expect(screen.getByText(/estado efetivo depende da resposta do servidor/)).toBeInTheDocument();
    fireEvent.click(control);
    expect(control).not.toBeChecked();
    expect(onChange).toHaveBeenLastCalledWith(false);
  });

  it('impede a habilitação sem foto e explica o requisito', () => {
    const onChange = vi.fn();
    render(<BiometricAdministrativeControl hasPhoto={false} requested={false} savedRequested={false} facialEnabled={false} justification="" onJustificationChange={() => {}} onRequestedChange={onChange} />);
    const control = screen.getByRole('switch', { name: 'Habilitar biometria facial administrativamente' });
    expect(control).toBeDisabled();
    fireEvent.click(control);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByText(/Adicione uma foto/)).toBeInTheDocument();
  });

  it('mantém o estado atual visível enquanto uma desativação ainda não foi salva', () => {
    render(<BiometricAdministrativeControl hasPhoto requested={false} savedRequested facialEnabled justification="" onJustificationChange={() => {}} onRequestedChange={vi.fn()} />);
    expect(screen.getByText(/Estado atual da biometria: ativa/)).toBeInTheDocument();
    expect(screen.getByText(/Salve o cadastro para solicitar a alteração/)).toBeInTheDocument();
    expect(screen.getByLabelText('Motivo da revogação')).toBeRequired();
  });
});
