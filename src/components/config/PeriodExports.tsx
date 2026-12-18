import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useOrganization } from '@/contexts/OrganizationContext';
import { supabase } from '@/integrations/supabase/client';

const events = { ex50: 'Extra 50%', ex70: 'Extra 70%', ex100: 'Extra 100%', faltas: 'Faltas em horas' };

export function PeriodExports({ companyId }: {companyId: string}) {
  const { activeOrganizationId } = useOrganization();
  const [month, setMonth] = useState('');
  const [codes, setCodes] = useState<Record<string,string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function download() {
    setBusy(true);
    setMessage('');
    try {
      const { data, error } = await supabase.functions.invoke('export-period', {
        body: { organizationId: activeOrganizationId, companyId, month, format: 'contmatic', events: codes },
      });
      if (error) {
        const detail = await error.context?.json?.().catch(() => null);
        throw new Error(detail?.error || error.message);
      }
      const file = new Blob([Uint8Array.from(atob(data.base64), ch => ch.charCodeAt(0))]);
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = data.filename;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage(data.notice || 'Arquivo gerado.');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Falha na exportação.');
    } finally { setBusy(false); }
  }
  return <Card>
    <CardHeader><CardTitle>Arquivos fiscais e folha</CardTitle></CardHeader>
    <CardContent className="space-y-4">
      <Label className="block max-w-48">Competência
        <Input type="month" value={month} onChange={e => setMonth(e.target.value)} />
      </Label>
      <div className="space-y-2 text-sm" role="note">
        <p><strong>AFD e AEJ indisponíveis.</strong> A exportação está bloqueada até a validação independente dos leiautes e das assinaturas e a configuração do certificado aplicável.</p>
        <p>Comprovantes de marcação utilizam assinatura interna. Sua conformidade e emissão oficial ainda dependem de validação e homologação; não considere a assinatura interna como certificação fiscal.</p>
      </div>
      <p className="text-sm">Informe os códigos dos eventos em horas cadastrados no Contmatic para preencher a planilha de apontamentos do período fechado.</p>
      <div className="grid gap-3 sm:grid-cols-4">{Object.entries(events).map(([key,label]) =>
        <Label key={key}>{label}<Input inputMode="numeric" placeholder="0000" maxLength={4} value={codes[key] || ''} onChange={e => setCodes({...codes,[key]:e.target.value})}/></Label>
      )}</div>
      <Button disabled={busy || !month || !Object.keys(events).every(k => /^\d{4}$/.test(codes[k] || ''))} onClick={download}>Baixar lote de apontamentos</Button>
      {message && <p role="status" className="text-sm">{message}</p>}
    </CardContent>
  </Card>;
}
