import { describe, expect, it, vi } from 'vitest';
import { contractMailSettings, handleContractNotificationRequest, processContractNotification, sendSmtpMessage, smtpOptions } from '../../supabase/functions/_shared/contract-notification-worker';
import { validWebhookToken } from '../../supabase/functions/_shared/asaas';

const variables: Record<string,string> = {
  CONTRACT_SMTP_HOST:'smtp.example.invalid', CONTRACT_SMTP_PORT:'465', CONTRACT_SMTP_TLS:'implicit',
  CONTRACT_SMTP_USER:'synthetic', CONTRACT_SMTP_PASSWORD:'synthetic', CONTRACT_SMTP_FROM:'aviso@example.invalid',
  CONTRACT_APP_ORIGIN:'https://app.example.invalid', CONTRACT_WORKER_TOKEN:'x'.repeat(32), CONTRACT_SMTP_ENABLED:'true',
};
const env = (key: string) => variables[key];
const settings = contractMailSettings(env)!;
const claim = {id:'00000000-0000-0000-0000-000000000001',lease_id:'00000000-0000-0000-0000-000000000002'};
const dependencies = () => ({
  claim: vi.fn().mockResolvedValue(claim),
  begin: vi.fn().mockResolvedValue({status:'sending',id:claim.id,email:'pessoa@example.invalid'}),
  finish: vi.fn().mockResolvedValue(true),
  send: vi.fn().mockResolvedValue(true),
});

describe('notificações de contrato', () => {
  it('exige origem segura e configuração SMTP explícita', () => {
    expect(settings.secure).toBe(true);
    expect(contractMailSettings(k => ({...variables, CONTRACT_SMTP_TLS:'starttls'})[k])?.secure).toBe(false);
    for (const values of [
      {CONTRACT_APP_ORIGIN:'http://app.example.invalid'}, {CONTRACT_APP_ORIGIN:'https://app.example.invalid/path'},
      {CONTRACT_SMTP_PASSWORD:''}, {CONTRACT_SMTP_FROM:'a@example.invalid\r\nBcc:x@example.invalid'},
      {CONTRACT_SMTP_TLS:'none'},
    ]) expect(contractMailSettings(k => ({...variables,...values})[k])).toBeNull();
  });
  it('exige TLS e fecha o transporte simulado, inclusive em falhas', async () => {
    expect(smtpOptions(settings)).toMatchObject({secure:true,requireTLS:false,tls:{minVersion:'TLSv1.2'},disableFileAccess:true,disableUrlAccess:true});
    expect(smtpOptions({...settings,secure:false}).requireTLS).toBe(true);
    const message={to:'pessoa@example.invalid',from:'aviso@example.invalid',subject:'Teste',text:'Teste',messageId:'<synthetic@example.invalid>'};
    const transport={sendMail:vi.fn().mockResolvedValue({accepted:['pessoa@example.invalid'],rejected:[]}),close:vi.fn()};
    expect(await sendSmtpMessage(message,transport)).toBe(true);
    transport.sendMail.mockResolvedValueOnce({accepted:[],rejected:['pessoa@example.invalid']});
    expect(await sendSmtpMessage(message,transport)).toBe(false);
    transport.sendMail.mockRejectedValueOnce(new Error('synthetic'));
    await expect(sendSmtpMessage(message,transport)).rejects.toThrow();
    expect(transport.close).toHaveBeenCalledTimes(3);
  });
  it('recusa requisição sem autorização ou com processamento desativado', async () => {
    const process=vi.fn().mockResolvedValue('empty');
    const deps={authorized:validWebhookToken,process};
    expect((await handleContractNotificationRequest(new Request('https://internal.invalid',{method:'POST'}),env,deps)).status).toBe(401);
    const request=() => new Request('https://internal.invalid',{method:'POST',headers:{'x-contract-worker-token':'x'.repeat(32)}});
    expect((await handleContractNotificationRequest(request(),k => ({...variables,CONTRACT_SMTP_ENABLED:'false'})[k],deps)).status).toBe(503);
    expect(process).not.toHaveBeenCalled();
    expect((await handleContractNotificationRequest(request(),env,deps)).status).toBe(200);
    expect(process).toHaveBeenCalledTimes(1);
  });
  it('marca aceitação SMTP, usa link autenticado e nunca inclui conteúdo contratual', async () => {
    const deps=dependencies();
    expect(await processContractNotification(settings,deps)).toBe('smtp_accepted');
    expect(deps.finish).toHaveBeenCalledWith(claim.id,claim.lease_id,true);
    const mail=deps.send.mock.calls[0][0];
    expect(mail.to).toBe('pessoa@example.invalid');
    expect(mail.text).toContain('https://app.example.invalid/#/config/minha-assinatura');
    expect(mail.text).not.toContain(claim.id);
    expect(mail.messageId).toContain(claim.id);
  });
  it('trata qualquer erro de transporte como incerto, sem nova tentativa', async () => {
    const deps=dependencies(); deps.send.mockRejectedValue(new Error('synthetic'));
    expect(await processContractNotification(settings,deps)).toBe('uncertain');
    expect(deps.send).toHaveBeenCalledTimes(1);
    expect(deps.finish).toHaveBeenCalledWith(claim.id,claim.lease_id,false);
  });
  it('não envia com reserva cancelada nem repete envio se falhar registro', async () => {
    const cancelled=dependencies(); cancelled.begin.mockResolvedValue({status:'cancelled'});
    expect(await processContractNotification(settings,cancelled)).toBe('cancelled');
    expect(cancelled.send).not.toHaveBeenCalled();
    const failed=dependencies(); failed.finish.mockRejectedValue(new Error('database unavailable'));
    await expect(processContractNotification(settings,failed)).rejects.toThrow();
    expect(failed.send).toHaveBeenCalledTimes(1);
  });
});
