import React, { useEffect, useState } from 'react';
import { usePortal } from '@/contexts/PortalContext';
import { Briefcase, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';

export default function PortalAfastamentos() {
  const { employee, portalFetch } = usePortal();
  const [afastamentos, setAfastamentos] = useState<Array<{
    id: string;
    occurrence_type: string;
    starts_on: string;
    ends_on: string;
    reason: string;
    status: string;
    acknowledged_at: string | null;
  }>>([]);
  const [selectedId, setSelectedId] = useState('');
  const [password, setPassword] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!employee) return;
    portalFetch<typeof afastamentos>('ocorrencias', { employee_id: employee.id })
      .then(setAfastamentos)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [employee, portalFetch]);

  const tipoLabel: Record<string, string> = {
    FERIAS: 'Férias',
    ATESTADO: 'Atestado Médico',
    LICENCA: 'Licença',
    AFASTAMENTO: 'Afastamento',
    FALTA: 'Falta',
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-8 h-8 animate-spin text-[hsl(200,98%,39%)]" />
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <h1 className="text-xl font-bold flex items-center gap-2">
        <Briefcase className="w-5 h-5 text-[hsl(0,72%,55%)]" />
        Afastamentos e ocorrências
      </h1>

      <p className="text-sm">Sua ciência não aprova faltas ou abonos. A decisão permanece com outro responsável da gestão.</p>
      {selectedId && <div className="space-y-2 rounded-lg border p-4">
        <label className="flex gap-2"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />Li esta ocorrência e confirmo minha ciência</label>
        <Input aria-label="Senha para confirmar ocorrência" type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Confirme sua senha" />
        <Button type="button" disabled={!confirmed || !password || saving} onClick={async () => {
          setSaving(true);
          try { await portalFetch('confirmar-ocorrencia', { occurrenceId: selectedId, senha: password, confirmed }); setAfastamentos(current => current.map(item => item.id === selectedId ? { ...item, acknowledged_at: new Date().toISOString() } : item)); setSelectedId(''); setPassword(''); setConfirmed(false); toast.success('Ciência registrada.'); }
          catch (error) { toast.error(error instanceof Error ? error.message : 'Falha na confirmação.'); }
          finally { setSaving(false); }
        }}>Confirmar ciência</Button>
      </div>}
      {afastamentos.length === 0 ? (
        <div className="text-center py-20 text-[hsl(215,20%,50%)]">
          <Briefcase className="w-12 h-12 mx-auto mb-3 opacity-40" />
          <p>Nenhum afastamento registrado.</p>
        </div>
      ) : (
        <div className="bg-[hsl(220,25%,15%)] border border-[hsl(215,20%,22%)] rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[hsl(220,25%,12%)] text-[hsl(215,20%,55%)] text-xs uppercase">
                  <th className="px-4 py-3 text-left">Tipo</th>
                  <th className="px-4 py-3 text-left">Início</th>
                  <th className="px-4 py-3 text-left">Fim</th>
                  <th className="px-4 py-3 text-left">Motivo</th><th className="px-4 py-3 text-left">Ciência</th>
                </tr>
              </thead>
              <tbody>
                {afastamentos.map((a) => (
                  <tr key={a.id} className="border-t border-[hsl(215,20%,18%)]">
                    <td className="px-4 py-3">
                      <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-[hsl(215,20%,22%)]">
                        {tipoLabel[a.occurrence_type] || a.occurrence_type}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {a.starts_on ? new Date(a.starts_on + 'T00:00:00').toLocaleDateString('pt-BR') : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {a.ends_on ? new Date(a.ends_on + 'T00:00:00').toLocaleDateString('pt-BR') : '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-[hsl(215,20%,55%)]">
                      {a.reason || '—'}
                    </td>
                    <td className="px-4 py-3">{a.acknowledged_at ? 'Ciência registrada' : <Button type="button" size="sm" onClick={() => { setSelectedId(a.id); setConfirmed(false); setPassword(''); }}>Ler e confirmar</Button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
