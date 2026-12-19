import React, { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import {
  HorasExtrasConfig,
  TipoDiaExtrasConfig,
  FaixaExtra,
  defaultHorasExtrasConfig,
  defaultTipoDiaExtrasConfig,
} from '@/types';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { requireActiveOrganizationId } from '@/services/organizationScope';

interface HorasExtrasConfigDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  config: HorasExtrasConfig;
  onSave: (config: HorasExtrasConfig) => void;
  horariosDisponiveis?: { id: string; descricao: string }[];
}

const CATEGORIAS = [
  { id: 'gerais', label: 'Gerais' },
  { id: 'dias_uteis', label: 'Dias Úteis' },
  { id: 'sabados', label: 'Sábados' },
  { id: 'domingos', label: 'Domingos' },
  { id: 'feriados', label: 'Feriados' },
  { id: 'folgas', label: 'Folgas' },
  { id: 'dia_especial', label: 'Dia Especial' },
  { id: 'noturnas_dias_uteis', label: 'Noturnas - Dias Úteis' },
  { id: 'noturnas_sabados', label: 'Noturnas - Sábados' },
  { id: 'noturnas_domingos', label: 'Noturnas - Domingos' },
  { id: 'noturnas_feriados', label: 'Noturnas - Feriados' },
  { id: 'noturnas_folgas', label: 'Noturnas - Folgas' },
  { id: 'intervalo_dias_uteis', label: 'Intervalo - Dias Úteis' },
  { id: 'intervalo_sabados', label: 'Intervalo - Sábados' },
  { id: 'intervalo_domingos', label: 'Intervalo - Domingos' },
  { id: 'intervalo_feriados', label: 'Intervalo - Feriados' },
  { id: 'intervalo_folgas', label: 'Intervalo - Folgas' },
  { id: 'extras_autorizadas', label: 'Extras Autorizadas' },
  { id: 'divisoes_noturnas', label: 'Divisões Noturnas' },
];

