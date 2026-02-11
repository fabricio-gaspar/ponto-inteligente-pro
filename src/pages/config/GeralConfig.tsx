import React, { useState, useEffect, useRef } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Settings, Save, Globe, Clock, ImagePlus, Trash2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useSystemConfig } from '@/hooks/useSystemConfig';

export default function GeralConfig() {
  const { config, updateConfig } = useSystemConfig();
  const [localConfig, setLocalConfig] = useState(config);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  useEffect(() => { setLocalConfig(config); }, [config]);

  const handleSave = () => {
    updateConfig(localConfig);
    document.title = localConfig.systemTitle;
    toast({ title: 'Configurações salvas', description: 'As configurações gerais foram atualizadas.' });
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 500 * 1024) {
      toast({ title: 'Arquivo muito grande', description: 'A logo deve ter no máximo 500KB.', variant: 'destructive' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setLocalConfig(p => ({ ...p, logo: reader.result as string }));
    };
    reader.readAsDataURL(file);
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground flex items-center gap-2"><Settings className="w-6 h-6" />Configurações Gerais</h1>
            <p className="text-muted-foreground">Personalize o sistema para sua empresa</p>
          </div>
          <Button onClick={handleSave}><Save className="w-4 h-4 mr-2" />Salvar</Button>
        </div>

        <Separator />

        <div className="grid gap-6">
          <Card className="shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><ImagePlus className="w-5 h-5" />Logo da Empresa</CardTitle>
              <CardDescription>Aparece no sidebar, header e relatórios</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex items-center gap-6">
                <div className="w-24 h-24 rounded-xl border-2 border-dashed border-border flex items-center justify-center bg-muted/30 overflow-hidden">
                  {localConfig.logo ? (
                    <img src={localConfig.logo} alt="Logo" className="w-full h-full object-contain p-1" />
                  ) : (
                    <ImagePlus className="w-8 h-8 text-muted-foreground/40" />
                  )}
                </div>
                <div className="space-y-2">
                  <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
                  <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()}>
                    <ImagePlus className="w-4 h-4 mr-2" />Enviar Logo
                  </Button>
                  {localConfig.logo && (
                    <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setLocalConfig(p => ({ ...p, logo: null }))}>
                      <Trash2 className="w-4 h-4 mr-2" />Remover
                    </Button>
                  )}
                  <p className="text-xs text-muted-foreground">PNG, JPG ou SVG. Máx 500KB.</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Settings className="w-5 h-5" />Identificação</CardTitle>
              <CardDescription>Nome e identidade visual do sistema</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label>Nome do Sistema</Label>
                <Input value={localConfig.systemTitle} onChange={e => setLocalConfig(p => ({ ...p, systemTitle: e.target.value }))} placeholder="PontoWeb Pro" />
                <p className="text-xs text-muted-foreground">Exibido no cabeçalho e na barra de título</p>
              </div>
            </CardContent>
          </Card>

          <Card className="shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Globe className="w-5 h-5" />Localização</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label>Fuso Horário</Label>
                <Select value={localConfig.timezone} onValueChange={v => setLocalConfig(p => ({ ...p, timezone: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="America/Sao_Paulo">Brasília (GMT-3)</SelectItem>
                    <SelectItem value="America/Manaus">Manaus (GMT-4)</SelectItem>
                    <SelectItem value="America/Belem">Belém (GMT-3)</SelectItem>
                    <SelectItem value="America/Cuiaba">Cuiabá (GMT-4)</SelectItem>
                    <SelectItem value="America/Rio_Branco">Rio Branco (GMT-5)</SelectItem>
                    <SelectItem value="America/Noronha">Fernando de Noronha (GMT-2)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Formato de Hora</Label>
                <Select value={localConfig.timeFormat} onValueChange={v => setLocalConfig(p => ({ ...p, timeFormat: v as '24h' | '12h' }))}>
                  <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="24h">24 horas</SelectItem>
                    <SelectItem value="12h">12 horas</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Idioma</Label>
                <Select value={localConfig.language} onValueChange={v => setLocalConfig(p => ({ ...p, language: v }))}>
                  <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pt-BR">Português (Brasil)</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">Outros idiomas em breve</p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </AppLayout>
  );
}
