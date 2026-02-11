import React, { useState, useEffect } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Separator } from '@/components/ui/separator';
import { Palette, Save, Sun, Moon } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

interface AparenciaConfigData {
  primaryColor: string;
  darkMode: boolean;
  fontSize: 'small' | 'medium' | 'large';
}

const colorPresets = [
  { label: 'Azul (Padrão)', value: '217 91% 60%' },
  { label: 'Verde', value: '142 76% 36%' },
  { label: 'Roxo', value: '262 83% 58%' },
  { label: 'Vermelho', value: '0 84% 60%' },
  { label: 'Laranja', value: '25 95% 53%' },
  { label: 'Ciano', value: '190 95% 39%' },
];

const defaultConfig: AparenciaConfigData = {
  primaryColor: '217 91% 60%',
  darkMode: true,
  fontSize: 'medium',
};

export default function AparenciaConfig() {
  const [config, setConfig] = useState<AparenciaConfigData>(defaultConfig);
  const { toast } = useToast();

  useEffect(() => {
    const saved = localStorage.getItem('pontowebpro_aparencia_config');
    if (saved) setConfig({ ...defaultConfig, ...JSON.parse(saved) });
  }, []);

  const handleSave = () => {
    localStorage.setItem('pontowebpro_aparencia_config', JSON.stringify(config));

    // Apply primary color
    document.documentElement.style.setProperty('--primary', config.primaryColor);

    // Apply font size
    const sizes = { small: '14px', medium: '16px', large: '18px' };
    document.documentElement.style.fontSize = sizes[config.fontSize];

    // Apply dark/light mode
    if (config.darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }

    toast({ title: 'Aparência atualizada', description: 'As alterações visuais foram aplicadas.' });
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Aparência</h1>
            <p className="text-muted-foreground">Personalize as cores e o tema do sistema</p>
          </div>
          <Button onClick={handleSave}><Save className="w-4 h-4 mr-2" />Aplicar</Button>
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
