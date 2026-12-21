import React, { useState, useEffect } from 'react';
import { defaultAppearance, useAppearanceConfig, type AppearanceConfig } from '@/hooks/useAppearanceConfig';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Separator } from '@/components/ui/separator';
import { Palette, Save, Sun, Moon } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

const colorPresets = [
  { label: 'Grafite (Padrão)', value: defaultAppearance.primaryColor },
  { label: 'Azul', value: '217 91% 60%' },
  { label: 'Verde', value: '142 76% 36%' },
  { label: 'Roxo', value: '262 83% 58%' },
  { label: 'Vermelho', value: '0 84% 60%' },
  { label: 'Laranja', value: '25 95% 53%' },
  { label: 'Ciano', value: '190 95% 39%' },
];

export default function AparenciaConfig() {
  const { config: saved, save, hasOrganization } = useAppearanceConfig();
  const [config, setConfig] = useState<AppearanceConfig>(saved);
  const { toast } = useToast();
  useEffect(() => { setConfig(saved); }, [saved]);
  const handleSave = () => {
    try {
      save(config);
      toast({ title: 'Aparência atualizada', description: 'Preferência aplicada neste navegador para a organização selecionada.' });
    } catch (cause) {
      toast({ title: 'Não foi possível salvar', description: cause instanceof Error ? cause.message : 'Tente novamente.', variant: 'destructive' });
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Aparência</h1>
            <p className="text-muted-foreground">Personalize as cores e o tema neste navegador para a organização selecionada.</p>
          </div>
          <Button disabled={!hasOrganization} onClick={handleSave}><Save className="w-4 h-4 mr-2" />Aplicar</Button>
        </div>

        <Separator />

        <div className="grid gap-6">
          <Card className="shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Palette className="w-5 h-5" />Cor Primária</CardTitle>
              <CardDescription>Escolha a cor principal do sistema</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
                {colorPresets.map(color => (
                  <button
                    key={color.value}
                    type="button"
                    aria-pressed={config.primaryColor === color.value}
                    onClick={() => setConfig(p => ({ ...p, primaryColor: color.value }))}
                    className={`flex flex-col items-center gap-2 p-3 rounded-lg border-2 transition-colors ${
                      config.primaryColor === color.value ? 'border-primary bg-primary/10' : 'border-border hover:border-primary/50'
                    }`}
                  >
                    <div className="w-10 h-10 rounded-full" style={{ backgroundColor: `hsl(${color.value})` }} />
                    <span className="text-xs text-center">{color.label}</span>
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                {config.darkMode ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
                Tema
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <Label>Modo Escuro</Label>
                  <p className="text-sm text-muted-foreground">Ativar tema escuro para o sistema</p>
                </div>
                <Switch checked={config.darkMode} onCheckedChange={v => setConfig(p => ({ ...p, darkMode: v }))} />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Tamanho da Fonte</CardTitle>
            </CardHeader>
            <CardContent>
              <Select value={config.fontSize} onValueChange={v => setConfig(p => ({ ...p, fontSize: v as any }))}>
                <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="small">Pequeno (14px)</SelectItem>
                  <SelectItem value="medium">Médio (16px)</SelectItem>
                  <SelectItem value="large">Grande (18px)</SelectItem>
                </SelectContent>
              </Select>
            </CardContent>
          </Card>
        </div>
      </div>
    </AppLayout>
  );
}
