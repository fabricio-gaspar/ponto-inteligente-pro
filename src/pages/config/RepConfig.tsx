import React, { useState, useEffect } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { MonitorSmartphone, Save, MapPin, Camera, Clock } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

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
}

const STORAGE_KEY = 'pontoweb_rep_config';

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
};

const getConfig = (): RepConfigData => {
  const data = localStorage.getItem(STORAGE_KEY);
  return data ? { ...defaultConfig, ...JSON.parse(data) } : defaultConfig;
};

const saveConfig = (config: RepConfigData): void => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
};

export default function RepConfig() {
  const [config, setConfig] = useState<RepConfigData>(defaultConfig);
  const { toast } = useToast();

  useEffect(() => {
    setConfig(getConfig());
  }, []);

  const handleSave = () => {
    saveConfig(config);
    toast({
      title: 'Configurações salvas',
      description: 'As configurações do REP-P foram salvas com sucesso.',
    });
  };

  const updateConfig = (key: keyof RepConfigData, value: boolean | number | string) => {
    setConfig(prev => ({ ...prev, [key]: value }));
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Configuração REP-P</h1>
            <p className="text-muted-foreground">
              Registrador Eletrônico de Ponto via Programa
            </p>
          </div>
          <Button onClick={handleSave}>
            <Save className="w-4 h-4 mr-2" />
            Salvar
          </Button>
        </div>

        <div className="grid gap-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MonitorSmartphone className="w-5 h-5" />
                Modo Quiosque
              </CardTitle>
              <CardDescription>
                Configurações do terminal de registro de ponto
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <Label>Modo Fullscreen Automático</Label>
                  <p className="text-sm text-muted-foreground">
                    Iniciar em tela cheia ao acessar o quiosque
                  </p>
                </div>
                <Switch
                  checked={config.fullscreenAuto}
                  onCheckedChange={(checked) => updateConfig('fullscreenAuto', checked)}
                />
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <Label>Som de Confirmação</Label>
                  <p className="text-sm text-muted-foreground">
                    Emitir beep ao registrar ponto
                  </p>
                </div>
                <Switch
                  checked={config.somConfirmacao}
                  onCheckedChange={(checked) => updateConfig('somConfirmacao', checked)}
                />
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <Label>Retorno Automático</Label>
                  <p className="text-sm text-muted-foreground">
                    Voltar à tela inicial após registro
                  </p>
                </div>
                <Switch
                  checked={config.retornoAutomatico}
                  onCheckedChange={(checked) => updateConfig('retornoAutomatico', checked)}
                />
              </div>

              <div className="space-y-2">
                <Label>Tempo de Retorno (segundos)</Label>
                <Input
                  type="number"
                  value={config.tempoRetorno}
                  onChange={(e) => updateConfig('tempoRetorno', parseInt(e.target.value) || 5)}
                  min={1}
                  max={30}
                  className="w-32"
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Camera className="w-5 h-5" />
                Biometria Facial
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <Label>Exigir Foto na Marcação</Label>
                  <p className="text-sm text-muted-foreground">
                    Capturar foto do funcionário ao registrar
                  </p>
                </div>
                <Switch
                  checked={config.exigirFoto}
                  onCheckedChange={(checked) => updateConfig('exigirFoto', checked)}
                />
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <Label>Validação Biométrica</Label>
                  <p className="text-sm text-muted-foreground">
                    Comparar com foto cadastrada (requer IA)
                  </p>
                </div>
                <Switch
                  checked={config.validacaoBiometrica}
                  onCheckedChange={(checked) => updateConfig('validacaoBiometrica', checked)}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MapPin className="w-5 h-5" />
                Geolocalização
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <Label>Exigir Localização</Label>
                  <p className="text-sm text-muted-foreground">
                    Capturar coordenadas GPS ao registrar
                  </p>
                </div>
                <Switch
                  checked={config.exigirLocalizacao}
                  onCheckedChange={(checked) => updateConfig('exigirLocalizacao', checked)}
                />
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <Label>Validar Perímetro</Label>
                  <p className="text-sm text-muted-foreground">
                    Bloquear marcações fora do raio permitido
                  </p>
                </div>
                <Switch
                  checked={config.validarPerimetro}
                  onCheckedChange={(checked) => updateConfig('validarPerimetro', checked)}
                />
              </div>

              <div className="space-y-2">
                <Label>Raio Permitido (metros)</Label>
                <Input
                  type="number"
                  value={config.raioPermitido}
                  onChange={(e) => updateConfig('raioPermitido', parseInt(e.target.value) || 100)}
                  min={10}
                  max={5000}
                  className="w-32"
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Clock className="w-5 h-5" />
                Horários
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Início do Funcionamento</Label>
                  <Input
                    type="time"
                    value={config.horarioInicio}
                    onChange={(e) => updateConfig('horarioInicio', e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Fim do Funcionamento</Label>
                  <Input
                    type="time"
                    value={config.horarioFim}
                    onChange={(e) => updateConfig('horarioFim', e.target.value)}
                  />
                </div>
              </div>
              <p className="text-sm text-muted-foreground">
                O quiosque só aceitará marcações dentro deste horário.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </AppLayout>
  );
}
