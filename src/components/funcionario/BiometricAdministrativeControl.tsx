import { ShieldCheck, ShieldOff } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

interface Props {
  hasPhoto: boolean;
  requested: boolean;
  savedRequested: boolean;
  facialEnabled: boolean;
  onRequestedChange: (requested: boolean) => void;
  justification: string;
  onJustificationChange: (value: string) => void;
}

export function BiometricAdministrativeControl({ hasPhoto, requested, savedRequested, facialEnabled, onRequestedChange, justification, onJustificationChange }: Props) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-4 p-4 rounded-lg border bg-muted/20">
        <div className="flex items-center gap-3">
          {facialEnabled ? <ShieldCheck className="w-6 h-6 text-primary shrink-0" /> : <ShieldOff className="w-6 h-6 text-muted-foreground/50 shrink-0" />}
          <div>
            <p className="font-medium text-sm text-foreground">Habilitação administrativa da biometria facial</p>
            <p className="text-xs text-muted-foreground">Estado atual da biometria: {facialEnabled ? 'ativa' : 'inativa'}.</p>
          </div>
        </div>
        <Switch aria-label="Habilitar biometria facial administrativamente" checked={requested} onCheckedChange={onRequestedChange} disabled={!hasPhoto && !requested} />
      </div>
      {requested !== savedRequested && (
        <div className="space-y-2">
          <Label htmlFor="biometric-justification">{requested ? 'Fundamento ou justificativa para autorização' : 'Motivo da revogação'}</Label>
          <Textarea id="biometric-justification" value={justification} onChange={(event) => onJustificationChange(event.target.value)} required />
        </div>
      )}
      <p className="text-sm text-muted-foreground">
        Salve o cadastro para solicitar a alteração ao servidor. Esta habilitação não registra consentimento em nome do funcionário.
        O estado efetivo depende da resposta do servidor.
      </p>
      {!hasPhoto && <p className="text-sm text-muted-foreground">Adicione uma foto na seção de identificação para habilitar a biometria.</p>}
    </div>
  );
}
