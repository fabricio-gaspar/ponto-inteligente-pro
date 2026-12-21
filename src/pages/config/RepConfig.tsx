import { loadCommercialState } from '@/services/commercialAccessService';
import { biometricThresholds, requiresBiometrics } from "../../../supabase/functions/_shared/biometric-policy";
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera, Clock, KeyRound, MapPin, MonitorSmartphone, Save, ShieldOff,
} from 'lucide-react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Card, CardContent, CardDescription, CardHeader, CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { useOrganization } from '@/contexts/OrganizationContext';
import { TenantAccessLinks } from '@/components/TenantAccessLinks';
import { GeofenceMap } from '@/components/GeofenceMap';
import { tenantUrl, validTenantSlug } from '@/services/tenantLinks';
import { validPublicTenantSlug } from '@/services/tenantHostname';
import { useOrganizationCompanies } from '@/hooks/useOrganizationCompanies';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';
import {
  getCommercialPlanState, getFeatureAccessMessage, isFeatureEnabled,
  type CommercialPlan,
} from '@/lib/commercial';
import {
  deactivateKioskDevice,
  getKioskDeviceCredentials,
} from '@/services/kioskDeviceService';

interface KioskDevice {
  id: string;
  public_id: string;
  company_id: string | null;
  name: string;
  status: string;
  last_seen_at: string | null;
  created_at: string;
}

interface JourneyConfig {
  fullscreenAuto: boolean;
  somConfirmacao: boolean;
  retornoAutomatico: boolean;
  tempoRetorno: number;
  exigirMatriculaQuiosque: boolean;
  biometriaObrigatoria: boolean;
  livenessMinConfidence: number;
  faceMatchThreshold: number;
  exigirLocalizacao: boolean;
  validarPerimetro: boolean;
  raioPermitido: number;
  geofenceLatitude: number | null;
  geofenceLongitude: number | null;
  horarioInicio: string;
  horarioFim: string;
  maxOfflineAgeHours: number;
}

interface ConfigSnapshot {
  organizationId: string;
  companyId: string;
  companyName: string;
  repConfig: Record<string, unknown> | null;
  jsonNull: boolean;
}

const defaultConfig: JourneyConfig = {
  fullscreenAuto: true,
  somConfirmacao: true,
  retornoAutomatico: true,
  tempoRetorno: 5,
  exigirMatriculaQuiosque: true,
  biometriaObrigatoria: false,
  livenessMinConfidence: 90,
  faceMatchThreshold: 90,
  exigirLocalizacao: false,
  validarPerimetro: false,
  raioPermitido: 100,
  geofenceLatitude: null,
  geofenceLongitude: null,
  horarioInicio: '00:00',
  horarioFim: '23:59',
  maxOfflineAgeHours: 72,
};

export function normalizedConfig(raw: Record<string, unknown>): JourneyConfig {
  return {
    ...defaultConfig,
    ...raw,
    exigirMatriculaQuiosque: raw.exigirMatriculaQuiosque !== false,
    biometriaObrigatoria: requiresBiometrics(raw),
    ...biometricThresholds(raw),
    geofenceLatitude: raw.geofenceLatitude == null
      ? null
      : Number(raw.geofenceLatitude),
    geofenceLongitude: raw.geofenceLongitude == null
      ? null
      : Number(raw.geofenceLongitude),
  };
}

