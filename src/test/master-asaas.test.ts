import { describe, expect, it, vi } from 'vitest';
import { checkAsaasSandbox, isPontoInvoiceReference, parseAsaasEvent, validWebhookToken } from '../../supabase/functions/_shared/asaas';

describe('isolamento do webhook compartilhado',()=>{
  it('ignora referências de outras integrações e aceita somente faturas do Ponto',()=>{
    expect(isPontoInvoiceReference('wf-ponto-invoice:10000000-0000-0000-0000-000000000000')).toBe(true);
    expect(isPontoInvoiceReference('fatura-outro-sistema')).toBe(false);
    expect(isPontoInvoiceReference('wf-ponto-invoice:------------------------------------')).toBe(false);
    expect(isPontoInvoiceReference(null)).toBe(false);
  });
});
import { money, parseMoneyToCents } from '@/services/master/masterApi';
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

describe('integração de cobrança isolada', () => {
  it('aceita somente o token de webhook configurado', async () => {
    const token='a'.repeat(32);
    expect(await validWebhookToken(token,token)).toBe(true);
    expect(await validWebhookToken('b'.repeat(32),token)).toBe(false);
    expect(await validWebhookToken(token,undefined)).toBe(false);
    expect(await validWebhookToken('curto','curto')).toBe(false);
  });
  it('extrai apenas os dados mínimos e ignora eventos de outros tipos', () => {
    expect(parseAsaasEvent({id:'evt_1',event:'PAYMENT_RECEIVED',payment:{id:'pay_1',externalReference:'invoice_1',value:99}})).toEqual({eventId:'evt_1',eventType:'PAYMENT_RECEIVED',paymentId:'pay_1',externalReference:'invoice_1'});
    expect(parseAsaasEvent({id:'evt_2',event:'CUSTOMER_CREATED'})).toBeNull();
    expect(()=>parseAsaasEvent({id:'evt_3',event:'PAYMENT_RECEIVED'})).toThrow();
  });
  it('não consulta o provedor sem configuração ou com chave de produção', async () => {
    const fetcher=vi.fn();
    expect((await checkAsaasSandbox(undefined,fetcher)).state).toBe('not_configured');
    expect((await checkAsaasSandbox('$aact_prod_example',fetcher)).state).toBe('wrong_environment');
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('consulta exclusivamente o sandbox e não retorna a chave', async () => {
    const fetcher=vi.fn(async()=>new Response(JSON.stringify({general:'APPROVED'}),{status:200}));
    const result=await checkAsaasSandbox('sandbox-key',fetcher);
    expect(result).toEqual({configured:true,state:'connected',accountStatus:'APPROVED'});
    expect(fetcher).toHaveBeenCalledWith('https://api-sandbox.asaas.com/v3/myAccount/status/',expect.objectContaining({method:'GET'}));
    expect(JSON.stringify(result)).not.toContain('sandbox-key');
  });
  it('não converte valores monetários por aproximação decimal', () => {
    expect(parseMoneyToCents('199,90')).toBe(19990);
    expect(parseMoneyToCents('0,01')).toBe(1);
    expect(parseMoneyToCents('10')).toBe(1000);
    expect(parseMoneyToCents('1,999')).toBeNull();
    expect(parseMoneyToCents('-1')).toBeNull();
    expect(money(Number.MAX_SAFE_INTEGER+1)).toBe('Valor indisponível');
  });
});
