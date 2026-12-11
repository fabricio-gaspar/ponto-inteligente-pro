import { loadCommercialState } from '@/services/commercialAccessService';
import React, { useState, useEffect } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Slider } from '@/components/ui/slider';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Save, Loader2, RefreshCw, Info, ScanFace, Zap, ShieldCheck, AlertCircle
} from 'lucide-react';
import { Separator } from '@/components/ui/separator';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { Progress } from '@/components/ui/progress';
import { getCommercialPlanState, getFeatureAccessMessage, isFeatureEnabled } from '@/lib/commercial';
import { useOrganization } from '@/contexts/OrganizationContext';
import { useOrganizationCompanies } from '@/hooks/useOrganizationCompanies';
import type { Json } from '@/integrations/supabase/types';

interface BiometriaState {
  // Manutenção de Biometrias
  salvarFotoQuiosque: boolean;
  provaVidaCadastro: boolean;
  provaVidaCadastroConfianca: number;
  provaVidaReconhecimento: boolean;
  provaVidaReconhecimentoConfianca: number;
  confiancaMinReconhecimento: number;

  // Performance
  biometryCaptureResolution: number;

  // Legados (preservar compatibilidade)
  biometryBlurDetection: boolean;
  biometryBlurThreshold: number;
  biometryMinLighting: boolean;
  biometryLightingMin: number;
  biometryLightingMax: number;
  biometryFramingCheck: boolean;
  biometryMinQuality: number;
}

const defaultState: BiometriaState = {
  salvarFotoQuiosque: true,
  provaVidaCadastro: false,
  provaVidaCadastroConfianca: 50,
  provaVidaReconhecimento: true,
  provaVidaReconhecimentoConfianca: 30,
  confiancaMinReconhecimento: 60,
  biometryCaptureResolution: 480,
  biometryBlurDetection: true,
  biometryBlurThreshold: 200,
  biometryMinLighting: true,
  biometryLightingMin: 30,
  biometryLightingMax: 230,
  biometryFramingCheck: false,
  biometryMinQuality: 0.55,
};

function parseBiometricConfig(raw: Record<string, unknown>): Partial<BiometriaState> {
  const parsed: Partial<BiometriaState> = {};
  for (const key of Object.keys(defaultState) as Array<keyof BiometriaState>) {
    const value = raw[key];
    if (typeof value === typeof defaultState[key]) {
      Object.assign(parsed, { [key]: value });
    }
  }
  return parsed;
}