export default function RepConfig() {
  const [config, setConfig] = useState<JourneyConfig>(defaultConfig);
  const [configSnapshot, setConfigSnapshot] = useState<ConfigSnapshot | null>(null);
  const [saving, setSaving] = useState(false);
  const [commercialState, setCommercialState] = useState(() => getCommercialPlanState());
  const [devices, setDevices] = useState<KioskDevice[]>([]);
  const [deviceName, setDeviceName] = useState('');
  const [deviceBusy, setDeviceBusy] = useState(false);
  const [pairCode, setPairCode] = useState<{code:string;expiresAt:string}|null>(null);
  const { activeOrganizationId, activeOrganization } = useOrganization();
  const {
    companies,
    activeCompany,
    activeCompanyId,
    selectCompany,
    loading: loadingCompanies,
  } = useOrganizationCompanies();
  const savedConfigs = useRef(new Map<string, {
    company: NonNullable<typeof activeCompany>;
    repConfig: Record<string, unknown>;
  }>());
  const { toast } = useToast();

  useEffect(() => {
    let active = true;
    const saved = savedConfigs.current.get(JSON.stringify([activeOrganizationId, activeCompanyId]));
    const repConfig = saved && saved.company === activeCompany
      ? saved.repConfig
      : activeCompany?.rep_config ?? null;
    const raw = repConfig ?? {};
    setConfig(normalizedConfig(raw));
    setConfigSnapshot(null);

    if (activeOrganizationId && activeCompany && activeCompany.id === activeCompanyId) {
      const snapshot = {
        organizationId: activeOrganizationId,
        companyId: activeCompany.id,
        companyName: activeCompany.nome,
        repConfig,
      };
      if (snapshot.repConfig === null) {
        // Both SQL NULL and the JSON value null arrive as null in JavaScript.
        void (async () => {
          try {
            const { data, error } = await supabase.from('companies')
              .select('rep_config_text:rep_config::text')
              .eq('organization_id', snapshot.organizationId)
              .eq('id', snapshot.companyId)
              .maybeSingle();
            if (!active) return;
            if (error || !data) {
              toast({
                title: 'Falha ao carregar configurações',
                description: error?.message || 'Atualize a página e verifique seu acesso.',
                variant: 'destructive',
              });
              return;
            }
            if (data.rep_config_text !== null && data.rep_config_text !== 'null') {
              toast({
                title: 'Configurações alteradas',
                description: 'Atualize a página e confira as regras antes de salvar.',
                variant: 'destructive',
              });
              return;
            }
            setConfigSnapshot({ ...snapshot, jsonNull: data.rep_config_text === 'null' });
          } catch {
            if (active) toast({ title: 'Falha ao carregar configurações', description: 'Atualize a página e tente novamente.', variant: 'destructive' });
          }
        })();
      } else if (typeof snapshot.repConfig === 'object' && !Array.isArray(snapshot.repConfig)) {
        setConfigSnapshot({ ...snapshot, jsonNull: false });
      } else {
        toast({
          title: 'Configuração inválida',
          description: 'A configuração do estabelecimento não é um objeto. Atualize a página e verifique os dados.',
          variant: 'destructive',
        });
      }
    }

    if (!activeOrganizationId) return;
    void supabase.from('organization_subscriptions')
      .select('plan')
      .eq('organization_id', activeOrganizationId)
      .maybeSingle()
      .then(({ data }) => {
        if (!active) return;
        const plan: CommercialPlan = data?.plan === 'enterprise' || data?.plan === 'pro'
          ? data.plan
          : 'trial';
        setCommercialState(getCommercialPlanState({ plan, repConfig: raw }));
      });
    return () => { active = false; };
  }, [activeCompany, activeCompanyId, activeOrganizationId, toast]);

  const loadDevices = useCallback(async () => {
    if (!activeOrganizationId) return;
    const { data, error } = await supabase.functions.invoke<KioskDevice[]>(
      'access-admin',
      { body: { action: 'device-list', organizationId: activeOrganizationId } },
    );
    if (error) {
      toast({ title: 'Falha ao carregar dispositivos', variant: 'destructive' });
      return;
    }
    setDevices(data || []);
  }, [activeOrganizationId, toast]);

  useEffect(() => {
    void loadDevices();
  }, [loadDevices]);

  const provisionDevice = async () => {
    if (!activeOrganizationId || !activeCompanyId || !deviceName.trim()) {
      toast({
        title: 'Informe o estabelecimento e o nome do terminal',
        variant: 'destructive',
      });
      return;
    }
    setDeviceBusy(true);
    const { data, error } = await supabase.functions.invoke<
      { code: string; expiresAt: string }
    >('access-admin', {
      body: {
        action: activeOrganization && validPublicTenantSlug(activeOrganization.domain_slug || activeOrganization.slug)
          ? 'device-pair-numeric' : 'device-pair',
        organizationId: activeOrganizationId,
        companyId: activeCompanyId,
        deviceName: deviceName.trim(),
      },
    });
    setDeviceBusy(false);
    if (error || !data?.code || !data.expiresAt) {
      toast({
        title: 'Provisionamento não concluído',
        description: error?.message,
        variant: 'destructive',
      });
      return;
    }
    setPairCode(data);
    setDeviceName('');
    toast({ title: 'Código criado', description: 'Informe o código no aparelho que será usado como quiosque.' });
  };

  const revokeDevice = async (deviceId: string) => {
    if (!activeOrganizationId || !window.confirm('Revogar este terminal? Ele deixará de registrar ponto até ser vinculado novamente.')) return;
    const revokedDevice = devices.find((device) => device.id === deviceId);
    const { error } = await supabase.functions.invoke('access-admin', {
      body: {
        action: 'device-revoke',
        organizationId: activeOrganizationId,
        deviceId,
      },
    });
    if (error) {
      toast({ title: 'Falha ao revogar', description: error.message, variant: 'destructive' });
      return;
    }
    if (getKioskDeviceCredentials()?.publicId === revokedDevice?.public_id) {
      deactivateKioskDevice();
    }
    await loadDevices();
    toast({ title: 'Dispositivo revogado' });
  };

  const update = <K extends keyof JourneyConfig>(
    key: K,
    value: JourneyConfig[K],
  ) => setConfig((current) => ({ ...current, [key]: value }));

  const handleSave = async () => {
    if (saving) return;
    if (!activeCompanyId || !activeOrganizationId || !configSnapshot
      || configSnapshot.companyId !== activeCompanyId
      || configSnapshot.organizationId !== activeOrganizationId) {
      toast({ title: 'Selecione um estabelecimento', variant: 'destructive' });
      return;
    }
    if (
      !config.exigirMatriculaQuiosque
      && !config.biometriaObrigatoria
    ) {
      toast({
        title: 'Ative a biometria facial',
        description: 'A identificação sem matrícula precisa de biometria obrigatória.',
        variant: 'destructive',
      });
      return;
    }
    if (
      config.biometriaObrigatoria
      && !isFeatureEnabled(commercialState, 'biometria')
    ) {
      toast({
        title: 'Plano não habilita biometria',
        description: getFeatureAccessMessage('biometria'),
        variant: 'destructive',
      });
      return;
    }
    if (
      config.validarPerimetro
      && (!Number.isFinite(config.geofenceLatitude)
        || !Number.isFinite(config.geofenceLongitude))
    ) {
      toast({
        title: 'Coordenadas obrigatórias',
        description: 'Informe latitude e longitude do local autorizado.',
        variant: 'destructive',
      });
      return;
    }
    const journeyConfig = Object.fromEntries(
      (Object.keys(defaultConfig) as (keyof JourneyConfig)[])
        .filter((key) => key !== 'livenessMinConfidence' && key !== 'faceMatchThreshold')
        .map((key) => [key, config[key]]),
    );
    const nextConfig = {
      ...configSnapshot.repConfig,
      ...journeyConfig,
      biometriaAtiva: config.biometriaObrigatoria,
      validacaoBiometrica: config.biometriaObrigatoria,
    } as Json;

    setSaving(true);
    try {
      const { data, error } = await supabase.rpc('compare_and_set_company_rep_config', {
        p_organization_id: activeOrganizationId,
        p_company_id: activeCompanyId,
        p_expected: configSnapshot.repConfig as Json,
        p_expected_is_sql_null: configSnapshot.repConfig === null && !configSnapshot.jsonNull,
        p_next: nextConfig,
      });
      if (error) {
        toast({ title: 'Falha ao salvar', description: error.message, variant: 'destructive' });
        return;
      }
      if (!data || data.length !== 1) {
        toast({
          title: 'Configurações não foram salvas',
          description: 'As regras podem ter sido alteradas ou o estabelecimento pode estar indisponível. Atualize a página e verifique seu acesso antes de tentar novamente.',
          variant: 'destructive',
        });
        return;
      }
      const savedConfig = data[0].rep_config;
      if (!savedConfig || typeof savedConfig !== 'object' || Array.isArray(savedConfig)) {
        setConfigSnapshot((current) => current === configSnapshot ? null : current);
        toast({
          title: 'Não foi possível confirmar as regras salvas',
          description: 'Atualize a página e confira a configuração do estabelecimento.',
          variant: 'destructive',
        });
        return;
      }
      if (activeCompany && activeCompany.id === activeCompanyId) {
        savedConfigs.current.set(JSON.stringify([activeOrganizationId, activeCompanyId]), {
          company: activeCompany,
          repConfig: savedConfig,
        });
      }
      setConfigSnapshot((current) => current === configSnapshot
        ? { ...current, repConfig: savedConfig, jsonNull: false }
        : current);
      toast({
        title: 'Regras atualizadas',
        description: `Configurações de ${configSnapshot.companyName} salvas. As próximas marcações serão validadas pelo backend.`,
      });
    } catch (error) {
      toast({
        title: 'Falha ao salvar',
        description: error instanceof Error ? error.message : 'Tente novamente.',
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">Configuração de Jornada</h1>
            <p className="text-muted-foreground">
              Regras operacionais aplicadas pelo servidor por estabelecimento
            </p>
          </div>
          <Button onClick={handleSave} disabled={saving || !configSnapshot || configSnapshot.companyId !== activeCompanyId || configSnapshot.organizationId !== activeOrganizationId}><Save className="mr-2 h-4 w-4" />{saving ? 'Salvando…' : 'Salvar'}</Button>
        </div>

        <Separator />

        {activeOrganization && <Card><CardContent className="pt-6"><TenantAccessLinks slug={activeOrganization.slug}/></CardContent></Card>}
        <Card>
          <CardContent className="pt-6">
            <Label>Estabelecimento</Label>
            <Select
              value={activeCompanyId}
              onValueChange={selectCompany}
              disabled={saving || loadingCompanies || companies.length === 0}
            >
              <SelectTrigger className="mt-2 max-w-md">
                <SelectValue placeholder="Selecione o estabelecimento" />
              </SelectTrigger>
              <SelectContent>
                {companies.map((company) => (
                  <SelectItem key={company.id} value={company.id}>
                    {company.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="h-5 w-5" /> Dispositivos autorizados
            </CardTitle>
            <CardDescription>
              Cada terminal recebe uma credencial própria, revogável e vinculada à organização
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex flex-wrap gap-2">
              <Input
                className="max-w-sm"
                placeholder="Ex.: Recepção da matriz"
                value={deviceName}
                onChange={(event) => setDeviceName(event.target.value)}
              />
              <Button disabled={deviceBusy} onClick={provisionDevice}>
                <KeyRound className="mr-2 h-4 w-4" />
                {deviceBusy ? 'Gerando…' : 'Gerar código de vinculação'}
              </Button>
            </div>
            {pairCode && <div className="rounded-lg border bg-muted/40 p-4" role="status">
              <p className="font-medium">Código de uso único</p>
              <p className="mt-1 break-all font-mono text-lg tracking-wide select-all">{/^\d{8}$/.test(pairCode.code) ? pairCode.code : pairCode.code.match(/.{1,4}/g)?.join('-')}</p>
              <p className="mt-2 text-sm text-muted-foreground">No aparelho dedicado, abra <strong className="break-all">{activeOrganization && validPublicTenantSlug(activeOrganization.domain_slug || activeOrganization.slug) ? `https://${activeOrganization.domain_slug || activeOrganization.slug}-quiosque.wfponto.com.br/` : activeOrganization && validTenantSlug(activeOrganization.domain_slug || activeOrganization.slug) ? tenantUrl(activeOrganization.domain_slug || activeOrganization.slug, 'quiosque') : `${window.location.origin}/#/terminal`}</strong> e digite este código. Válido até {new Date(pairCode.expiresAt).toLocaleTimeString('pt-BR', {hour:'2-digit',minute:'2-digit'})}.</p>
              <Button className="mt-2" variant="outline" size="sm" onClick={()=>setPairCode(null)}>Ocultar código</Button>
            </div>}
            {getKioskDeviceCredentials() && (
              <p className="text-sm text-emerald-700">
                Este navegador possui uma credencial de dispositivo ativa nesta sessão.
              </p>
            )}
            <div className="space-y-2">
              {devices
                .filter((device) => !activeCompanyId || device.company_id === activeCompanyId)
                .map((device) => (
                  <div
                    key={device.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{device.name}</span>
                        <Badge variant={device.status === 'active' ? 'secondary' : 'outline'}>
                          {device.status}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        ID {device.public_id} • Último contato:{' '}
                        {device.last_seen_at
                          ? new Date(device.last_seen_at).toLocaleString('pt-BR')
                          : 'nunca'}
                      </p>
                    </div>
                    {device.status === 'active' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void revokeDevice(device.id)}
                      >
                        <ShieldOff className="mr-2 h-4 w-4" />Revogar
                      </Button>
                    )}
                  </div>
                ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MonitorSmartphone className="h-5 w-5" /> Experiência do quiosque
            </CardTitle>
            <CardDescription>Preferências visuais do terminal</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <ToggleRow
              label="Solicitar matrícula no quiosque"
              description="Ativado: solicita matrícula. Desativado: inicia o reconhecimento facial com um toque."
              checked={config.exigirMatriculaQuiosque}
              onChange={(value) => update('exigirMatriculaQuiosque', value)}
            />
            <ToggleRow
              label="Tela cheia automática"
              description="Solicitar modo de tela cheia ao abrir o quiosque"
              checked={config.fullscreenAuto}
              onChange={(value) => update('fullscreenAuto', value)}
            />
            <ToggleRow
              label="Som de confirmação"
              description="Emitir confirmação sonora após a marcação"
              checked={config.somConfirmacao}
              onChange={(value) => update('somConfirmacao', value)}
            />
            <ToggleRow
              label="Retorno automático"
              description="Voltar à identificação após exibir o comprovante"
              checked={config.retornoAutomatico}
              onChange={(value) => update('retornoAutomatico', value)}
            />
            <div className="space-y-2">
              <Label>Tempo de retorno (segundos)</Label>
              <Input
                className="w-32"
                type="number"
                min={1}
                max={30}
                value={config.tempoRetorno}
                onChange={(event) => update(
                  'tempoRetorno',
                  Math.min(30, Math.max(1, Number(event.target.value) || 5)),
                )}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Camera className="h-5 w-5" /> Validação facial
            </CardTitle>
            <CardDescription>
              Identificação, prova de vida e comparação facial processadas no servidor
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <ToggleRow
              label="Biometria obrigatória"
              description="Exigir token biométrico válido e não reutilizado em cada marcação"
              checked={config.biometriaObrigatoria}
              onChange={(value) => update('biometriaObrigatoria', value)}
            />
            <ConfidenceSlider
              label="Confiança mínima de vivacidade"
              value={config.livenessMinConfidence}
              onChange={(value) => update('livenessMinConfidence', value)}
              disabled
            />
            <ConfidenceSlider
              label="Similaridade facial mínima"
              value={config.faceMatchThreshold}
              onChange={(value) => update('faceMatchThreshold', value)}
              disabled
            />
            <p className="text-xs text-muted-foreground">
              Os valores acima são apenas referências salvas e não alteram o motor facial.
              O servidor aplica seus próprios limites; ajustes por empresa ainda não estão disponíveis.
              A calibração exige testes de aceitação, rejeição e tentativas de fraude antes da operação em produção.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MapPin className="h-5 w-5" /> Localização autorizada
            </CardTitle>
            <CardDescription>
              A decisão é recalculada no backend; a aprovação do navegador não é aceita
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <ToggleRow
              label="Exigir localização"
              description="Recusar marcações sem coordenadas"
              checked={config.exigirLocalizacao}
              onChange={(value) => update('exigirLocalizacao', value)}
            />
            <ToggleRow
              label="Validar perímetro"
              description="Recusar marcações fora do raio configurado"
              checked={config.validarPerimetro}
              onChange={(value) => update('validarPerimetro', value)}
            />
            {config.validarPerimetro && (
              <div className="space-y-4">
              <p className="text-sm text-muted-foreground">Toque no mapa para escolher o local. Você também pode informar as coordenadas abaixo. A precisão da localização varia conforme o aparelho.</p>
              <GeofenceMap latitude={config.geofenceLatitude} longitude={config.geofenceLongitude} radius={config.raioPermitido} onSelect={(latitude, longitude) => setConfig(current => ({ ...current, geofenceLatitude: latitude, geofenceLongitude: longitude }))} />
              <div className="grid gap-4 sm:grid-cols-3">
                <NumberField
                  label="Latitude"
                  value={config.geofenceLatitude}
                  step="0.000001"
                  onChange={(value) => update('geofenceLatitude', value)}
                />
                <NumberField
                  label="Longitude"
                  value={config.geofenceLongitude}
                  step="0.000001"
                  onChange={(value) => update('geofenceLongitude', value)}
                />
                <NumberField
                  label="Raio (metros)"
                  value={config.raioPermitido}
                  min={10}
                  max={5000}
                  onChange={(value) => update('raioPermitido', value || 100)}
                />
              </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Clock className="h-5 w-5" /> Janela operacional
            </CardTitle>
            <CardDescription>
              Marcações fora desta janela são registradas e sinalizadas em Batidas. Os horários seguem o fuso da organização.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label>Início</Label>
              <Input
                type="time"
                value={config.horarioInicio}
                onChange={(event) => update('horarioInicio', event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>Fim</Label>
              <Input
                type="time"
                value={config.horarioFim}
                onChange={(event) => update('horarioFim', event.target.value)}
              />
            </div>
            <NumberField
              label="Sincronização offline (horas)"
              value={config.maxOfflineAgeHours}
              min={1}
              max={168}
              onChange={(value) => update('maxOfflineAgeHours', value || 72)}
            />
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <Label>{label}</Label>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      <Switch aria-label={label} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

function ConfidenceSlider({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <Label>{label}</Label>
        <span className="font-mono text-sm font-semibold text-primary">{value}%</span>
      </div>
      <Slider
        value={[value]}
        onValueChange={([next]) => onChange(next)}
        disabled={disabled}
        min={1}
        max={100}
        step={1}
      />
    </div>
  );
}

function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step,
}: {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  min?: number;
  max?: number;
  step?: string;
}) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <Input
        type="number"
        value={value ?? ''}
        min={min}
        max={max}
        step={step}
        onChange={(event) => onChange(
          event.target.value === '' ? null : Number(event.target.value),
        )}
      />
    </div>
  );
}
