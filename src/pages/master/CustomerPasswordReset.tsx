import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

export function CustomerPasswordReset({ organizationId }: { organizationId: string }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [reason, setReason] = useState('');
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [success, setSuccess] = useState(false);

  function clear() {
    setCurrent(''); setPassword(''); setConfirm(''); setEmail(''); setReason('');
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setMessage(''); setSuccess(false);
    if (password !== confirm || password.length < 10 || new TextEncoder().encode(password).length > 72) {
      setMessage('A nova senha precisa ter de 10 caracteres a 72 bytes e coincidir com a confirmação.');
      return;
    }
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke('master-customer-password', {
        body: { organizationId, email: email.trim(), reason: reason.trim(), currentPassword: current, newPassword: password },
      });
      if (error || data?.success !== true) throw new Error('Não foi possível alterar a senha. Verifique o vínculo, a senha Master e as permissões.');
      clear(); setSuccess(true); setMessage(data.auditRecorded === false ? 'Senha alterada. O registro do resultado na auditoria falhou.' : 'Senha do gestor ou administrador alterada.');
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Não foi possível alterar a senha.');
    } finally { setBusy(false); }
  }
  return <>
    <button className="master-button master-button--secondary" onClick={() => { clear(); setMessage(''); setSuccess(false); setOpen(true); }}>Redefinir senha do gestor ou administrador</button>
    <Dialog open={open} onOpenChange={value => { if (!busy) { setOpen(value); if (!value) clear(); } }}>
      <DialogContent>
        <DialogHeader><DialogTitle>Redefinir senha do gestor ou administrador</DialogTitle><DialogDescription>Informe a conta vinculada a esta organização e confirme sua senha Master. Contas Master ou compartilhadas entre organizações usam a recuperação individual.</DialogDescription></DialogHeader>
        <form className="master-form" onSubmit={e => void submit(e)}>
          <label htmlFor="customer-reset-email">E-mail do gestor ou administrador</label><input id="customer-reset-email" type="email" required autoComplete="off" value={email} onChange={e => setEmail(e.target.value)} />
          <label htmlFor="customer-reset-reason">Motivo</label><input id="customer-reset-reason" minLength={5} maxLength={500} required value={reason} onChange={e => setReason(e.target.value)} />
          <label htmlFor="customer-reset-current">Sua senha Master</label><input id="customer-reset-current" type="password" autoComplete="current-password" required value={current} onChange={e => setCurrent(e.target.value)} />
          <label htmlFor="customer-reset-password">Nova senha do gestor ou administrador</label><input id="customer-reset-password" type="password" autoComplete="new-password" minLength={10} required value={password} onChange={e => setPassword(e.target.value)} />
          <label htmlFor="customer-reset-confirm">Confirmar nova senha</label><input id="customer-reset-confirm" type="password" autoComplete="new-password" minLength={10} required value={confirm} onChange={e => setConfirm(e.target.value)} />
          {message && <p role={success ? 'status' : 'alert'}>{message}</p>}
          <button className="master-button master-button--primary" type="submit" disabled={busy}>{busy ? 'Salvando...' : 'Redefinir senha'}</button>
        </form>
      </DialogContent>
    </Dialog>
  </>;
}