async function normalizarFotoCanvas(base64: string): Promise<string> {
  return new Promise((resolve) => {
    const src = base64.startsWith('data:') ? base64 : `data:image/jpeg;base64,${base64}`;
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const cropW = img.naturalWidth * 0.6;
      const cropH = img.naturalHeight * 0.7;
      const sx = (img.naturalWidth - cropW) / 2;
      const sy = img.naturalHeight * 0.15;
      canvas.width = Math.round(cropW);
      canvas.height = Math.round(cropH);
      const ctx = canvas.getContext('2d');
      if (!ctx) { resolve(base64); return; }
      ctx.drawImage(img, sx, sy, cropW, cropH, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => resolve(base64);
    img.src = src;
  });
}

// Row: label + switch or select in a uniform layout
function ConfigRow({ label, description, children }: { label: string; description?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-foreground">{label}</p>
        {description && <p className="text-xs text-muted-foreground mt-0.5">{description}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function SectionHeader({ title }: { title: string }) {
  return (
    <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-1 mt-1">
      {title}
    </p>
  );
}

export default function BiometriaConfig() {
  const [state, setState] = useState<BiometriaState>(defaultState);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [normalizing, setNormalizing] = useState(false);
  const [normalizeProgress, setNormalizeProgress] = useState<{ current: number; total: number } | null>(null);
  const [biometriaAtiva, setBiometriaAtiva] = useState(true);
  const [commercialState, setCommercialState] = useState(() => getCommercialPlanState());
  const { toast } = useToast();
  const { activeOrganizationId } = useOrganization();
  const {
    companies,
    activeCompany,
    activeCompanyId,
    selectCompany,
    loading: loadingCompanies,
  } = useOrganizationCompanies();

  useEffect(() => {
    const load = async () => {
      setCommercialState(await loadCommercialState().catch(() => getCommercialPlanState()));
      if (activeCompany?.rep_config) {
        const rc = activeCompany.rep_config;
        if (typeof rc.biometriaAtiva === 'boolean') setBiometriaAtiva(rc.biometriaAtiva);
        setState((previous) => ({ ...previous, ...parseBiometricConfig(rc) }));
      }
      setLoading(false);
    };
    void load();
  }, [activeCompany]);

  const handleSave = async () => {
    if (!isFeatureEnabled(commercialState, 'biometria')) {
      toast({ title: 'Plano não habilita biometria', description: getFeatureAccessMessage('biometria'), variant: 'destructive' });
      return;
    }

    setSaving(true);
    try {
      if (!activeCompany || !activeOrganizationId) {
        toast({ title: 'Erro', description: 'Selecione um estabelecimento.', variant: 'destructive' });
        return;
      }
      const existingConfig = activeCompany.rep_config || {};
      const merged = { ...existingConfig, ...state };
      const { error } = await supabase
        .from('companies')
        .update({ rep_config: merged as unknown as Json })
        .eq('organization_id', activeOrganizationId)
        .eq('id', activeCompany.id);
      if (error) throw error;
      toast({ title: 'Configurações salvas', description: 'Configurações de biometria facial salvas com sucesso.' });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Falha ao salvar.';
      toast({ title: 'Erro ao salvar', description: message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const handleNormalizarFotos = async () => {
    setNormalizing(true);
    setNormalizeProgress(null);
    try {
      const { data: employees, error } = await supabase
        .from('employees')
        .select('id, nome, foto_base64')
        .eq('organization_id', activeOrganizationId!)
        .eq('facial_enabled', true)
        .eq('ativo', true)
        .not('foto_base64', 'is', null);

      if (error) throw error;
      const total = (employees || []).length;
      if (total === 0) {
        toast({ title: 'Nenhum funcionário', description: 'Nenhum funcionário com biometria ativa e foto cadastrada.' });
        return;
      }
      let processados = 0;
      let erros = 0;
      for (const emp of employees || []) {
        setNormalizeProgress({ current: processados + 1, total });
        try {
          const normalizada = await normalizarFotoCanvas(emp.foto_base64!);
          await supabase
            .from('employees')
            .update({ foto_base64: normalizada })
            .eq('organization_id', activeOrganizationId!)
            .eq('id', emp.id);
          processados++;
        } catch (e) {
          erros++;
          processados++;
        }
      }
      toast({
        title: 'Normalização concluída',
        description: `${processados - erros} fotos normalizadas.${erros > 0 ? ` ${erros} erros.` : ''}`,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Erro desconhecido';
      toast({ title: 'Erro', description: message, variant: 'destructive' });
    } finally {
      setNormalizing(false);
      setNormalizeProgress(null);
    }
  };

  const set = <K extends keyof BiometriaState>(key: K, value: BiometriaState[K]) =>
    setState(prev => ({ ...prev, [key]: value }));

  if (loading) return <AppLayout><div className="flex items-center justify-center h-64 text-muted-foreground">Carregando...</div></AppLayout>;

  return (
    <AppLayout>
      <div className="space-y-5 max-w-2xl">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Biometria Facial</h1>
            <p className="text-muted-foreground text-sm">Configurações de reconhecimento e qualidade biométrica</p>
          </div>
          <div className="text-right">
            <p className="text-sm font-medium">Plano atual: {commercialState.plan.toUpperCase()}</p>
            <p className="text-xs text-muted-foreground">Limite de funcionários: {commercialState.employeesLimit}</p>
          </div>
          <Button onClick={handleSave} disabled={saving || !isFeatureEnabled(commercialState, 'biometria')}>
            {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
            {saving ? 'Salvando...' : 'Salvar'}
          </Button>
        </div>

        <Card>
          <CardContent className="pt-6">
            <Label>Estabelecimento</Label>
            <Select
              value={activeCompanyId}
              onValueChange={selectCompany}
              disabled={loadingCompanies || companies.length === 0}
            >
              <SelectTrigger className="mt-2">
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

        {!isFeatureEnabled(commercialState, 'biometria') && (
          <div className="flex items-start gap-3 p-4 rounded-lg bg-destructive/10 border border-destructive/30">
            <AlertCircle className="w-5 h-5 text-destructive mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-medium text-destructive">Recurso bloqueado para o plano atual</p>
              <p className="text-xs text-destructive/80 mt-0.5">{getFeatureAccessMessage('biometria')}</p>
            </div>
          </div>
        )}

        {/* Banner: biometria desativada */}
        {!biometriaAtiva && (
          <div className="flex items-start gap-3 p-4 rounded-lg bg-warning/10 border border-warning/30">
            <AlertCircle className="w-5 h-5 text-warning mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-medium text-warning">Biometria facial desativada</p>
              <p className="text-xs text-warning/80 mt-0.5">O quiosque está operando apenas por matrícula. Para ativar a biometria facial, abra Configuração de Jornada → Modo Quiosque.</p>
            </div>
          </div>
        )}

        {/* ── MANUTENÇÃO DE BIOMETRIAS ─────────────────────────── */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <ScanFace className="w-4 h-4 text-primary" />
              Manutenção de Biometrias
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            <ConfigRow
              label="Salvar foto na captura do quiosque (se vazia)"
              description="Foto capturada no quiosque é salva no cadastro do funcionário caso ele não tenha uma"
            >
              <Switch checked={state.salvarFotoQuiosque} onCheckedChange={v => set('salvarFotoQuiosque', v)} />
            </ConfigRow>

            <Separator />

            <ConfigRow
              label="Realizar prova de vida durante o cadastramento"
              description="Verifica que há uma pessoa real na câmera ao cadastrar biometria"
            >
              <Switch checked={state.provaVidaCadastro} onCheckedChange={v => set('provaVidaCadastro', v)} />
            </ConfigRow>

            {state.provaVidaCadastro && (
              <div className="flex items-center gap-3 pl-4 py-1">
                <Label className="text-sm text-muted-foreground whitespace-nowrap">Nível mínimo de confiança (0–100):</Label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={state.provaVidaCadastroConfianca}
                  onChange={e => set('provaVidaCadastroConfianca', Number(e.target.value))}
                  className="w-20 h-8 text-center"
                />
              </div>
            )}

            <Separator />

            <ConfigRow
              label="Realizar prova de vida durante o reconhecimento"
              description="Verifica que há uma pessoa real antes de cada batida de ponto"
            >
              <Switch checked={state.provaVidaReconhecimento} onCheckedChange={v => set('provaVidaReconhecimento', v)} />
            </ConfigRow>

            {state.provaVidaReconhecimento && (
              <div className="flex items-center gap-3 pl-4 py-1">
                <Label className="text-sm text-muted-foreground whitespace-nowrap">Nível mínimo de confiança (0–100):</Label>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={state.provaVidaReconhecimentoConfianca}
                  onChange={e => set('provaVidaReconhecimentoConfianca', Number(e.target.value))}
                  className="w-20 h-8 text-center"
                />
              </div>
            )}

            <Separator />

            <div className="flex items-center gap-4 py-3">
              <div className="flex-1">
                <p className="text-sm font-medium text-foreground">Nível mínimo de confiança no reconhecimento</p>
                <p className="text-xs text-muted-foreground mt-0.5">Score mínimo para aceitar uma identificação facial (0–100)</p>
              </div>
              <Input
                type="number"
                min={0}
                max={100}
                value={state.confiancaMinReconhecimento}
                onChange={e => set('confiancaMinReconhecimento', Number(e.target.value))}
                className="w-20 h-8 text-center shrink-0"
              />
            </div>

            <div className="flex items-start gap-2 p-3 bg-muted/50 rounded-lg">
              <Info className="w-4 h-4 text-muted-foreground mt-0.5 shrink-0" />
              <p className="text-xs text-muted-foreground">
                Quanto mais alto o nível mínimo, maior a confiança exigida para reconhecer um funcionário. 
                Valores muito altos podem aumentar as rejeições em câmeras de menor qualidade.
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="w-4 h-4 text-primary" />
              Validação profissional no servidor
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              A marcação biométrica usa sessão AWS Face Liveness criada pelo
              backend, compara somente o funcionário identificado pela matrícula
              e entrega ao registro de ponto um token temporário validado pelo
              servidor. Filtros por sexo, idade, cabelo ou óculos não são usados.
            </p>
          </CardContent>
        </Card>

        {/* ── PERFORMANCE ──────────────────────────────────────────── */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Zap className="w-4 h-4 text-primary" />
              Performance
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-4">
              <div className="flex-1">
                <p className="text-sm font-medium text-foreground">Resolução de captura</p>
                <p className="text-xs text-muted-foreground mt-0.5">Resolução usada na captura da câmera do quiosque</p>
              </div>
              <Select
                value={String(state.biometryCaptureResolution)}
                onValueChange={v => set('biometryCaptureResolution', Number(v))}
              >
                <SelectTrigger className="w-28 h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="320">320p</SelectItem>
                  <SelectItem value="480">480p</SelectItem>
                  <SelectItem value="720">720p</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <Separator />

            <div className="space-y-2">
              <p className="text-sm font-medium text-foreground">Normalizar Fotos para Biometria</p>
              <p className="text-xs text-muted-foreground">
                Aplica o recorte facial padrão (60% × 70%) em todas as fotos dos funcionários com biometria ativa, 
                alinhando-as com o enquadramento da câmera do quiosque.
              </p>
              {normalizing && normalizeProgress && (
                <div className="space-y-1">
                  <Progress value={(normalizeProgress.current / normalizeProgress.total) * 100} className="h-2" />
                  <p className="text-xs text-muted-foreground text-center">
                    {normalizeProgress.current} / {normalizeProgress.total} fotos processadas...
                  </p>
                </div>
              )}
              <Button
                variant="outline"
                onClick={handleNormalizarFotos}
                disabled={normalizing}
                className="w-full sm:w-auto"
              >
                {normalizing
                  ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Normalizando...</>
                  : <><RefreshCw className="w-4 h-4 mr-2" />Normalizar Fotos para Biometria</>
                }
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
