import { ArrowRight, Building2, KeyRound, MonitorSmartphone, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import './terminal-shell.css';

interface TerminalEnrollmentProps {
  code: string;
  busy: boolean;
  message: string;
  organization?: string | null;
  onCodeChange: (code: string) => void;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
}

export function TerminalEnrollment({ code, busy, message, organization, onCodeChange, onSubmit }: TerminalEnrollmentProps) {
  return (
    <main className="terminal-setup">
      <section className="terminal-setup__panel" aria-labelledby="terminal-setup-title">
        <div className="terminal-setup__guide">
          <div className="terminal-setup__brand">
            <span><MonitorSmartphone size={22} aria-hidden="true" /></span>
            <div><strong>WF Ponto</strong><small>Gestão de jornada</small></div>
          </div>
          <div className="terminal-setup__guide-body">
            <h2>Prepare o aparelho para o ponto</h2>
            <p>Vincule este dispositivo à empresa para disponibilizar o quiosque aos funcionários.</p>
            <ol className="terminal-setup__steps">
              <li><span>1</span><div><strong>Abra o painel da empresa</strong><small>Acesse Configurações e depois Jornada e dispositivos.</small></div></li>
              <li><span>2</span><div><strong>Gere um código</strong><small>Crie um código de vinculação para este aparelho.</small></div></li>
              <li><span>3</span><div><strong>Informe o código</strong><small>Digite o código no formulário ao lado ou abaixo.</small></div></li>
            </ol>
          </div>
          <div className="terminal-setup__guide-foot"><Building2 size={16} aria-hidden="true" /> Vinculação por empresa</div>
        </div>
        <div className="terminal-setup__form-area">
          <div className="terminal-setup__form-inner">
            <span className="terminal-setup__key" aria-hidden="true"><KeyRound size={23}/></span>
            <h1 id="terminal-setup-title">Vincular quiosque</h1>
            {organization && <p>Empresa: <strong>{organization}</strong></p>}
            <p>Use o código gerado no painel da empresa.</p>
            <details className="terminal-setup__mobile-help">
              <summary>Onde encontro o código?</summary>
              <p>No painel da empresa, acesse Configurações, Jornada e dispositivos. Gere um código para este aparelho.</p>
            </details>
            <form className="terminal-setup__form" onSubmit={onSubmit}>
              <label htmlFor="pair-code">Código de vinculação</label>
              <Input id="pair-code" autoComplete="one-time-code" inputMode="numeric" spellCheck={false} required value={code}
                onChange={event => onCodeChange(event.target.value)} placeholder="Digite o código"
                aria-describedby="pair-code-help" />
              <small id="pair-code-help">Digite somente o código atual gerado no painel da empresa.</small>
              {message && <p role="alert" className="terminal-setup__error">{message}</p>}
              <Button disabled={busy} type="submit">{busy ? 'Vinculando…' : 'Vincular aparelho'} <ArrowRight aria-hidden="true" /></Button>
            </form>
            <div className="terminal-setup__notice"><ShieldCheck size={19} aria-hidden="true"/>
              <p>Ao vincular, sessões administrativas abertas neste navegador serão encerradas.</p>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
