import React, { useEffect, useState } from 'react';
import { Bell, Building2, ClipboardList, Clock3, LayoutGrid, LockKeyhole, LogOut, Menu, Moon, Sun, Wifi, WifiOff, X } from 'lucide-react';
import './kiosk-presentation.css';

type Connection = 'online' | 'offline' | 'unavailable' | 'checking';
interface KioskPresentationProps {
  organization: string; location: string; logo?: string | null; timezone: string; clockTime: () => number;
  clockVerified: boolean; connection: Connection; name?: string | null; status: string;
  state: 'idle' | 'busy' | 'success' | 'error'; onRegister: () => void; registerDisabled?: boolean;
  registerLabel: string; registerAction?: React.ReactNode; capture?: React.ReactNode; captureActive?: boolean;
  receipt?: React.ReactNode; lastRecord?: string;
  dark?: boolean; onToggleTheme?: () => void; themeNotice?: string; accent?: string; accentText?: string;
  onDisconnect?: (email: string, password: string) => Promise<void>;
  disconnectBlocked?: boolean; disconnectBusy?: boolean; disconnectError?: string;
}

function LiveClock({ clockTime, timezone }: { clockTime: () => number; timezone: string }) {
  const [now, setNow] = useState(clockTime);
  useEffect(() => {
    setNow(clockTime());
    const timer = window.setInterval(() => setNow(clockTime()), 1000);
    return () => window.clearInterval(timer);
  }, [clockTime]);
  const instant = new Date(now);
  let date: string;
  let parts: Intl.DateTimeFormatPart[];
  try {
    date = new Intl.DateTimeFormat('pt-BR', { timeZone: timezone, weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }).format(instant);
    parts = new Intl.DateTimeFormat('pt-BR', { timeZone: timezone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(instant);
  } catch {
    date = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }).format(instant);
    parts = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(instant);
  }
  const get = (part: Intl.DateTimeFormatPartTypes) => parts.find(item => item.type === part)?.value || '00';
  const time = `${get('hour')}:${get('minute')}`;
  const seconds = get('second');
  return <div className="kiosk-presentation__clock" aria-label={`${date}, ${time} e ${seconds} segundos`} role="img"><p>{date}</p><div aria-hidden="true"><span>{time}</span><small>:{seconds}</small></div></div>;
}

