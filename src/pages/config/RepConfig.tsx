import React, { useState, useEffect } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Slider } from '@/components/ui/slider';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { MonitorSmartphone, Save, MapPin, Camera, Clock, Filter } from 'lucide-react';
import { Separator } from '@/components/ui/separator';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { getCommercialPlanState, getFeatureAccessMessage, isFeatureEnabled } from '@/lib/commercial';

interface DeviceFilters {
  enabled: boolean;
  filtrarDepartamento: boolean;
  departamentos: string[];
  filtrarSexo: boolean;
  sexo: string | null;
  usarHistorico: boolean;
}

interface RepConfigData {
  fullscreenAuto: boolean;
  somConfirmacao: boolean;
  retornoAutomatico: boolean;
  tempoRetorno: number;
  exigirFoto: boolean;
  validacaoBiometrica: boolean;
  exigirLocalizacao: boolean;
  validarPerimetro: boolean;
  raioPermitido: number;
  horarioInicio: string;
  horarioFim: string;
  kioskPin: string;
  biometriaAtiva: boolean;
  facialThreshold: number;
  facialMinMargin: number;
  deviceFilters: DeviceFilters;
}

const defaultDeviceFilters: DeviceFilters = {
  enabled: false,
  filtrarDepartamento: false,
  departamentos: [],
  filtrarSexo: false,
  sexo: null,
  usarHistorico: false,
};

const defaultConfig: RepConfigData = {
  fullscreenAuto: true,
  somConfirmacao: true,
  retornoAutomatico: true,
  tempoRetorno: 5,
  exigirFoto: true,
  validacaoBiometrica: false,
  exigirLocalizacao: true,
  validarPerimetro: false,
  raioPermitido: 100,
  horarioInicio: '06:00',
  horarioFim: '22:00',
  kioskPin: '1234',
  biometriaAtiva: true,
  facialThreshold: 0.68,
  facialMinMargin: 0.05,
  deviceFilters: { ...defaultDeviceFilters },
};

