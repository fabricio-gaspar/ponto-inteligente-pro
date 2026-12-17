import { describe, expect, it, vi } from 'vitest';
import { createGatewayPayment, findGatewayPayment, getGatewayPayment, normalizeGatewayPayment, verifyGatewayCustomer } from '../../supabase/functions/_shared/asaas-gateway';

const org='10000000-0000-4000-8000-000000000011';
const invoice='20000000-0000-4000-8000-000000000011';
const cfg={environment:'sandbox' as const,apiKey:'fake-sandbox-key',productionEnabled:false};
const payment={id:'pay_test1',customer:'cus_test1',externalReference:`wf-ponto-invoice:${invoice}`,value:199.90,dueDate:'2027-01-10',status:'RECEIVED',billingType:'PIX',paymentDate:'2027-01-10',invoiceUrl:'https://www.asaas.com/i/teste'};

describe('gateway Asaas',()=>{
  it('converte valores com precisão e valida os dados devolvidos pelo provedor',()=>{
    expect(normalizeGatewayPayment(payment)).toEqual(expect.objectContaining({payment_id:'pay_test1',amount_cents:19990,method:'pix'}));
    expect(normalizeGatewayPayment({...payment,id:'pay_0_abc123xyz456'}).payment_id).toBe('pay_0_abc123xyz456');
    expect(()=>normalizeGatewayPayment({...payment,id:'pay_0_abc/123'})).toThrow('invalid_response');
    expect(()=>normalizeGatewayPayment({...payment,value:1.005})).toThrow('invalid_amount');
    expect(()=>normalizeGatewayPayment({...payment,invoiceUrl:'https://asaas.com.exemplo.test/i/1'})).toThrow('invalid_invoice_url');
    expect(()=>normalizeGatewayPayment({...payment,externalReference:'outro-sistema'})).toThrow('invalid_response');
  });
  it('não acessa produção sem ativação explícita nem mistura chave de produção com sandbox',async()=>{
    const fetcher=vi.fn();
    await expect(getGatewayPayment({...cfg,environment:'production'},'pay_test1',fetcher)).rejects.toThrow('production_disabled');
    await expect(getGatewayPayment({...cfg,apiKey:'$aact_prod_fake'},'pay_test1',fetcher)).rejects.toThrow('wrong_environment');
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('exige vínculo do cliente e notificações desabilitadas antes de criar cobrança',async()=>{
    const fetcher=vi.fn<typeof fetch>(async()=>new Response(JSON.stringify({id:'cus_test1',externalReference:`wf-ponto-org:${org}`,notificationDisabled:true}),{status:200}));
    await expect(verifyGatewayCustomer(cfg,'cus_test1',org,fetcher)).resolves.toBeUndefined();
    expect(fetcher.mock.calls[0][0]).toBe('https://api-sandbox.asaas.com/v3/customers/cus_test1');
    const bad=vi.fn(async()=>new Response(JSON.stringify({id:'cus_test1',externalReference:`wf-ponto-org:${org}`,notificationDisabled:false}),{status:200}));
    await expect(verifyGatewayCustomer(cfg,'cus_test1',org,bad)).rejects.toThrow('provider_notifications_enabled');
  });
  it('envia somente dados necessários e usa a referência interna da fatura',async()=>{
    const fetcher=vi.fn<typeof fetch>(async()=>new Response(JSON.stringify(payment),{status:200}));
    const result=await createGatewayPayment(cfg,{customer_id:'cus_test1',billing_type:'PIX',amount_cents:19990,due_on:'2027-01-10',external_reference:`wf-ponto-invoice:${invoice}`},fetcher);
    expect(result.amount_cents).toBe(19990);
    const [,options]=fetcher.mock.calls[0];
    expect(JSON.parse(String(options?.body))).toEqual({customer:'cus_test1',billingType:'PIX',value:199.9,dueDate:'2027-01-10',externalReference:`wf-ponto-invoice:${invoice}`});
    expect(JSON.stringify(result)).not.toContain(cfg.apiKey);
  });
  it('recupera cobrança incerta somente por consulta e exige resultado único',async()=>{
    const fetcher=vi.fn<typeof fetch>(async()=>new Response(JSON.stringify({data:[payment],totalCount:1,hasMore:false}),{status:200}));
    await expect(findGatewayPayment(cfg,`wf-ponto-invoice:${invoice}`,fetcher)).resolves.toEqual(expect.objectContaining({payment_id:'pay_test1'}));
    expect(fetcher.mock.calls[0][0]).toContain('externalReference=wf-ponto-invoice%3A');
    expect(fetcher.mock.calls[0][1]?.method).toBe('GET');
    const empty=vi.fn(async()=>new Response(JSON.stringify({data:[],totalCount:0,hasMore:false}),{status:200}));
    await expect(findGatewayPayment(cfg,`wf-ponto-invoice:${invoice}`,empty)).resolves.toBeNull();
    const duplicated=vi.fn(async()=>new Response(JSON.stringify({data:[payment,payment],totalCount:2,hasMore:false}),{status:200}));
    await expect(findGatewayPayment(cfg,`wf-ponto-invoice:${invoice}`,duplicated)).rejects.toThrow('multiple_payments');
  });
});
