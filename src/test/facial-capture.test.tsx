import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FacialIdentification } from '@/components/kiosk/FacialIdentification';
import { BiometricLiveness } from '@/components/kiosk/BiometricLiveness';

const mocks = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: mocks.invoke } } }));
vi.mock('@/services/kioskDeviceService', () => ({ kioskDeviceHeaders: () => ({}) }));
vi.mock('@/services/organizationScope', () => ({ requireActiveOrganizationId: () => 'org' }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  Object.defineProperty(HTMLVideoElement.prototype, 'videoWidth', { configurable: true, value: 640 });
  Object.defineProperty(HTMLVideoElement.prototype, 'videoHeight', { configurable: true, value: 480 });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn() } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,ZmFrZQ==');
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); mocks.invoke.mockReset(); });

it('envia a captura para identificação no estabelecimento e mantém a câmera para a prova de vida', async () => {
  const stop = vi.fn();
  const onIdentified = vi.fn();
  mocks.invoke.mockResolvedValue({
    data: { employeeId: 'employee', employeeName: 'Pessoa', companyId: 'company' }, error: null,
  });
  const stream = { getTracks: () => [{ stop }] } as unknown as MediaStream;
  const view = render(<FacialIdentification companyId="company" stream={stream}
    onIdentified={onIdentified} onError={vi.fn()} onCancel={vi.fn()} />);
  await act(async () => { await vi.advanceTimersByTimeAsync(2_500); });
  expect(mocks.invoke).toHaveBeenCalledWith('biometric-session', expect.objectContaining({
    body: expect.objectContaining({ action: 'identify', organizationId: 'org', companyId: 'company' }),
  }));
  expect(onIdentified).toHaveBeenCalledWith({ employeeId: 'employee', employeeName: 'Pessoa', companyId: 'company' });
  view.unmount();
  expect(stop).not.toHaveBeenCalled();
});

it('tenta novamente uma captura não identificada sem reduzir a validação', async () => {
  const onIdentified=vi.fn();const onError=vi.fn();
  mocks.invoke.mockResolvedValueOnce({data:null,error:{context:new Response(JSON.stringify({error:'Rosto não identificado',code:'FACE_NOT_IDENTIFIED'}),{status:422})}})
    .mockResolvedValueOnce({data:{employeeId:'employee',employeeName:'Pessoa',companyId:'company'},error:null});
  const stream={getTracks:()=>[{stop:vi.fn()}]} as unknown as MediaStream;
  render(<FacialIdentification companyId="company" stream={stream} onIdentified={onIdentified} onError={onError} onCancel={vi.fn()}/>);
  await act(async()=>{await vi.advanceTimersByTimeAsync(3500);});
  expect(mocks.invoke).toHaveBeenCalledTimes(2);expect(onIdentified).toHaveBeenCalledOnce();expect(onError).not.toHaveBeenCalled();
});

it('não aceita identificação retornada para outro estabelecimento', async () => {
  const onError = vi.fn();
  mocks.invoke.mockResolvedValue({
    data: { employeeId: 'employee', employeeName: 'Pessoa', companyId: 'other' }, error: null,
  });
  const stream = { getTracks: () => [{ stop: vi.fn() }] } as unknown as MediaStream;
  render(<FacialIdentification companyId="company" stream={stream}
    onIdentified={vi.fn()} onError={onError} onCancel={vi.fn()} />);
  await act(async () => { await vi.advanceTimersByTimeAsync(2_500); });
  expect(onError).toHaveBeenCalledOnce();
});

it('inicia a prova de vida automaticamente e só confirma após o servidor aprovar', async () => {
  const onVerified = vi.fn();
  mocks.invoke.mockImplementation(async (_name, options) => {
    if (options.body.action === 'create') {
      return { data: { sessionId: 'session', challengeDirection: 'nose_left', expiresAt: '2099-01-01' }, error: null };
    }
    expect(options.body).toMatchObject({ action: 'result', sessionId: 'session', frames: expect.any(Array) });
    return { data: { passed: true, sessionId: 'session', livenessConfidence: 98, faceConfidence: 91 }, error: null };
  });
  const stream = { getTracks: () => [{ stop: vi.fn() }] } as unknown as MediaStream;
  render(<BiometricLiveness employeeId="employee" employeeName="Pessoa" initialStream={stream} autoStart
    onVerified={onVerified} onCancel={vi.fn()} />);
  await act(async () => { await Promise.resolve(); });
  const preview = screen.getByLabelText('Prévia da câmera para prova de vida').parentElement;
  expect(preview?.textContent).toBe('');
  expect(preview?.contains(screen.getByText('Olhe para a câmera e aguarde a identificação.'))).toBe(false);
  expect(screen.getByText('Olhe para a câmera e aguarde a identificação.')).toBeInTheDocument();
  await act(async () => { await vi.advanceTimersByTimeAsync(2_300); });
  expect(onVerified).toHaveBeenCalledWith('session', { livenessConfidence: 98, faceConfidence: 91 }, expect.stringContaining('data:image/jpeg'));
});

