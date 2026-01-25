import React from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { MonitorSmartphone, Save, MapPin, Camera, Clock } from 'lucide-react';

export default function RepConfig() {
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
          <Button>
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
                <Switch defaultChecked />
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <Label>Som de Confirmação</Label>
                  <p className="text-sm text-muted-foreground">
                    Emitir beep ao registrar ponto
                  </p>
                </div>
                <Switch defaultChecked />
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <Label>Retorno Automático</Label>
                  <p className="text-sm text-muted-foreground">
                    Voltar à tela inicial após registro
                  </p>
                </div>
                <Switch defaultChecked />
              </div>

              <div className="space-y-2">
                <Label>Tempo de Retorno (segundos)</Label>
                <Input type="number" defaultValue={5} min={1} max={30} className="w-32" />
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
                <Switch defaultChecked />
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <Label>Validação Biométrica</Label>
                  <p className="text-sm text-muted-foreground">
                    Comparar com foto cadastrada (requer IA)
                  </p>
                </div>
                <Switch />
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
                <Switch defaultChecked />
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <Label>Validar Perímetro</Label>
                  <p className="text-sm text-muted-foreground">
                    Bloquear marcações fora do raio permitido
                  </p>
                </div>
                <Switch />
              </div>

              <div className="space-y-2">
                <Label>Raio Permitido (metros)</Label>
                <Input type="number" defaultValue={100} min={10} max={5000} className="w-32" />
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
                  <Input type="time" defaultValue="06:00" />
                </div>
                <div className="space-y-2">
                  <Label>Fim do Funcionamento</Label>
                  <Input type="time" defaultValue="22:00" />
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
