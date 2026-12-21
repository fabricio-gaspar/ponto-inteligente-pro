import { isBrandImageFile, safeBrandImage } from '@/services/brandImage';
import React, { useState, useEffect, useRef } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Settings, Save, ImagePlus, Trash2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useSystemConfig } from '@/hooks/useSystemConfig';

export default function GeralConfig() {
  const { config, updateConfig } = useSystemConfig();
  const [localConfig, setLocalConfig] = useState(config);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  useEffect(() => { setLocalConfig(config); }, [config]);

  const handleSave = () => {
    try {
      updateConfig(localConfig);
      document.title = localConfig.systemTitle;
      toast({ title: 'Preferências salvas', description: 'As preferências foram salvas neste navegador para a organização atual.' });
    } catch {
      toast({ title: 'Não foi possível salvar', description: 'Verifique a organização ativa e o armazenamento do navegador.', variant: 'destructive' });
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!isBrandImageFile(file)) {
      toast({ title: 'Formato não permitido', description: 'Selecione uma imagem PNG, JPG ou WebP.', variant: 'destructive' });
      e.target.value = '';
      return;
    }
    if (file.size > 500 * 1024) {
      toast({ title: 'Arquivo muito grande', description: 'A logo deve ter no máximo 500KB.', variant: 'destructive' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const logo = safeBrandImage(reader.result);
      if (!logo) {
        toast({ title: 'Imagem inválida', description: 'Selecione um arquivo PNG, JPG ou WebP válido.', variant: 'destructive' });
        return;
      }
      setLocalConfig(p => ({ ...p, logo }));
    };
    reader.readAsDataURL(file);
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground flex items-center gap-2"><Settings className="w-6 h-6" />Configurações Gerais</h1>
            <p className="text-muted-foreground">Personalize a identificação neste navegador para a organização ativa</p>
          </div>
          <Button onClick={handleSave}><Save className="w-4 h-4 mr-2" />Salvar</Button>
        </div>

        <Separator />

        <div className="grid gap-6">
          <Card className="shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><ImagePlus className="w-5 h-5" />Logo da Empresa</CardTitle>
              <CardDescription>Aparece no menu e nos relatórios deste navegador</CardDescription>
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
                  <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleLogoUpload} />
                  <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()}>
                    <ImagePlus className="w-4 h-4 mr-2" />Enviar Logo
                  </Button>
                  {localConfig.logo && (
                    <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setLocalConfig(p => ({ ...p, logo: null }))}>
                      <Trash2 className="w-4 h-4 mr-2" />Remover
                    </Button>
                  )}
                  <p className="text-xs text-muted-foreground">PNG, JPG ou WebP. Máx 500KB.</p>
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
                <Label htmlFor="system-title">Nome do Sistema</Label>
                <Input id="system-title" value={localConfig.systemTitle} onChange={e => setLocalConfig(p => ({ ...p, systemTitle: e.target.value }))} placeholder="WF Ponto" />
                <p className="text-xs text-muted-foreground">Exibido no cabeçalho e na barra de título</p>
              </div>
            </CardContent>
          </Card>

          <p className="text-sm text-muted-foreground">O fuso utilizado no registro e nos cálculos pertence à configuração da organização e não é alterado nesta tela.</p>
        </div>
      </div>
    </AppLayout>
  );
}
