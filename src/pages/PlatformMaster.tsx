import { useCallback, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { resolvePontoHost } from '@/services/tenantHostname';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type Organization = { id: string; nome: string; slug: string; status: string };

export default function PlatformMaster() {
  const { user, loading, signOut } = useAuth();
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [nome, setNome] = useState('');
  const [slug, setSlug] = useState('');
  const [email, setEmail] = useState('');
  const [inviteId, setInviteId] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState('');
  const isMaster = resolvePontoHost(window.location.hostname).kind === 'master';

  const load = useCallback(async () => {
    const { data, error } = await supabase.functions.invoke('platform-organizations', { body: { action: 'list' } });
    if (error || !Array.isArray(data)) {
      setMessage('Acesso de administrador da plataforma necessário ou serviço indisponível.');
      setReady(false);
      return;
    }
    setOrganizations(data);
    setReady(true);
  }, []);

  useEffect(() => { if (user && isMaster) void load(); }, [user, isMaster, load]);

  async function create(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const { data, error } = await supabase.functions.invoke('platform-organizations', {
        body: { action: 'create', nome, slug },
      });
      if (error || !data?.id) {
        setMessage('Não foi possível criar. Confira o nome e se o endereço já está em uso.');
        return;
      }
      let result = 'Empresa cadastrada.';
      if (email.trim()) {
        const invite = await supabase.functions.invoke('access-admin', { body: {
          action: 'invite', organizationId: data.id, email: email.trim(), role: 'owner',
        } });
        result += invite.error ? ' O responsável não foi vinculado. Use a gestão de usuários da empresa para convidá-lo.' : ' Responsável vinculado.';
      }
      setNome(''); setSlug(''); setEmail('');
      await load();
      setMessage(result);
    } finally { setBusy(false); }
  }

  async function changeStatus(org: Organization) {
    const status = org.status === 'active' ? 'suspended' : 'active';
    if (!window.confirm(`${status === 'suspended' ? 'Suspender' : 'Reativar'} ${org.nome}?`)) return;
    setBusy(true);
    try {
      const { error } = await supabase.functions.invoke('platform-organizations', { body: { action: 'status', id: org.id, status } });
      if (error) setMessage('Não foi possível alterar o status.');
      else { await load(); setMessage('Status atualizado.'); }
    } finally { setBusy(false); }
  }

  async function invite(event: React.FormEvent) {
    event.preventDefault();
    if (!inviteId) return;
    setBusy(true);
    try {
      const { error } = await supabase.functions.invoke('access-admin', { body: {
        action: 'invite', organizationId: inviteId, email: inviteEmail.trim(), role: 'owner',
      } });
      setMessage(error ? 'Não foi possível vincular o responsável.' : 'Responsável vinculado.');
      if (!error) { setInviteId(null); setInviteEmail(''); }
    } finally { setBusy(false); }
  }

  if (!isMaster) return <Navigate to="/" replace />;
  if (loading) return <p className="p-6">Carregando...</p>;
  if (!user) return <Navigate to="/auth" replace />;
  return <main className="min-h-screen bg-background p-6 text-foreground">
    <div className="mx-auto max-w-3xl space-y-6">
      <header className="flex items-center justify-between gap-3">
        <div><h1 className="text-2xl font-bold">PontoWeb Pro</h1><p className="text-muted-foreground">Painel master</p></div>
        <Button variant="outline" onClick={() => void signOut()}>Sair</Button>
      </header>
      {message && <p role="status" className="rounded border p-3 text-sm">{message}</p>}
      {ready && <>
        <section className="rounded-lg border p-5 space-y-3">
          <h2 className="text-lg font-semibold">Cadastrar empresa</h2>
          <form onSubmit={create} className="space-y-3">
            <div><Label htmlFor="master-name">Nome da empresa</Label><Input id="master-name" required maxLength={160} value={nome} onChange={e => setNome(e.target.value)} /></div>
            <div><Label htmlFor="master-slug">Endereço</Label><Input id="master-slug" required pattern="[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?" value={slug} onChange={e => setSlug(e.target.value.toLowerCase())} />
              <p className="text-xs text-muted-foreground">{slug || 'empresa'}.wfponto.com.br</p></div>
            <div><Label htmlFor="master-email">Email do responsável</Label><Input id="master-email" type="email" value={email} onChange={e => setEmail(e.target.value)} /></div>
            <Button disabled={busy}>{busy ? 'Salvando...' : 'Cadastrar empresa'}</Button>
          </form>
        </section>
        <section className="rounded-lg border p-5 space-y-3"><h2 className="text-lg font-semibold">Empresas</h2>
          {organizations.length === 0 && <p>Nenhuma empresa cadastrada.</p>}
          {organizations.map(org => <div key={org.id} className="border-t pt-3">
            <p className="font-medium">{org.nome} · {org.status}</p>
            <a className="text-primary underline" href={`https://${org.slug}.wfponto.com.br`}>{org.slug}.wfponto.com.br</a>
            {org.status !== 'cancelled' && <div className="mt-2 flex gap-2">
              <Button size="sm" variant="outline" disabled={busy} onClick={() => setInviteId(org.id)}>Vincular responsável</Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void changeStatus(org)}>{org.status === 'active' ? 'Suspender' : 'Reativar'}</Button>
            </div>}
            {inviteId === org.id && <form onSubmit={invite} className="mt-3 space-y-2">
              <Label htmlFor="invite-email">Email do responsável</Label>
              <Input id="invite-email" type="email" required value={inviteEmail} onChange={e => setInviteEmail(e.target.value)} />
              <Button disabled={busy}>Vincular</Button>
            </form>}
          </div>)}
        </section>
      </>}
    </div>
  </main>;
}