export default function HorasExtrasConfigDialog({
  open,
  onOpenChange,
  config,
  onSave,
  horariosDisponiveis = [],
}: HorasExtrasConfigDialogProps) {
  const [activeTab, setActiveTab] = useState('gerais');
  const [localConfig, setLocalConfig] = useState<HorasExtrasConfig>(config);
  const { toast } = useToast();

  const handleCopyFromSchedule = async (scheduleId: string) => {
    const { data, error } = await supabase
      .from('schedules')
      .select('horas_extras_config')
      .eq('organization_id', requireActiveOrganizationId())
      .eq('id', scheduleId)
      .single();

    if (error || !data?.horas_extras_config) {
      toast({ title: 'Erro', description: 'Não foi possível carregar a configuração do horário selecionado.', variant: 'destructive' });
      return;
    }

    setLocalConfig(data.horas_extras_config as unknown as HorasExtrasConfig);
    toast({ title: 'Configuração copiada', description: 'A configuração de horas extras foi aplicada com sucesso.' });
  };

  const handleSave = () => {
    onSave(localConfig);
    onOpenChange(false);
  };

  const handleCancel = () => {
    setLocalConfig(config);
    onOpenChange(false);
  };

  const updateGerais = (field: string, value: any) => {
    setLocalConfig(prev => ({
      ...prev,
      gerais: { ...prev.gerais, [field]: value },
    }));
  };

  const updateTipoDia = (tipoId: string, updates: Partial<TipoDiaExtrasConfig>) => {
    setLocalConfig(prev => ({
      ...prev,
      tipos_dia: {
        ...prev.tipos_dia,
        [tipoId]: { ...prev.tipos_dia[tipoId as keyof typeof prev.tipos_dia], ...updates },
      },
    }));
  };

  const updateFaixa = (tipoId: string, faixaIndex: number, field: keyof FaixaExtra, value: number) => {
    const tipoDia = localConfig.tipos_dia[tipoId as keyof typeof localConfig.tipos_dia];
    const newFaixas = [...tipoDia.faixas];
    newFaixas[faixaIndex] = { ...newFaixas[faixaIndex], [field]: value };
    updateTipoDia(tipoId, { faixas: newFaixas });
  };

  const handleNumeroFaixasChange = (tipoId: string, num: number) => {
    const tipoDia = localConfig.tipos_dia[tipoId as keyof typeof localConfig.tipos_dia];
    const currentFaixas = tipoDia.faixas;
    let newFaixas: FaixaExtra[];

    if (num > currentFaixas.length) {
      newFaixas = [...currentFaixas];
      for (let i = currentFaixas.length; i < num; i++) {
        const lastFaixa = newFaixas[newFaixas.length - 1] || { acima_de: 0, coluna: 50 };
        newFaixas.push({ acima_de: lastFaixa.acima_de + 2, coluna: lastFaixa.coluna + 20 });
      }
    } else {
      newFaixas = currentFaixas.slice(0, num);
    }

    updateTipoDia(tipoId, { numero_faixas: num, faixas: newFaixas });
  };

  const renderGerais = () => (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Label className="text-xs min-w-[100px]">Acumular</Label>
        <Select
          value={localConfig.gerais.acumular}
          onValueChange={(v) => updateGerais('acumular', v)}
        >
          <SelectTrigger className="h-8 w-48 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="independentes">Independentes</SelectItem>
            <SelectItem value="diario">Diário</SelectItem>
            <SelectItem value="semanal">Semanal</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="flex items-center gap-3">
        <Checkbox
          id="descontar_faltas"
          checked={localConfig.gerais.descontar_faltas_extras}
          onCheckedChange={(v) => updateGerais('descontar_faltas_extras', v)}
        />
        <Label htmlFor="descontar_faltas" className="text-xs cursor-pointer">
          Descontar faltas das extras
        </Label>
        <Select
          value={localConfig.gerais.tipo_desconto}
          onValueChange={(v) => updateGerais('tipo_desconto', v)}
          disabled={!localConfig.gerais.descontar_faltas_extras}
        >
          <SelectTrigger className="h-8 w-48 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="mais_significativas">Mais significativas</SelectItem>
            <SelectItem value="menos_significativas">Menos significativas</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="flex items-center gap-3">
        <Checkbox
          id="descontar_noturnas"
          checked={localConfig.gerais.descontar_extras_noturnas}
          onCheckedChange={(v) => updateGerais('descontar_extras_noturnas', v)}
        />
        <Label htmlFor="descontar_noturnas" className="text-xs cursor-pointer">
          Descontar também das extras noturnas
        </Label>
      </div>

      <div className="flex items-center gap-3">
        <Checkbox
          id="interjornada"
          checked={localConfig.gerais.interjornada_menor_que.ativo}
          onCheckedChange={(v) => updateGerais('interjornada_menor_que', { ...localConfig.gerais.interjornada_menor_que, ativo: v })}
        />
        <Label htmlFor="interjornada" className="text-xs cursor-pointer">
          Interjornada menor que
        </Label>
        <Input
          type="number"
          value={localConfig.gerais.interjornada_menor_que.horas}
          onChange={(e) => updateGerais('interjornada_menor_que', { ...localConfig.gerais.interjornada_menor_que, horas: parseInt(e.target.value) || 11 })}
          className="h-8 w-16 text-xs"
          disabled={!localConfig.gerais.interjornada_menor_que.ativo}
        />
        <span className="text-xs text-muted-foreground">horas</span>
      </div>

      <div className="flex items-center gap-3">
        <Checkbox
          id="coluna_separada"
          checked={localConfig.gerais.calcular_coluna_separada}
          onCheckedChange={(v) => updateGerais('calcular_coluna_separada', v)}
        />
        <Label htmlFor="coluna_separada" className="text-xs cursor-pointer">
          Calcular em coluna separada
        </Label>
      </div>

      <div className="flex items-center gap-3">
        <Checkbox
          id="banco_horas"
          checked={localConfig.gerais.enviar_banco_horas}
          onCheckedChange={(v) => updateGerais('enviar_banco_horas', v)}
        />
        <Label htmlFor="banco_horas" className="text-xs cursor-pointer">
          Enviar horas para o banco de horas
        </Label>
      </div>

      <div className="flex items-center gap-3">
        <Checkbox
          id="separar_noturnas"
          checked={localConfig.gerais.separar_noturnas_normais}
          onCheckedChange={(v) => updateGerais('separar_noturnas_normais', v)}
        />
        <Label htmlFor="separar_noturnas" className="text-xs cursor-pointer">
          Separar Extras Noturnas de Extras Normais
        </Label>
      </div>

      <div className="flex items-center gap-3">
        <Checkbox
          id="separar_intervalos"
          checked={localConfig.gerais.separar_intervalos}
          onCheckedChange={(v) => updateGerais('separar_intervalos', v)}
        />
        <Label htmlFor="separar_intervalos" className="text-xs cursor-pointer">
          Separar Extras Intervalos de Extras Normais
        </Label>
      </div>

      <div className="flex items-center gap-3">
        <Checkbox
          id="multiplicar_percentual"
          checked={localConfig.gerais.multiplicar_percentual}
          onCheckedChange={(v) => updateGerais('multiplicar_percentual', v)}
        />
        <Label htmlFor="multiplicar_percentual" className="text-xs cursor-pointer">
          Multiplicar extras pelo percentual
        </Label>
      </div>

      <div className="flex items-center gap-3">
        <Checkbox
          id="habilitar_multiplicador"
          checked={localConfig.gerais.habilitar_multiplicador_banco}
          onCheckedChange={(v) => updateGerais('habilitar_multiplicador_banco', v)}
        />
        <Label htmlFor="habilitar_multiplicador" className="text-xs cursor-pointer">
          Habilitar multiplicador de faixas em banco de horas
        </Label>
      </div>
      <p className="text-xs text-muted-foreground">O banco atual usa lançamentos manuais em minutos, na proporção 1:1. Estas opções ficam salvas na configuração e não geram créditos automáticos.</p>

      <div className="flex items-center gap-3">
        <Checkbox
          id="multiplicar_positivo"
          checked={localConfig.gerais.multiplicar_saldo_positivo}
          onCheckedChange={(v) => updateGerais('multiplicar_saldo_positivo', v)}
        />
        <Label htmlFor="multiplicar_positivo" className="text-xs cursor-pointer">
          Multiplicar somente se saldo for positivo
        </Label>
      </div>

      <div className="flex items-center gap-3">
        <Checkbox
          id="agrupar_mesma"
          checked={localConfig.gerais.agrupar_mesma_porcentagem}
          onCheckedChange={(v) => updateGerais('agrupar_mesma_porcentagem', v)}
        />
        <Label htmlFor="agrupar_mesma" className="text-xs cursor-pointer">
          Agrupar extras de mesma porcentagem
        </Label>
      </div>

      <div className="flex items-center gap-3">
        <Checkbox
          id="usar_grupo"
          checked={localConfig.gerais.usar_grupo_extras}
          onCheckedChange={(v) => updateGerais('usar_grupo_extras', v)}
        />
        <Label htmlFor="usar_grupo" className="text-xs cursor-pointer">
          Usar horas somente a partir do grupo de extras
        </Label>
      </div>
    </div>
  );

  const renderTipoDia = (tipoId: string) => {
    const tipoDia = localConfig.tipos_dia[tipoId as keyof typeof localConfig.tipos_dia];
    if (!tipoDia) return null;

    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <Label className="text-xs min-w-[120px]">Controle de horas</Label>
          <Select
            value={tipoDia.controle_horas}
            onValueChange={(v) => updateTipoDia(tipoId, { controle_horas: v as 'diario' | 'semanal' | 'mensal' })}
          >
            <SelectTrigger className="h-8 w-40 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="diario">Diário</SelectItem>
              <SelectItem value="semanal">Semanal</SelectItem>
              <SelectItem value="mensal">Mensal</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-3">
          <Label className="text-xs min-w-[120px]">Número de faixas</Label>
          <Input
            type="number"
            min={1}
            max={5}
            value={tipoDia.numero_faixas}
            onChange={(e) => handleNumeroFaixasChange(tipoId, parseInt(e.target.value) || 1)}
            className="h-8 w-20 text-xs"
          />
        </div>

        <div className="border rounded-md overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-muted/50">
              <tr>
                <th className="py-2 px-3 text-left font-medium"></th>
                <th className="py-2 px-3 text-center font-medium">Horas</th>
                <th className="py-2 px-3 text-center font-medium">Coluna</th>
              </tr>
            </thead>
            <tbody>
              {tipoDia.faixas.map((faixa, index) => (
                <tr key={index} className="border-t">
                  <td className="py-2 px-3 text-muted-foreground">Acima de</td>
                  <td className="py-2 px-3">
                    <Input
                      type="number"
                      min={0}
                      value={faixa.acima_de}
                      onChange={(e) => updateFaixa(tipoId, index, 'acima_de', parseInt(e.target.value) || 0)}
                      className="h-7 w-16 text-xs text-center"
                    />
                  </td>
                  <td className="py-2 px-3">
                    <Input
                      type="number"
                      min={0}
                      max={200}
                      value={faixa.coluna}
                      onChange={(e) => updateFaixa(tipoId, index, 'coluna', parseInt(e.target.value) || 50)}
                      className="h-7 w-16 text-xs text-center"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl h-[600px] flex flex-col p-0">
        <DialogHeader className="px-6 pt-6 pb-4 border-b">
          <DialogTitle className="text-base font-semibold">
            Configurações de Horas Extras
          </DialogTitle>
        </DialogHeader>

        <div className="flex flex-1 overflow-hidden">
          {/* Painel esquerdo - Navegação */}
          <div className="w-56 border-r bg-muted/20">
            <ScrollArea className="h-full">
              <div className="p-2">
                {CATEGORIAS.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveTab(cat.id)}
                    className={cn(
                      'w-full text-left px-3 py-2 text-xs rounded-md transition-colors',
                      activeTab === cat.id
                        ? 'bg-primary text-primary-foreground'
                        : 'hover:bg-muted text-foreground'
                    )}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </ScrollArea>
          </div>

          {/* Painel direito - Formulário */}
          <div className="flex-1 overflow-hidden">
            <ScrollArea className="h-full">
              <div className="p-6">
                {activeTab === 'gerais' ? renderGerais() : renderTipoDia(activeTab)}
              </div>
            </ScrollArea>
          </div>
        </div>

        <DialogFooter className="px-6 py-4 border-t flex-row justify-between">
          <div className="flex items-center gap-2">
            <Label className="text-xs">Copiar do horário:</Label>
            <Select onValueChange={handleCopyFromSchedule}>
              <SelectTrigger className="h-8 w-48 text-xs">
                <SelectValue placeholder="Selecione..." />
              </SelectTrigger>
              <SelectContent>
                {horariosDisponiveis.map((h) => (
                  <SelectItem key={h.id} value={h.id}>
                    {h.descricao}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={handleCancel} className="h-9">
              Cancelar
            </Button>
            <Button type="button" onClick={handleSave} className="h-9">
              Concluir
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