it('cancela a captura sem enviar ou confirmar a validação', async () => {
  const onCancel = vi.fn();
  const onVerified = vi.fn();
  const stop = vi.fn();
  mocks.invoke.mockResolvedValue({ data: { sessionId: 'session', expiresAt: '2099-01-01' }, error: null });
  const stream = { getTracks: () => [{ stop }] } as unknown as MediaStream;
  render(<BiometricLiveness employeeId="employee" employeeName="Pessoa" initialStream={stream} autoStart
    onVerified={onVerified} onCancel={onCancel} />);
  await act(async () => { await Promise.resolve(); });
  fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
  await act(async () => { await vi.advanceTimersByTimeAsync(4_000); });
  expect(onCancel).toHaveBeenCalledOnce();
  expect(stop).toHaveBeenCalled();
  expect(mocks.invoke).toHaveBeenCalledTimes(1);
  expect(onVerified).not.toHaveBeenCalled();
});

it('cria uma nova sessão e reabre a câmera ao tentar novamente', async () => {
  const onVerified = vi.fn();
  let created = 0;
  mocks.invoke.mockImplementation(async (_name, options) => {
    if (options.body.action === 'create') {
      created += 1;
      return { data: { sessionId: `session-${created}`, expiresAt: '2099-01-01' }, error: null };
    }
    if (options.body.sessionId === 'session-1') return { data: null, error: new Error('Não aprovada') };
    return { data: { passed: true, sessionId: 'session-2', livenessConfidence: 98, faceConfidence: 91 }, error: null };
  });
  const originalStream = { getTracks: () => [{ stop: vi.fn() }] } as unknown as MediaStream;
  const nextStream = { getTracks: () => [{ stop: vi.fn() }] } as unknown as MediaStream;
  const getUserMedia = vi.fn().mockResolvedValue(nextStream);
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
  render(<BiometricLiveness employeeId="employee" employeeName="Pessoa" initialStream={originalStream} autoStart
    onVerified={onVerified} onCancel={vi.fn()} />);
  await act(async () => { await Promise.resolve(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(2_300); });
  fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
  await act(async () => { await Promise.resolve(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(2_300); });
  expect(created).toBe(2);
  expect(getUserMedia).toHaveBeenCalledOnce();
  expect(onVerified).toHaveBeenCalledWith('session-2', { livenessConfidence: 98, faceConfidence: 91 }, expect.stringContaining('data:image/jpeg'));
});

it('reinicia a identificação antes de tentar novamente uma validação facial sem matrícula', async () => {
  const restart=vi.fn();const verified=vi.fn();
  mocks.invoke.mockImplementation(async (_name,options)=>options.body.action==='create'
    ? {data:{sessionId:'session',expiresAt:'2099-01-01'},error:null}
    : {data:null,error:new Error('Não aprovada')});
  const stream={getTracks:()=>[{stop:vi.fn()}]} as unknown as MediaStream;
  render(<BiometricLiveness employeeId="employee" employeeName="Pessoa" initialStream={stream} autoStart
    onVerified={verified} onCancel={vi.fn()} onRetryIdentification={restart}/>);
  await act(async()=>{await Promise.resolve();});
  await act(async()=>{await vi.advanceTimersByTimeAsync(2300);});
  fireEvent.click(screen.getByRole('button',{name:'Tentar novamente'}));
  expect(restart).toHaveBeenCalledOnce();expect(verified).not.toHaveBeenCalled();
  expect(mocks.invoke.mock.calls.filter(([,options])=>options.body.action==='create')).toHaveLength(1);
});
