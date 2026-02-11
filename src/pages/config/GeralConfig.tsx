import React, { useState, useEffect } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Settings, Save, Globe, Clock } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';

interface GeralConfigData {
  systemTitle: string;
  timezone: string;
  timeFormat: '24h' | '12h';
  language: string;
}

const defaultGeralConfig: GeralConfigData = {
  systemTitle: 'PontoWeb Pro',
  timezone: 'America/Sao_Paulo',
  timeFormat: '24h',
  language: 'pt-BR',
};

export default function GeralConfig() {
  const [config, setConfig] = useState<GeralConfigData>(defaultGeralConfig);
  const { toast } = useToast();

  useEffect(() => {
    const saved = localStorage.getItem('pontowebpro_geral_config');
    if (saved) setConfig({ ...defaultGeralConfig, ...JSON.parse(saved) });
  }, []);

  const handleSave = () => {
    localStorage.setItem('pontowebpro_geral_config', JSON.stringify(config));
    document.title = config.systemTitle;
    toast({ title: 'Configurações salvas', description: 'As configurações gerais foram atualizadas.' });
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Configurações Gerais</h1>
            <p className="text-muted-foreground">Personalize o sistema para sua empresa</p>
          </div>
          <Button onClick={handleSave}><Save className="w-4 h-4 mr-2" />Salvar</Button>
        </div>

        <div className="grid gap-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Settings className="w-5 h-5" />Identificação</CardTitle>
              <CardDescription>Nome e identidade visual do sistema</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label>Nome do Sistema</Label>
                <Input value={config.systemTitle} onChange={e => setConfig(p => ({ ...p, systemTitle: e.target.value }))} placeholder="PontoWeb Pro" />
                <p className="text-sm text-muted-foreground">Exibido no cabeçalho e na barra de título</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Globe className="w-5 h-5" />Localização</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label>Fuso Horário</Label>
                <Select value={config.timezone} onValueChange={v => setConfig(p => ({ ...p, timezone: v }))}>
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
                <Select value={config.timeFormat} onValueChange={v => setConfig(p => ({ ...p, timeFormat: v as '24h' | '12h' }))}>
                  <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="24h">24 horas</SelectItem>
                    <SelectItem value="12h">12 horas</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Idioma</Label>
                <Select value={config.language} onValueChange={v => setConfig(p => ({ ...p, language: v }))}>
                  <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pt-BR">Português (Brasil)</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-sm text-muted-foreground">Outros idiomas em breve</p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </AppLayout>
  );
}
