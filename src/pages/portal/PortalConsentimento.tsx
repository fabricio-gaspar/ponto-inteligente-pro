import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { usePortal } from '@/contexts/PortalContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
export default function PortalConsentimento() {
  const { employee, portalFetch } = usePortal();
  const [password, setPassword] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const queryClient = useQueryClient();
  const queryKey = ['portal-consent', employee?.id];
  const query = useQuery({ queryKey, queryFn: () => portalFetch<{ term: string; version: string; consent: { data_aceite: string } | null }>('consentimento') });
  const mutation = useMutation({ mutationFn: (revoke: boolean) => portalFetch(revoke ? 'revogar-biometria' : 'consentir-biometria', { senha: password, confirmed }),
    onSuccess: () => { setPassword(''); setConfirmed(false); void queryClient.invalidateQueries({ queryKey }); toast.success('Sua escolha foi registrada.'); },
    onError: (error: Error) => toast.error(error.message) });
  return <div className="max-w-3xl mx-auto space-y-4">
    <h1 className="text-xl font-bold">Consentimento biométrico</h1>
    {query.isPending ? <p>Carregando termo...</p> : query.isError ? <p role="alert">{query.error.message}</p> : <>
      <p className="text-sm">Versão {query.data.version}</p><p className="text-sm leading-relaxed">{query.data.term}</p>
      {query.data.consent && <p>Último aceite: {new Date(query.data.consent.data_aceite).toLocaleString('pt-BR')}</p>}
      <label className="flex gap-2 items-start"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />Li o termo e confirmo pessoalmente a escolha abaixo</label>
      <label className="block">Confirme sua senha<Input aria-label="Senha para consentimento" type="password" value={password} onChange={e => setPassword(e.target.value)} /></label>
      <div className="flex gap-2"><Button type="button" disabled={!confirmed || !password || mutation.isPending} onClick={() => mutation.mutate(false)}>Autorizar biometria</Button>
      <Button type="button" variant="outline" disabled={!confirmed || !password || mutation.isPending} onClick={() => mutation.mutate(true)}>Revogar consentimento</Button></div>
      <p className="text-sm">A autorização exige o plano Enterprise. A revogação não autoriza novas marcações biométricas.</p>
    </>}
  </div>;
}