export function KioskPresentation({ organization, location, logo, timezone, clockTime, clockVerified, connection, name,
  status, state, onRegister, registerDisabled, registerLabel, registerAction, capture, captureActive, receipt, lastRecord,
  dark, onToggleTheme, themeNotice, accent, accentText, onDisconnect, disconnectBlocked, disconnectBusy, disconnectError }: KioskPresentationProps) {
  const [panel, setPanel] = useState<'menu' | 'disconnect' | 'notifications' | 'records' | 'unit' | null>(null);
  useEffect(() => { if (state === 'idle') setPanel(null); }, [state]);
  const firstName = name?.trim().split(/\s+/)[0];
  const connectionLabel = ({ online: 'Online', offline: 'Offline', unavailable: 'Serviço indisponível', checking: 'Verificando conexão' } as const)[connection];
  const style = { ...(accent ? { '--kiosk-primary': accent } : {}), ...(accentText ? { '--kiosk-primary-text': accentText } : {}) } as React.CSSProperties;
  const togglePanel = (value: NonNullable<typeof panel>) => setPanel(previous => previous === value ? null : value);
  return <div className={`kiosk-presentation${dark ? ' kiosk-presentation--dark' : ''}`} style={style}>
    <div className="kiosk-presentation__frame">
      <header className="kiosk-presentation__header">
        <button type="button" className="kiosk-presentation__icon-button" onClick={() => togglePanel('menu')} aria-label="Menu" aria-expanded={panel === 'menu'}><Menu aria-hidden="true"/></button>
        <div className="kiosk-presentation__identity">{logo && <img src={logo} alt=""/>}<strong>WF Ponto</strong></div>
        <button type="button" className="kiosk-presentation__icon-button" onClick={() => togglePanel('notifications')} aria-label="Avisos de conexão" aria-expanded={panel === 'notifications'}><Bell aria-hidden="true"/>{connection !== 'online' && <span className="kiosk-presentation__alert-dot"/>}</button>
      </header>
      {panel && <section className="kiosk-presentation__panel" aria-live="polite">
        <button type="button" className="kiosk-presentation__panel-close" onClick={() => setPanel(null)} aria-label="Fechar" disabled={disconnectBusy}><X size={19}/></button>
        {panel === 'menu' && <><h2>Quiosque</h2><p>{organization}</p><p>{location}</p>{onToggleTheme && <button type="button" className="kiosk-presentation__panel-action" onClick={onToggleTheme}>{dark ? <Sun size={18}/> : <Moon size={18}/>} {dark ? 'Ativar modo claro' : 'Ativar modo escuro'}</button>}{themeNotice && <p>{themeNotice}</p>}{onDisconnect && <><button type="button" className="kiosk-presentation__panel-action" onClick={() => setPanel('disconnect')} disabled={disconnectBlocked || disconnectBusy}><LogOut size={18} aria-hidden="true"/> Desconectar quiosque</button>{disconnectBlocked && <p>Conclua a identificação ou confira a tentativa pendente antes de desconectar.</p>}</>}</>}
        {panel === 'disconnect' && onDisconnect && <><h2>Desconectar este quiosque</h2><p>Um administrador da empresa deve confirmar a desconexão deste aparelho. Antes, confira se não há registro em andamento ou pendente em outra aba.</p><form className="kiosk-presentation__disconnect-form" autoComplete="off" onSubmit={event=>{event.preventDefault();if(disconnectBlocked||disconnectBusy)return;const form=event.currentTarget;const values=new FormData(form);const email=String(values.get('email')||'').trim();const password=String(values.get('password')||'');form.reset();void onDisconnect(email,password);}}><label htmlFor="disconnect-email">E-mail do administrador</label><input id="disconnect-email" name="email" type="email" autoComplete="off" required disabled={disconnectBlocked||disconnectBusy}/><label htmlFor="disconnect-password">Senha do administrador</label><input id="disconnect-password" name="password" type="password" autoComplete="new-password" required disabled={disconnectBlocked||disconnectBusy}/>{disconnectError&&<p role="alert">{disconnectError}</p>}<button type="submit" className="kiosk-presentation__panel-action" disabled={disconnectBlocked||disconnectBusy}>{disconnectBusy?'Desconectando…':'Confirmar desconexão'}</button></form><button type="button" className="kiosk-presentation__panel-action" onClick={() => setPanel('menu')} disabled={disconnectBusy}>Voltar ao menu</button></>}
        {panel === 'notifications' && <><h2>Avisos de conexão</h2><p>{connectionLabel}. {connection === 'online' ? 'O serviço está disponível.' : 'Procure o responsável se a conexão não for restabelecida.'}</p></>}
        {panel === 'records' && <><h2>Registros</h2><p>A consulta de registros está indisponível neste quiosque. Procure o responsável pela empresa.</p></>}
        {panel === 'unit' && <><h2>Unidade</h2><p>{location}</p><p>{organization}</p></>}
      </section>}
      <main className="kiosk-presentation__main">
        <div className="kiosk-presentation__greeting"><h1>Olá, {firstName || 'colaborador'}</h1><p>Bem-vindo ao seu sistema de ponto eletrônico.</p></div>
        <section className="kiosk-presentation__time-card" aria-label="Registro de ponto">
          <LiveClock clockTime={clockTime} timezone={timezone}/>
          {!clockVerified && <p className="kiosk-presentation__clock-note">Horário do aparelho; a marcação será confirmada pelo servidor.</p>}
          {state !== 'idle' && <p className={`kiosk-presentation__status is-${state}${captureActive ? ' kiosk-presentation__visually-hidden' : ''}`} role="status">{status}</p>}
          {capture && <div className="kiosk-presentation__capture">{capture}</div>}
          {registerAction || <button type="button" className="kiosk-presentation__register" onClick={onRegister} disabled={registerDisabled}>{registerLabel === 'Registrar ponto' ? 'Bater o ponto' : registerLabel}</button>}
        </section>
        <div className="kiosk-presentation__tiles">
          <section className="kiosk-presentation__tile"><h2>Últimos registros</h2>{lastRecord ? <><Clock3 aria-hidden="true"/><p>{lastRecord}</p></> : <><LockKeyhole aria-hidden="true"/><p>Após identificação</p></>}</section>
          <section className="kiosk-presentation__tile"><h2>Conexão</h2>{connection === 'online' ? <Wifi aria-hidden="true"/> : <WifiOff aria-hidden="true"/>}<p>{connectionLabel}</p></section>
        </div>
        <section className="kiosk-presentation__summary"><h2>Resumo das marcações</h2>{receipt || <p>Sua marcação confirmada aparecerá após o registro do ponto.</p>}</section>
        <p className="kiosk-presentation__location">{location}</p>
      </main>
      <nav className="kiosk-presentation__navigation" aria-label="Navegação do quiosque">
        <button type="button" onClick={() => togglePanel('records')} aria-expanded={panel === 'records'}><ClipboardList aria-hidden="true"/><span>Registros</span></button>
        <button type="button" className="kiosk-presentation__home" onClick={() => { setPanel(null); window.scrollTo({ top: 0, behavior: 'smooth' }); }} aria-current={panel === null ? 'page' : undefined}><span className="kiosk-presentation__home-icon"><LayoutGrid aria-hidden="true"/></span><span>Início</span></button>
        <button type="button" onClick={() => togglePanel('unit')} aria-expanded={panel === 'unit'}><Building2 aria-hidden="true"/><span>Unidade</span></button>
      </nav>
    </div>
  </div>;
}
