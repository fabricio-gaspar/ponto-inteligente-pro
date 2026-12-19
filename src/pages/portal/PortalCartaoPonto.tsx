import React, { useEffect, useState } from 'react';
import { usePortal } from '@/contexts/PortalContext';
import { CalendarDays, CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface ClosedPeriod {
  closureId: string;
  ano: number;
  mes: number;
  assinatura: { id: string; timestamp: string; hash: string } | null;
}

interface SnapshotRow {
  day: string;
  weekday: string;
  e1: string;
  s1: string;
  e2: string;
  s2: string;
  e3: string;
  s3: string;
}

export default function PortalCartaoPonto() {
  const { employee, portalFetch } = usePortal();
  const [assinaturas, setAssinaturas] = useState<ClosedPeriod[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedPeriod, setSelectedPeriod] = useState<string>('');
  const [rows, setRows] = useState<SnapshotRow[]>([]);
  const [loadingPunches, setLoadingPunches] = useState(false);
  const [signaturePassword, setSignaturePassword] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [signing, setSigning] = useState(false);
  const [signatureError, setSignatureError] = useState('');

  useEffect(() => {
    if (!employee) return;
    portalFetch<ClosedPeriod[]>('assinaturas', { employee_id: employee.id })
      .then((data) => {
        setAssinaturas(data || []);
        if (data && data.length > 0) {
          setSelectedPeriod(`${data[0].ano}-${data[0].mes}`);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [employee, portalFetch]);

  useEffect(() => {
    if (!selectedPeriod || !employee) return;
    const [ano, mes] = selectedPeriod.split('-').map(Number);
    setConfirmed(false); setSignaturePassword(''); setRows([]);
    setLoadingPunches(true);
    portalFetch<{ timecard?: { rows?: SnapshotRow[] } }>('cartao-ponto', { employee_id: employee.id, ano, mes })
      .then((data) => setRows(data?.timecard?.rows || []))
      .catch(() => {})
      .finally(() => setLoadingPunches(false));
  }, [selectedPeriod, employee, portalFetch]);

  const meses = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-8 h-8 animate-spin text-[hsl(210,12%,39%)]" />
      </div>
    );
  }

  const selectedClosure = assinaturas.find(
    (period) => `${period.ano}-${period.mes}` === selectedPeriod,
  );

  const handleSign = async () => {
    if (!selectedClosure || !signaturePassword) return;
    setSigning(true);
    setSignatureError('');
    try {
      const response = await portalFetch<{
        signature: { id: string; timestamp: string; hash: string };
      }>('assinar', {
        closureId: selectedClosure.closureId,
        senha: signaturePassword,
        confirmed,
      });
      setAssinaturas((current) => current.map((period) =>
        period.closureId === selectedClosure.closureId
          ? { ...period, assinatura: response.signature }
          : period));
      setSignaturePassword('');
    } catch (cause) {
      setSignatureError(cause instanceof Error ? cause.message : 'Falha ao assinar.');
    } finally {
      setSigning(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <h1 className="text-xl font-bold flex items-center gap-2">
          <CalendarDays className="w-5 h-5 text-[hsl(210,12%,39%)]" />
          Cartão Ponto
        </h1>

        {assinaturas.length > 0 && (
          <Select value={selectedPeriod} onValueChange={setSelectedPeriod}>
            <SelectTrigger className="w-[200px] bg-[hsl(210,12%,15%)] border-[hsl(210,12%,25%)] text-white">
              <SelectValue placeholder="Selecione o período" />
            </SelectTrigger>
            <SelectContent className="bg-[hsl(210,12%,18%)] border-[hsl(210,12%,25%)] text-white">
              {assinaturas.map((a) => (
                <SelectItem key={`${a.ano}-${a.mes}`} value={`${a.ano}-${a.mes}`}>
                  {meses[a.mes - 1]} / {a.ano}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {selectedClosure && (
        <div className="rounded-2xl border border-[hsl(210,12%,22%)] bg-[hsl(210,12%,15%)] p-4">
          {selectedClosure.assinatura ? (
            <div className="flex items-center gap-3 text-emerald-400">
              <CheckCircle2 className="h-5 w-5" />
              <div>
                <p className="text-sm font-semibold">Espelho assinado eletronicamente</p>
                <p className="text-xs text-[hsl(210,12%,55%)]">
                  {new Date(selectedClosure.assinatura.timestamp).toLocaleString('pt-BR')}
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-[hsl(210,12%,55%)]" />
                <p className="text-sm font-semibold">Assinar espelho fechado</p>
              </div>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />Li o espelho e confirmo minha assinatura</label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  aria-label="Senha para assinar espelho"
                  type="password"
                  value={signaturePassword}
                  onChange={(event) => setSignaturePassword(event.target.value)}
                  placeholder="Confirme sua senha"
                  className="bg-[hsl(210,12%,12%)] border-[hsl(210,12%,25%)]"
                />
                <Button
                  onClick={handleSign}
                  disabled={signing || !signaturePassword || !confirmed || loadingPunches || rows.length === 0}
                >
                  {signing ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Assinar'}
                </Button>
              </div>
              {signatureError && <p className="text-xs text-red-400">{signatureError}</p>}
            </div>
          )}
        </div>
      )}

      {assinaturas.length === 0 ? (
        <div className="text-center py-20 text-[hsl(210,12%,50%)]">
          <CalendarDays className="w-12 h-12 mx-auto mb-3 opacity-40" />
          <p>Nenhum período fechado encontrado.</p>
          <p className="text-xs mt-1">O cartão ponto estará disponível após o fechamento do mês.</p>
        </div>
      ) : (
        <div className="bg-[hsl(210,12%,15%)] border border-[hsl(210,12%,22%)] rounded-2xl overflow-hidden">
          {loadingPunches ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="w-6 h-6 animate-spin text-[hsl(210,12%,39%)]" />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[hsl(210,12%,12%)] text-[hsl(210,12%,55%)] text-xs uppercase">
                    <th className="px-3 py-2.5 text-center w-12">Dia</th>
                    <th className="px-3 py-2.5 text-center w-12">DS</th>
                    <th className="px-3 py-2.5 text-center">Ent. 1</th>
                    <th className="px-3 py-2.5 text-center">Saí. 1</th>
                    <th className="px-3 py-2.5 text-center">Ent. 2</th>
                    <th className="px-3 py-2.5 text-center">Saí. 2</th>
                    <th className="px-3 py-2.5 text-center">Ent. 3</th>
                    <th className="px-3 py-2.5 text-center">Saí. 3</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr
                      key={row.day}
                      className={`border-t border-[hsl(210,12%,18%)] ${
                        row.weekday === 'Dom'
                          ? 'bg-[hsl(0,72%,50%,0.06)]'
                          : row.weekday === 'Sáb'
                          ? 'bg-[hsl(38,90%,50%,0.06)]'
                          : ''
                      }`}
                    >
                      <td className="px-3 py-2 text-center font-medium">{row.day}</td>
                      <td className={`px-3 py-2 text-center text-xs ${row.weekday === 'Dom' ? 'text-[hsl(0,72%,60%)]' : row.weekday === 'Sáb' ? 'text-[hsl(38,90%,60%)]' : 'text-[hsl(210,12%,50%)]'}`}>
                        {row.weekday}
                      </td>
                      <td className="px-3 py-2 text-center font-mono text-xs">{row.e1}</td>
                      <td className="px-3 py-2 text-center font-mono text-xs">{row.s1}</td>
                      <td className="px-3 py-2 text-center font-mono text-xs">{row.e2}</td>
                      <td className="px-3 py-2 text-center font-mono text-xs">{row.s2}</td>
                      <td className="px-3 py-2 text-center font-mono text-xs">{row.e3}</td>
                      <td className="px-3 py-2 text-center font-mono text-xs">{row.s3}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
