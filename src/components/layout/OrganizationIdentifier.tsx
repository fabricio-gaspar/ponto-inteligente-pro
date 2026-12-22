import { useState } from 'react';
import { Check, Copy, Fingerprint } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

export function OrganizationIdentifier({ id }: { id: string }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(id);
      setCopied(true);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  };
  return <Dialog onOpenChange={() => { setCopied(false); setFailed(false); }}>
    <DialogTrigger asChild>
      <Button variant="outline" size="sm" className="shrink-0 gap-1.5" aria-label="Consultar ID da empresa">
        <Fingerprint className="h-4 w-4" aria-hidden="true" />
        <span className="hidden sm:inline">Empresa</span>
        <span className="font-mono text-xs">{id.slice(0, 8).toUpperCase()}</span>
      </Button>
    </DialogTrigger>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>ID da empresa</DialogTitle>
        <DialogDescription>Identifica esta empresa no banco compartilhado. Informe o código completo ao suporte.</DialogDescription>
      </DialogHeader>
      <Input aria-label="Identificador completo da empresa" value={id} readOnly onFocus={event => event.target.select()} />
      <Button onClick={() => void copy()}>{copied ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}{copied ? 'Copiado' : 'Copiar ID'}</Button>
      {failed && <p role="status" className="text-sm text-muted-foreground">Selecione o código acima para copiá-lo manualmente.</p>}
    </DialogContent>
  </Dialog>;
}
