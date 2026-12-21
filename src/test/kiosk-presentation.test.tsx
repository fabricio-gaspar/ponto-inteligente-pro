import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KioskPresentation } from '@/components/kiosk/KioskPresentation';

const base={organization:'Empresa de Testes',location:'Unidade de Testes',timezone:'America/Sao_Paulo',clockVerified:true,connection:'online' as const,status:'Aguardando identificação',state:'idle' as const,onRegister:vi.fn(),registerLabel:'Registrar ponto'};
afterEach(()=>{cleanup();vi.restoreAllMocks();});
describe('apresentação do terminal',()=>{
  it.each([
    ['2026-12-20T12:00:15Z','Olá, colaborador','09:00 e 15 segundos'],
    ['2026-12-20T16:00:15Z','Olá, colaborador','13:00 e 15 segundos'],
    ['2026-12-20T22:00:15Z','Olá, colaborador','19:00 e 15 segundos'],
  ])('mostra saudação e horário no fuso da organização para %s',(iso,greeting,time)=>{
    render(<KioskPresentation {...base} clockTime={()=>Date.parse(iso)}/>);
    expect(screen.getByRole('heading',{name:greeting})).toBeInTheDocument();
    expect(screen.getByRole('img',{name:new RegExp(time)})).toBeInTheDocument();
  });
  it('exibe apenas o nome explicitamente autorizado e dispara a ação real',()=>{
    const onRegister=vi.fn();render(<KioskPresentation {...base} onRegister={onRegister} name="Pessoa Teste" clockTime={()=>Date.parse('2026-12-20T16:00:15Z')}/>);
    expect(screen.getByRole('heading',{name:'Olá, Pessoa'})).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Bater o ponto'}));expect(onRegister).toHaveBeenCalledOnce();
  });
  it('limpa dados e fecha painéis ao retornar ao início',()=>{
    const clockTime=()=>Date.parse('2026-12-20T16:00:15Z');
    const view=render(<KioskPresentation {...base} clockTime={clockTime} state="success" name="Pessoa Teste" lastRecord="Entrada · 13:00" receipt={<p>Protocolo 123</p>}/>);
    fireEvent.click(screen.getByRole('button',{name:'Registros'}));
    expect(screen.getByText(/consulta de registros está indisponível/)).toBeInTheDocument();
    view.rerender(<KioskPresentation {...base} clockTime={clockTime}/>);
    expect(screen.queryByText('Protocolo 123')).not.toBeInTheDocument();
    expect(screen.queryByText('Entrada · 13:00')).not.toBeInTheDocument();
    expect(screen.queryByText(/consulta de registros está indisponível/)).not.toBeInTheDocument();
    expect(screen.getByRole('heading',{name:'Olá, colaborador'})).toBeInTheDocument();
  });
  it('informa a indisponibilidade do serviço sem rotular o aparelho como online',()=>{
    render(<KioskPresentation {...base} connection="unavailable" clockTime={()=>Date.now()}/>);
    expect(screen.getByText('Serviço indisponível')).toBeInTheDocument();expect(screen.queryByText('Online')).not.toBeInTheDocument();
  });
  it('recebe a confirmação administrativa e limpa os campos após o envio',()=>{
    const onRegister=vi.fn();const onDisconnect=vi.fn().mockResolvedValue(undefined);render(<KioskPresentation {...base} onRegister={onRegister} onDisconnect={onDisconnect} clockTime={()=>Date.now()}/>);
    fireEvent.click(screen.getByRole('button',{name:'Menu'}));
    fireEvent.click(screen.getByRole('button',{name:'Desconectar quiosque'}));
    expect(screen.getByRole('heading',{name:'Desconectar este quiosque'})).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('E-mail do administrador'),{target:{value:'admin@example.test'}});
    fireEvent.change(screen.getByLabelText('Senha do administrador'),{target:{value:'synthetic-password'}});
    fireEvent.click(screen.getByRole('button',{name:'Confirmar desconexão'}));
    expect(onDisconnect).toHaveBeenCalledWith('admin@example.test','synthetic-password');
    expect(screen.getByLabelText('Senha do administrador')).toHaveValue('');
    expect(onRegister).not.toHaveBeenCalled();
  });
  it('mantém o estado acessível durante a captura e exibe erros fora dela',()=>{
    const clockTime=()=>Date.now();
    const view=render(<KioskPresentation {...base} clockTime={clockTime} state="busy" status="Validando identidade" captureActive capture={<div>Prévia</div>}/>);
    expect(screen.getByRole('status')).toHaveClass('kiosk-presentation__visually-hidden');
    view.rerender(<KioskPresentation {...base} clockTime={clockTime} state="error" status="Câmera indisponível"/>);
    expect(screen.getByRole('status')).toHaveTextContent('Câmera indisponível');
    expect(screen.getByRole('status')).not.toHaveClass('kiosk-presentation__visually-hidden');
  });
});
