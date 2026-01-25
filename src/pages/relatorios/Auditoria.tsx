import React from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Shield, Sparkles, Play } from 'lucide-react';

export default function Auditoria() {
  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Auditoria IA</h1>
            <p className="text-muted-foreground">
              Análise inteligente de inconsistências e fraudes
            </p>
          </div>
          <Button>
            <Play className="w-4 h-4 mr-2" />
            Executar Auditoria
          </Button>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-primary" />
              Auditoria Inteligente
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-center py-12 text-muted-foreground">
              <div className="text-center">
                <Shield className="w-16 h-16 mx-auto mb-4 opacity-20" />
                <p className="text-lg font-medium">Preparado para IA</p>
                <p className="text-sm max-w-md mx-auto">
                  Esta funcionalidade utilizará Lovable AI (Gemini) para identificar
                  padrões suspeitos, inconsistências e possíveis fraudes nas marcações.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
