import { describe, expect, it, vi } from 'vitest';
import { processReservedAutomaticCharge } from '../../supabase/functions/_shared/asaas-auto-issue';

const charge={id:'charge-1',organization_id:'org-1',customer_id:'cus_test',amount_cents:15900,due_on:'2027-01-30',external_reference:'wf-ponto-invoice:test'};
const payment={payment_id:'pay_0_test',customer_id:'cus_test',external_reference:charge.external_reference,amount_cents:15900,due_on:charge.due_on,provider_status:'PENDING',paid_on:null,method:'other' as const,invoice_url:'https://www.asaas.com/i/test'};

describe('emissão recorrente no Asaas',()=>{
  it('confere o cliente e registra a cobrança uma única vez',async()=>{
    const port={verify:vi.fn(async()=>{}),create:vi.fn(async()=>payment),finish:vi.fn(async()=>({state:'issued'}))};
    await expect(processReservedAutomaticCharge(charge,port)).resolves.toBe('issued');
    expect(port.verify).toHaveBeenCalledWith(charge);
    expect(port.create).toHaveBeenCalledTimes(1);
    expect(port.finish).toHaveBeenCalledWith(charge.id,'issued',payment);
  });
  it('não repete um envio quando o resultado do provedor é incerto',async()=>{
    const port={verify:vi.fn(async()=>{}),create:vi.fn(async()=>{throw new Error('tempo esgotado');}),finish:vi.fn(async()=>({state:'ambiguous'}))};
    await expect(processReservedAutomaticCharge(charge,port)).resolves.toBe('ambiguous');
    expect(port.create).toHaveBeenCalledTimes(1);
    expect(port.finish).toHaveBeenCalledWith(charge.id,'ambiguous');
  });
  it('não envia cobrança para um cliente que falhou na conferência',async()=>{
    const port={verify:vi.fn(async()=>{throw new Error('cliente divergente');}),create:vi.fn(async()=>payment),finish:vi.fn(async()=>({state:'ambiguous'}))};
    await expect(processReservedAutomaticCharge(charge,port)).resolves.toBe('ambiguous');
    expect(port.create).not.toHaveBeenCalled();
  });
  it('reconhece um registro já salvo quando a resposta do banco se perde',async()=>{
    const finish=vi.fn().mockRejectedValueOnce(new Error('conexão encerrada')).mockResolvedValueOnce({state:'issued'});
    const port={verify:vi.fn(async()=>{}),create:vi.fn(async()=>payment),finish};
    await expect(processReservedAutomaticCharge(charge,port)).resolves.toBe('issued');
    expect(port.create).toHaveBeenCalledTimes(1);
    expect(finish).toHaveBeenLastCalledWith(charge.id,'ambiguous');
  });
});
