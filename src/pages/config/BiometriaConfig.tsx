import React, { useState, useEffect } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Slider } from '@/components/ui/slider';
import { Save, ScanFace, Eye, Sun, Frame, ClipboardCheck, ShieldCheck, ShieldAlert, Shield, ShieldOff, Zap, Loader2, Star, RefreshCw } from 'lucide-react';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { Progress } from '@/components/ui/progress';

interface BiometryConfig {
  biometryQualityLevel: 'baixo' | 'medio' | 'alto' | 'rigoroso';
  biometryMinQuality: number;
  biometryBlurDetection: boolean;
  biometryBlurThreshold: number;
  biometryMinLighting: boolean;
  biometryLightingMin: number;
  biometryLightingMax: number;
  biometryFramingCheck: boolean;
  biometryFramingMinPercent: number;
  biometrySaveScores: boolean;
  biometryCaptureResolution: number;
  biometryComparisonSize: number;
  biometryPreloadPhotos: boolean;
  biometryCacheTTL: number;
}

const PRESETS: Record<string, Omit<BiometryConfig, 'biometryBlurDetection' | 'biometryMinLighting' | 'biometryFramingCheck' | 'biometrySaveScores' | 'biometryCaptureResolution' | 'biometryComparisonSize' | 'biometryPreloadPhotos' | 'biometryCacheTTL'>> = {
  baixo: { biometryQualityLevel: 'baixo', biometryMinQuality: 0.55, biometryBlurThreshold: 200, biometryLightingMin: 30, biometryLightingMax: 230, biometryFramingMinPercent: 0.15 },
  medio: { biometryQualityLevel: 'medio', biometryMinQuality: 0.70, biometryBlurThreshold: 500, biometryLightingMin: 40, biometryLightingMax: 220, biometryFramingMinPercent: 0.30 },
  alto: { biometryQualityLevel: 'alto', biometryMinQuality: 0.80, biometryBlurThreshold: 800, biometryLightingMin: 50, biometryLightingMax: 210, biometryFramingMinPercent: 0.40 },
  rigoroso: { biometryQualityLevel: 'rigoroso', biometryMinQuality: 0.90, biometryBlurThreshold: 1200, biometryLightingMin: 60, biometryLightingMax: 200, biometryFramingMinPercent: 0.50 },
};

const defaultConfig: BiometryConfig = {
  biometryQualityLevel: 'medio',
  biometryMinQuality: 0.70,
  biometryBlurDetection: true,
  biometryBlurThreshold: 500,
  biometryMinLighting: true,
  biometryLightingMin: 40,
  biometryLightingMax: 220,
  biometryFramingCheck: true,
  biometryFramingMinPercent: 0.30,
  biometrySaveScores: true,
  biometryCaptureResolution: 480,
  biometryComparisonSize: 32,
  biometryPreloadPhotos: true,
  biometryCacheTTL: 300,
};

const levelMeta: Record<string, { label: string; icon: React.ElementType; color: string; description: string; recommended?: boolean }> = {
  baixo: { label: 'Baixo', icon: ShieldOff, color: 'text-primary bg-primary/10 border-primary/40', description: 'Recomendado para tablets — aceita variações de câmeras comuns', recommended: true },
  medio: { label: 'Médio', icon: Shield, color: 'text-blue-600 bg-blue-100 border-blue-300', description: 'Equilibrado — bom para uso geral' },
  alto: { label: 'Alto', icon: ShieldAlert, color: 'text-orange-600 bg-orange-100 border-orange-300', description: 'Rigoroso — exige boa iluminação e enquadramento' },
  rigoroso: { label: 'Rigoroso', icon: ShieldCheck, color: 'text-red-600 bg-red-100 border-red-300', description: 'Máxima segurança — pode rejeitar capturas válidas' },
};

/**
 * Aplica crop facial (60%x70%, offset 15%) numa foto base64 via Canvas.
 * Mesmo algoritmo do captureFrame do quiosque.
 */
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

