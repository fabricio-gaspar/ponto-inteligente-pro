import { Link } from 'react-router-dom';
import { ScanFace, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export default function BiometriaConfig() {
  return (
    <AppLayout>
      <div className="max-w-2xl space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Biometria Facial</h1>
          <p className="text-sm text-muted-foreground">
            Informações sobre a validação facial no quiosque.
          </p>
        </div>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <ScanFace className="h-4 w-4 text-primary" />
              Exigência de biometria
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              A exigência de biometria no quiosque é configurada por estabelecimento
              em Jornada e dispositivos.
            </p>
            <Button asChild variant="outline">
              <Link to="/config/rep">Abrir Jornada e dispositivos</Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="h-4 w-4 text-primary" />
              Validação no servidor
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              A marcação com biometria usa o UniFace no servidor para avaliar a
              vivacidade e comparar o rosto com a foto de referência do funcionário.
              A sessão de validação é conferida no registro de ponto.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <SlidersHorizontal className="h-4 w-4 text-primary" />
              Limites e fotos de referência
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-muted-foreground">
            <p>
              Os limites de verificação facial e vivacidade são definidos na
              configuração do motor UniFace e não podem ser consultados ou alterados
              nesta tela. A identificação sem matrícula usa critérios adicionais no servidor.
            </p>
            <p>
              Nesta tela, não há ação de normalização ou recorte em lote das fotos
              de referência.
            </p>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