export default function RepConfig() {
  const [config, setConfig] = useState<RepConfigData>(defaultConfig);
  const [departments, setDepartments] = useState<{ id: string; descricao: string }[]>([]);
  const [commercialState, setCommercialState] = useState(() => getCommercialPlanState());
  const { toast } = useToast();

  useEffect(() => {
    const load = async () => {
      const [companyRes, deptRes] = await Promise.all([
        supabase.from('companies').select('rep_config').limit(1).maybeSingle(),
        supabase.from('departments').select('id, descricao').order('descricao'),
      ]);
      if (companyRes.data?.rep_config) {
        const raw = companyRes.data.rep_config as Record<string, unknown>;
        setCommercialState(getCommercialPlanState({ plan: raw?.plan as string | null, repConfig: raw }));
        setConfig({
          ...defaultConfig,
          ...raw,
          deviceFilters: { ...defaultDeviceFilters, ...((raw.deviceFilters as Partial<DeviceFilters>) || {}) },
        });
      }
      if (deptRes.data) setDepartments(deptRes.data);
    };
    load();
  }, []);

  const handleSave = async () => {
    if (!isFeatureEnabled(commercialState, 'biometria') && config.biometriaAtiva) {
      toast({ title: 'Plano não habilita biometria', description: getFeatureAccessMessage('biometria'), variant: 'destructive' });
      return;
    }

    localStorage.setItem('pontowebpro_kiosk_pin', config.kioskPin);
    const { data: company } = await supabase.from('companies').select('id').limit(1).maybeSingle();
    if (company) {
      await supabase.from('companies').update({ rep_config: config as Record<string, unknown> }).eq('id', company.id);
    }
    toast({ title: 'Configurações salvas', description: 'As configurações do REP-P foram salvas com sucesso.' });
  };

  const updateConfig = (key: keyof RepConfigData, value: boolean | number | string) => {
    setConfig(prev => ({ ...prev, [key]: value }));
  };

  const updateDeviceFilter = (key: keyof DeviceFilters, value: boolean | string | string[] | null) => {
    setConfig(prev => ({
      ...prev,
      deviceFilters: { ...prev.deviceFilters, [key]: value },
    }));
  };

  const toggleDepartment = (desc: string) => {
    setConfig(prev => {
      const current = prev.deviceFilters.departamentos;
      const next = current.includes(desc)
        ? current.filter(d => d !== desc)
        : [...current, desc];
      return { ...prev, deviceFilters: { ...prev.deviceFilters, departamentos: next } };
    });
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Configuração REP-P</h1>
            <p className="text-muted-foreground">Registrador Eletrônico de Ponto via Programa</p>
          </div>
          <div className="text-right">
            <p className="text-sm font-medium">Plano: {commercialState.plan.toUpperCase()}</p>
            <p className="text-xs text-muted-foreground">Limite: {commercialState.employeesLimit} funcionários</p>
          </div>
          <Button onClick={handleSave}><Save className="w-4 h-4 mr-2" />Salvar</Button>
        </div>

        <Separator />

        <div className="grid gap-6">
          <Card className="shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><MonitorSmartphone className="w-5 h-5" />Modo Quiosque</CardTitle>
              <CardDescription>Configurações do terminal de registro de ponto</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between"><div><Label>Modo Fullscreen Automático</Label><p className="text-sm text-muted-foreground">Iniciar em tela cheia ao acessar o quiosque</p></div><Switch checked={config.fullscreenAuto} onCheckedChange={(checked) => updateConfig('fullscreenAuto', checked)} /></div>
              <div className="flex items-center justify-between"><div><Label>Som de Confirmação</Label><p className="text-sm text-muted-foreground">Emitir beep ao registrar ponto</p></div><Switch checked={config.somConfirmacao} onCheckedChange={(checked) => updateConfig('somConfirmacao', checked)} /></div>
              <div className="flex items-center justify-between"><div><Label>Retorno Automático</Label><p className="text-sm text-muted-foreground">Voltar à tela inicial após registro</p></div><Switch checked={config.retornoAutomatico} onCheckedChange={(checked) => updateConfig('retornoAutomatico', checked)} /></div>
              <div className="space-y-2"><Label>Tempo de Retorno (segundos)</Label><Input type="number" value={config.tempoRetorno} onChange={(e) => updateConfig('tempoRetorno', parseInt(e.target.value) || 5)} min={1} max={30} className="w-32" /></div>
              <div className="space-y-2"><Label>PIN de Saída do Quiosque</Label><Input type="text" value={config.kioskPin} onChange={(e) => updateConfig('kioskPin', e.target.value)} maxLength={6} className="w-32 font-mono tracking-widest" /><p className="text-sm text-muted-foreground">PIN necessário para sair do modo quiosque no tablet</p></div>
              <Separator />
              <div className="flex items-center justify-between">
                <div>
                  <Label>Biometria Facial Ativa</Label>
                  <p className="text-sm text-muted-foreground">Quando desativada, o quiosque funciona apenas por matrícula. A foto do colaborador aparece após o registro para confirmação visual.</p>
                </div>
                <Switch checked={config.biometriaAtiva} onCheckedChange={(checked) => updateConfig('biometriaAtiva', checked)} />
              </div>
              {!config.biometriaAtiva && (
                <div className="rounded-lg bg-warning/10 border border-warning/30 p-3 text-sm text-warning">
                  ⚠️ Biometria facial desativada — o quiosque operará apenas por código de matrícula.
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><Camera className="w-5 h-5" />Biometria Facial</CardTitle></CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between"><div><Label>Exigir Foto na Marcação</Label><p className="text-sm text-muted-foreground">Capturar foto do funcionário ao registrar</p></div><Switch checked={config.exigirFoto} onCheckedChange={(checked) => updateConfig('exigirFoto', checked)} /></div>
              <div className="flex items-center justify-between"><div><Label>Validação Biométrica</Label><p className="text-sm text-muted-foreground">Comparar com foto cadastrada (requer IA)</p></div><Switch checked={config.validacaoBiometrica} onCheckedChange={(checked) => updateConfig('validacaoBiometrica', checked)} /></div>
              
              <Separator />

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label>Sensibilidade da Validação</Label>
                  <span className="text-sm font-mono font-semibold text-primary">{Math.round(config.facialThreshold * 100)}%</span>
                </div>
                <Slider
                  value={[config.facialThreshold * 100]}
                  onValueChange={(val) => updateConfig('facialThreshold', val[0] / 100)}
                  min={50}
                  max={90}
                  step={1}
                />
                <p className="text-xs text-muted-foreground">
                  {config.facialThreshold >= 0.8
                    ? '⚠️ Muito rigoroso — pode rejeitar funcionários legítimos com variação de iluminação.'
                    : config.facialThreshold >= 0.7
                    ? '🔒 Seguro — boa proteção contra fraudes, com margem razoável.'
                    : config.facialThreshold >= 0.6
                    ? '✅ Equilibrado — aceita variações normais de posição e iluminação.'
                    : '⚡ Permissivo — aceita facilmente, menor segurança.'}
                </p>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label>Margem Mínima de Diferenciação</Label>
                  <span className="text-sm font-mono font-semibold text-primary">{Math.round(config.facialMinMargin * 100)}%</span>
                </div>
                <Slider
                  value={[config.facialMinMargin * 100]}
                  onValueChange={(val) => updateConfig('facialMinMargin', val[0] / 100)}
                  min={0}
                  max={10}
                  step={0.5}
                />
                <p className="text-xs text-muted-foreground">
                  Diferença mínima entre o 1º e 2º melhor resultado. Valores maiores evitam identificações ambíguas entre funcionários parecidos.
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Filter className="w-5 h-5" />Filtros por Dispositivo</CardTitle>
              <CardDescription>Reduz o número de comparações faciais filtrando funcionários por local, departamento e sexo</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <Label>Ativar Filtros Inteligentes</Label>
                  <p className="text-sm text-muted-foreground">Filtra funcionários antes da comparação facial para acelerar a identificação</p>
                </div>
                <Switch checked={config.deviceFilters.enabled} onCheckedChange={(checked) => updateDeviceFilter('enabled', checked)} />
              </div>

              {config.deviceFilters.enabled && (
                <>
                  <Separator />

                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <Label>Filtrar por Departamento</Label>
                        <p className="text-sm text-muted-foreground">Só comparar com funcionários dos departamentos selecionados</p>
                      </div>
                      <Switch checked={config.deviceFilters.filtrarDepartamento} onCheckedChange={(checked) => updateDeviceFilter('filtrarDepartamento', checked)} />
                    </div>

                    {config.deviceFilters.filtrarDepartamento && (
                      <div className="ml-4 space-y-2 border-l-2 border-muted pl-4">
                        <Label className="text-sm">Departamentos vinculados a este dispositivo:</Label>
                        {departments.length === 0 ? (
                          <p className="text-sm text-muted-foreground italic">Nenhum departamento cadastrado</p>
                        ) : (
                          <div className="grid grid-cols-2 gap-2">
                            {departments.map(dept => (
                              <label key={dept.id} className="flex items-center gap-2 text-sm cursor-pointer">
                                <Checkbox
                                  checked={config.deviceFilters.departamentos.includes(dept.descricao)}
                                  onCheckedChange={() => toggleDepartment(dept.descricao)}
                                />
                                {dept.descricao}
                              </label>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <Label>Filtrar por Sexo</Label>
                        <p className="text-sm text-muted-foreground">Ex: vestiário masculino só compara com homens</p>
                      </div>
                      <Switch checked={config.deviceFilters.filtrarSexo} onCheckedChange={(checked) => updateDeviceFilter('filtrarSexo', checked)} />
                    </div>

                    {config.deviceFilters.filtrarSexo && (
                      <div className="ml-4 border-l-2 border-muted pl-4">
                        <Label className="text-sm mb-1 block">Sexo esperado neste terminal:</Label>
                        <Select value={config.deviceFilters.sexo || ''} onValueChange={(val) => updateDeviceFilter('sexo', val || null)}>
                          <SelectTrigger className="w-48">
                            <SelectValue placeholder="Selecione..." />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Masculino">Masculino</SelectItem>
                            <SelectItem value="Feminino">Feminino</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between">
                    <div>
                      <Label>Priorizar Histórico do Dispositivo</Label>
                      <p className="text-sm text-muted-foreground">Funcionários que já usaram este terminal são comparados primeiro</p>
                    </div>
                    <Switch checked={config.deviceFilters.usarHistorico} onCheckedChange={(checked) => updateDeviceFilter('usarHistorico', checked)} />
                  </div>

                  {(config.deviceFilters.filtrarDepartamento && config.deviceFilters.departamentos.length > 0) || config.deviceFilters.filtrarSexo ? (
                    <div className="rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">
                      <p className="font-medium text-foreground mb-1">⚡ Filtros ativos:</p>
                      {config.deviceFilters.filtrarDepartamento && config.deviceFilters.departamentos.length > 0 && (
                        <p>• Departamentos: {config.deviceFilters.departamentos.join(', ')}</p>
                      )}
                      {config.deviceFilters.filtrarSexo && config.deviceFilters.sexo && (
                        <p>• Sexo: {config.deviceFilters.sexo}</p>
                      )}
                      {config.deviceFilters.usarHistorico && <p>• Histórico do dispositivo ativo</p>}
                      <p className="mt-1 italic">Se nenhum match for encontrado com filtros, o sistema tentará novamente sem filtros (fallback seguro).</p>
                    </div>
                  ) : null}
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><MapPin className="w-5 h-5" />Geolocalização</CardTitle></CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between"><div><Label>Exigir Localização</Label><p className="text-sm text-muted-foreground">Capturar coordenadas GPS ao registrar</p></div><Switch checked={config.exigirLocalizacao} onCheckedChange={(checked) => updateConfig('exigirLocalizacao', checked)} /></div>
              <div className="flex items-center justify-between"><div><Label>Validar Perímetro</Label><p className="text-sm text-muted-foreground">Bloquear marcações fora do raio permitido</p></div><Switch checked={config.validarPerimetro} onCheckedChange={(checked) => updateConfig('validarPerimetro', checked)} /></div>
              <div className="space-y-2"><Label>Raio Permitido (metros)</Label><Input type="number" value={config.raioPermitido} onChange={(e) => updateConfig('raioPermitido', parseInt(e.target.value) || 100)} min={10} max={5000} className="w-32" /></div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2"><Clock className="w-5 h-5" />Horários</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2"><Label>Início do Funcionamento</Label><Input type="time" value={config.horarioInicio} onChange={(e) => updateConfig('horarioInicio', e.target.value)} /></div>
                <div className="space-y-2"><Label>Fim do Funcionamento</Label><Input type="time" value={config.horarioFim} onChange={(e) => updateConfig('horarioFim', e.target.value)} /></div>
              </div>
              <p className="text-sm text-muted-foreground">O quiosque só aceitará marcações dentro deste horário.</p>
            </CardContent>
          </Card>
        </div>
      </div>
    </AppLayout>
  );
}
