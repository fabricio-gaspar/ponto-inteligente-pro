import React, { useState, useEffect } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Settings, Save } from 'lucide-react';
import { getExtraConfig, saveExtraConfig } from '@/services/databaseService';
import { ExtraConfig } from '@/types';
import { useToast } from '@/hooks/use-toast';

const TIPOS_DIA = [
  { key: 'UTIL', label: 'Dias Úteis', description: 'Segunda a sexta-feira' },
  { key: 'SABADO', label: 'Sábados', description: 'Sábados normais' },
  { key: 'DOMINGO', label: 'Domingos', description: 'Domingos e dias de descanso' },
  { key: 'FERIADO', label: 'Feriados', description: 'Feriados nacionais e locais' },
  { key: 'FOLGA', label: 'Folgas', description: 'Dias de folga da escala' },
];

const COLUNAS = [
  { value: 'ex50', label: 'Coluna 50%' },
  { value: 'ex70', label: 'Coluna 70%' },
  { value: 'ex100', label: 'Coluna 100%' },
];

export default function ExtrasConfig() {
  const [config, setConfig] = useState<ExtraConfig>({});
  const { toast } = useToast();

  useEffect(() => {
    setConfig(getExtraConfig());
  }, []);

  const handleColunaChange = (tipoDia: string, coluna: string) => {
    setConfig((prev) => ({
      ...prev,
      [tipoDia]: [{ coluna }],
    }));
  };

  const handleSave = () => {
    saveExtraConfig(config);
    toast({
      title: 'Configuração salva',
      description: 'As regras de cálculo de extras foram atualizadas.',
    });
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Cálculo de Extras</h1>
            <p className="text-muted-foreground">
              Configure os percentuais de horas extras por tipo de dia
            </p>
          </div>
          <Button onClick={handleSave}>
            <Save className="w-4 h-4 mr-2" />
            Salvar Configuração
          </Button>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Settings className="w-5 h-5" />
              Regras de Distribuição
            </CardTitle>
            <CardDescription>
              Defina em qual coluna (50%, 70% ou 100%) as horas extras serão lançadas
              para cada tipo de dia.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-6">
              {TIPOS_DIA.map((tipo) => (
                <div
                  key={tipo.key}
                  className="flex items-center justify-between py-4 border-b last:border-0"
                >
                  <div>
                    <p className="font-medium">{tipo.label}</p>
                    <p className="text-sm text-muted-foreground">
                      {tipo.description}
                    </p>
                  </div>
                  <Select
                    value={config[tipo.key]?.[0]?.coluna || 'ex50'}
                    onValueChange={(value) => handleColunaChange(tipo.key, value)}
                  >
                    <SelectTrigger className="w-[180px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {COLUNAS.map((col) => (
                        <SelectItem key={col.value} value={col.value}>
                          {col.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Regras Avançadas</CardTitle>
            <CardDescription>
              Configurações adicionais para cálculo de horas
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-6">
              <div className="space-y-2">
                <Label>Tolerância de Entrada (minutos)</Label>
                <Input type="number" defaultValue={10} min={0} max={30} />
                <p className="text-xs text-muted-foreground">
                  Conforme Art. 58 da CLT
                </p>
              </div>
              <div className="space-y-2">
                <Label>Tolerância de Saída (minutos)</Label>
                <Input type="number" defaultValue={10} min={0} max={30} />
              </div>
              <div className="space-y-2">
                <Label>Adicional Noturno (%)</Label>
                <Input type="number" defaultValue={20} min={0} max={100} />
                <p className="text-xs text-muted-foreground">
                  Horário: 22h às 05h
                </p>
              </div>
              <div className="space-y-2">
                <Label>Hora Noturna Reduzida</Label>
                <Select defaultValue="sim">
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sim">Sim (52min30s)</SelectItem>
                    <SelectItem value="nao">Não (60min)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
