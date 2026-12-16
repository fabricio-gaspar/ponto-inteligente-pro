import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { BiometricReferenceCapture } from '@/components/funcionario/BiometricReferenceCapture';

const mocks = vi.hoisted(() => ({ invoke: vi.fn(), toast: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: mocks.invoke } } }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }) }));

afterEach(() => { vi.restoreAllMocks(); mocks.invoke.mockReset(); mocks.toast.mockReset(); });

it('envia uma captura para a pessoa selecionada somente após confirmação do administrador', async () => {
  const stop = vi.fn();
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true, value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop }] }) },
  });
  Object.defineProperty(HTMLVideoElement.prototype, 'videoWidth', { configurable: true, value: 640 });
  Object.defineProperty(HTMLVideoElement.prototype, 'videoHeight', { configurable: true, value: 480 });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn() } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,ZmFrZQ==');
  mocks.invoke.mockResolvedValue({ data: { enrolled: true }, error: null });
  render(<BiometricReferenceCapture organizationId="tenant-a" employeeId="person-a" employeeName="Pessoa A" />);
  fireEvent.click(screen.getByRole('button', { name: /Adicionar referência facial/i }));
  expect(await screen.findByText(/Confirme que a pessoa na câmera é Pessoa A/i)).toBeInTheDocument();
  expect(mocks.invoke).not.toHaveBeenCalled();
  const submit = screen.getByRole('button', { name: /Capturar e cadastrar/i });
  await waitFor(() => expect(submit).toBeEnabled());
  fireEvent.click(submit);
  await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith('biometric-session', {
    body: { action: 'enroll', organizationId: 'tenant-a', employeeId: 'person-a', frame: 'data:image/jpeg;base64,ZmFrZQ==' },
  }));
  await waitFor(() => expect(stop).toHaveBeenCalled());
  expect(mocks.toast).toHaveBeenCalled();
});