export default function BiometriaConfig() {
  const [config, setConfig] = useState<BiometryConfig>(defaultConfig);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [normalizing, setNormalizing] = useState(false);
  const [normalizeProgress, setNormalizeProgress] = useState<{ current: number; total: number } | null>(null);
  const { toast } = useToast();

  useEffect(() => {
    const load = async () => {
      const { data } = await supabase.from('companies').select('rep_config').limit(1).maybeSingle();
      if (data?.rep_config) {
        const rc = data.rep_config as any;
        setConfig(prev => ({
          ...prev,
          ...(rc.biometryQualityLevel !== undefined && { biometryQualityLevel: rc.biometryQualityLevel }),
          ...(rc.biometryMinQuality !== undefined && { biometryMinQuality: rc.biometryMinQuality }),
          ...(rc.biometryBlurDetection !== undefined && { biometryBlurDetection: rc.biometryBlurDetection }),
          ...(rc.biometryBlurThreshold !== undefined && { biometryBlurThreshold: rc.biometryBlurThreshold }),
          ...(rc.biometryMinLighting !== undefined && { biometryMinLighting: rc.biometryMinLighting }),
          ...(rc.biometryLightingMin !== undefined && { biometryLightingMin: rc.biometryLightingMin }),
          ...(rc.biometryLightingMax !== undefined && { biometryLightingMax: rc.biometryLightingMax }),
          ...(rc.biometryFramingCheck !== undefined && { biometryFramingCheck: rc.biometryFramingCheck }),
          ...(rc.biometryFramingMinPercent !== undefined && { biometryFramingMinPercent: rc.biometryFramingMinPercent }),
          ...(rc.biometrySaveScores !== undefined && { biometrySaveScores: rc.biometrySaveScores }),
          ...(rc.biometryCaptureResolution !== undefined && { biometryCaptureResolution: rc.biometryCaptureResolution }),
          ...(rc.biometryComparisonSize !== undefined && { biometryComparisonSize: rc.biometryComparisonSize }),
          ...(rc.biometryPreloadPhotos !== undefined && { biometryPreloadPhotos: rc.biometryPreloadPhotos }),
          ...(rc.biometryCacheTTL !== undefined && { biometryCacheTTL: rc.biometryCacheTTL }),
        }));
      }
      setLoading(false);
    };
    load();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      const { data: company } = await supabase.from('companies').select('id, rep_config').limit(1).maybeSingle();
      if (!company) {
        toast({ title: 'Erro', description: 'Nenhuma empresa encontrada.', variant: 'destructive' });
        return;
      }
      const existingConfig = (company.rep_config as any) || {};
      const merged = { ...existingConfig, ...config };
      const { error } = await supabase.from('companies').update({ rep_config: merged as any }).eq('id', company.id);
      if (error) throw error;
      toast({ title: 'Configurações salvas', description: 'As configurações de biometria facial foram salvas com sucesso.' });
    } catch (err: any) {
      console.error('[BiometriaConfig] Erro ao salvar:', err);
      toast({ title: 'Erro ao salvar', description: err?.message || 'Falha ao salvar configurações.', variant: 'destructive' });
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
          await supabase.from('employees').update({ foto_base64: normalizada } as any).eq('id', emp.id);
          processados++;
        } catch (e) {
          console.error(`[Normalizar] Erro em ${emp.nome}:`, e);
          erros++;
          processados++;
        }
      }

      toast({
        title: 'Normalização concluída',
        description: `${processados - erros} fotos normalizadas com sucesso.${erros > 0 ? ` ${erros} erros.` : ''}`,
      });
    } catch (err: any) {
      toast({ title: 'Erro na normalização', description: err?.message, variant: 'destructive' });
    } finally {
      setNormalizing(false);
      setNormalizeProgress(null);
    }
  };

  const applyPreset = (level: string) => {
    const preset = PRESETS[level];
    if (preset) {
      setConfig(prev => ({ ...prev, ...preset }));
    }
  };

  const update = <K extends keyof BiometryConfig>(key: K, value: BiometryConfig[K]) => {
    setConfig(prev => {
      const next = { ...prev, [key]: value };
      // If manually adjusting quality, determine closest preset level
      if (key === 'biometryMinQuality') {
        const q = value as number;
        if (q >= 0.90) next.biometryQualityLevel = 'rigoroso';
        else if (q >= 0.80) next.biometryQualityLevel = 'alto';
        else if (q >= 0.70) next.biometryQualityLevel = 'medio';
        else next.biometryQualityLevel = 'baixo';
      }
      return next;
    });
  };

  const meta = levelMeta[config.biometryQualityLevel];
  const LevelIcon = meta.icon;

  if (loading) return <AppLayout><div className="flex items-center justify-center h-64 text-muted-foreground">Carregando...</div></AppLayout>;

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Biometria Facial</h1>
            <p className="text-muted-foreground">Configurações avançadas de qualidade da captura biométrica</p>
          </div>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
            {saving ? 'Salvando...' : 'Salvar'}
          </Button>
        </div>

        <Separator />

        {/* Current Level Indicator */}
        <div className={cn("flex items-center gap-3 p-4 rounded-lg border", meta.color)}>
          <LevelIcon className="w-6 h-6" />
          <div>
            <p className="font-semibold">Nível atual: {meta.label}</p>
            <p className="text-sm opacity-80">{meta.description}</p>
          </div>
        </div>

        <div className="grid gap-6">
          {/* Quality Level */}
          <Card className="shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><ScanFace className="w-5 h-5" />Nível de Qualidade</CardTitle>
              <CardDescription>Selecione um nível pré-definido ou ajuste manualmente o score mínimo</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {Object.entries(levelMeta).map(([key, m]) => {
                  const Icon = m.icon;
                  const isActive = config.biometryQualityLevel === key;
                  return (
                    <button
                      key={key}
                      onClick={() => applyPreset(key)}
                      className={cn(
                        "relative flex flex-col items-center gap-2 p-4 rounded-lg border-2 transition-all hover:scale-[1.02]",
                        isActive
                          ? "border-primary bg-primary/5 shadow-sm"
                          : "border-border hover:border-primary/40"
                      )}
                    >
                      {m.recommended && (
                        <span className="absolute -top-2 left-1/2 -translate-x-1/2 flex items-center gap-1 bg-primary text-primary-foreground text-[10px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap">
                          <Star className="w-2.5 h-2.5" /> Recomendado
                        </span>
                      )}
                      <Icon className={cn("w-6 h-6", isActive ? "text-primary" : "text-muted-foreground")} />
                      <span className={cn("text-sm font-medium", isActive ? "text-primary" : "text-foreground")}>{m.label}</span>
                    </button>
                  );
                })}
              </div>

              <Separator />

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label>Score Mínimo de Qualidade</Label>
                  <Badge variant="outline" className="font-mono">{Math.round(config.biometryMinQuality * 100)}%</Badge>
                </div>
                <Slider
                  value={[config.biometryMinQuality * 100]}
                  onValueChange={(val) => update('biometryMinQuality', val[0] / 100)}
                  min={60}
                  max={99}
                  step={1}
                />
                <p className="text-xs text-muted-foreground">
                  Capturas com score abaixo deste valor serão rejeitadas automaticamente.
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Blur Detection */}
          <Card className="shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Eye className="w-5 h-5" />Detecção de Desfoque (Blur)</CardTitle>
              <CardDescription>Rejeitar capturas com imagem desfocada</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <Label>Ativar Detecção de Desfoque</Label>
                  <p className="text-sm text-muted-foreground">Imagens desfocadas serão bloqueadas</p>
                </div>
                <Switch checked={config.biometryBlurDetection} onCheckedChange={(v) => update('biometryBlurDetection', v)} />
              </div>
              {config.biometryBlurDetection && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label>Sensibilidade (Variância mínima)</Label>
                    <Badge variant="outline" className="font-mono">{config.biometryBlurThreshold}</Badge>
                  </div>
                  <Slider
                    value={[config.biometryBlurThreshold]}
                    onValueChange={(val) => update('biometryBlurThreshold', val[0])}
                    min={100}
                    max={2000}
                    step={50}
                  />
                  <p className="text-xs text-muted-foreground">
                    Valores maiores = mais rigoroso. Imagens com variância abaixo deste valor são consideradas desfocadas.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Lighting */}
          <Card className="shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Sun className="w-5 h-5" />Iluminação</CardTitle>
              <CardDescription>Validar luminosidade da captura</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <Label>Ativar Validação de Iluminação</Label>
                  <p className="text-sm text-muted-foreground">Bloquear capturas muito escuras ou estouradas</p>
                </div>
                <Switch checked={config.biometryMinLighting} onCheckedChange={(v) => update('biometryMinLighting', v)} />
              </div>
              {config.biometryMinLighting && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label>Faixa de Luminosidade (0–255)</Label>
                    <Badge variant="outline" className="font-mono">{config.biometryLightingMin} — {config.biometryLightingMax}</Badge>
                  </div>
                  <Slider
                    value={[config.biometryLightingMin, config.biometryLightingMax]}
                    onValueChange={(val) => {
                      update('biometryLightingMin', val[0]);
                      update('biometryLightingMax', val[1]);
                    }}
                    min={0}
                    max={255}
                    step={5}
                    minStepsBetweenThumbs={4}
                  />
                  <p className="text-xs text-muted-foreground">
                    Capturas com luminosidade média fora desta faixa serão rejeitadas.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Framing */}
          <Card className="shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Frame className="w-5 h-5" />Enquadramento do Rosto</CardTitle>
              <CardDescription>Verificar se o rosto está bem posicionado na captura</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <Label>Ativar Verificação de Enquadramento</Label>
                  <p className="text-sm text-muted-foreground">Rosto parcialmente fora do quadro será rejeitado</p>
                </div>
                <Switch checked={config.biometryFramingCheck} onCheckedChange={(v) => update('biometryFramingCheck', v)} />
              </div>
              {config.biometryFramingCheck && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label>Percentual Mínimo de Padrão Facial</Label>
                    <Badge variant="outline" className="font-mono">{Math.round(config.biometryFramingMinPercent * 100)}%</Badge>
                  </div>
                  <Slider
                    value={[config.biometryFramingMinPercent * 100]}
                    onValueChange={(val) => update('biometryFramingMinPercent', val[0] / 100)}
                    min={10}
                    max={70}
                    step={5}
                  />
                  <p className="text-xs text-muted-foreground">
                    Score mínimo do padrão facial detectado. Valores maiores exigem enquadramento mais preciso.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Performance */}
          <Card className="shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Zap className="w-5 h-5" />Performance da Captura</CardTitle>
              <CardDescription>Otimize a velocidade de leitura e comparação biométrica</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <Label>Resolução da Captura</Label>
                    <p className="text-sm text-muted-foreground">Menor = mais rápido, maior = mais preciso</p>
                  </div>
                  <Select value={String(config.biometryCaptureResolution)} onValueChange={(v) => update('biometryCaptureResolution', Number(v))}>
                    <SelectTrigger className="w-[120px]"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="320">320p</SelectItem>
                      <SelectItem value="480">480p</SelectItem>
                      <SelectItem value="640">640p</SelectItem>
                      <SelectItem value="720">720p</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <Separator />

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <Label>Tamanho de Processamento</Label>
                    <p className="text-sm text-muted-foreground">Tamanho interno da comparação (pixels). Menor = mais rápido</p>
                  </div>
                  <Select value={String(config.biometryComparisonSize)} onValueChange={(v) => update('biometryComparisonSize', Number(v))}>
                    <SelectTrigger className="w-[120px]"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="16">16×16</SelectItem>
                      <SelectItem value="32">32×32</SelectItem>
                      <SelectItem value="64">64×64</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <Separator />

              <div className="flex items-center justify-between">
                <div>
                  <Label>Pré-carregar Fotos</Label>
                  <p className="text-sm text-muted-foreground">Carregar e processar fotos ao iniciar o quiosque</p>
                </div>
                <Switch checked={config.biometryPreloadPhotos} onCheckedChange={(v) => update('biometryPreloadPhotos', v)} />
              </div>

              <Separator />

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label>Tempo de Cache (segundos)</Label>
                  <Badge variant="outline" className="font-mono">{config.biometryCacheTTL}s</Badge>
                </div>
                <Slider
                  value={[config.biometryCacheTTL]}
                  onValueChange={(val) => update('biometryCacheTTL', val[0])}
                  min={60}
                  max={600}
                  step={30}
                />
                <p className="text-xs text-muted-foreground">
                  Quanto tempo as fotos ficam em cache no navegador antes de recarregar do servidor.
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Normalização de Fotos */}
          <Card className="shadow-sm border-primary/30">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><RefreshCw className="w-5 h-5 text-primary" />Normalização de Fotos para Biometria</CardTitle>
              <CardDescription>
                Re-aplica o corte facial (60%×70%) em todas as fotos cadastradas para garantir que o enquadramento seja compatível com as capturas do quiosque. Recomendado quando o reconhecimento retorna sempre negativo.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {normalizeProgress && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">Normalizando fotos...</span>
                    <span className="font-mono font-medium">{normalizeProgress.current}/{normalizeProgress.total}</span>
                  </div>
                  <Progress value={(normalizeProgress.current / normalizeProgress.total) * 100} className="h-2" />
                </div>
              )}
              <div className="flex items-start gap-3 p-3 rounded-lg bg-primary/5 border border-primary/20">
                <RefreshCw className="w-4 h-4 text-primary mt-0.5 shrink-0" />
                <p className="text-sm text-muted-foreground">
                  Esta operação busca todos os funcionários com biometria ativa e re-processa suas fotos aplicando o mesmo enquadramento facial usado pelo quiosque. Fotos antigas de documentos ou corpo inteiro serão recortadas focando no rosto.
                </p>
              </div>
              <Button
                onClick={handleNormalizarFotos}
                disabled={normalizing}
                variant="outline"
                className="border-primary text-primary hover:bg-primary hover:text-primary-foreground"
              >
                {normalizing
                  ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Normalizando...</>
                  : <><RefreshCw className="w-4 h-4 mr-2" />Normalizar Fotos para Biometria</>
                }
              </Button>
            </CardContent>
          </Card>

          {/* Audit */}
          <Card className="shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><ClipboardCheck className="w-5 h-5" />Auditoria</CardTitle>
              <CardDescription>Registrar scores de qualidade para rastreabilidade</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between">
                <div>
                  <Label>Salvar Scores nas Batidas</Label>
                  <p className="text-sm text-muted-foreground">Registrar variance, iluminação e enquadramento no log de cada batida</p>
                </div>
                <Switch checked={config.biometrySaveScores} onCheckedChange={(v) => update('biometrySaveScores', v)} />
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </AppLayout>
  );
}
