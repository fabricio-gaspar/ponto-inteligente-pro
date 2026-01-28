import React, { useState, useEffect } from 'react';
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
import { TipoDia } from '@/types';

const CORES_PREDEFINIDAS = [
  { cor: '#90EE90', nome: 'Verde claro (Trabalho)' },
  { cor: '#4CAF50', nome: 'Verde' },
  { cor: '#2E7D32', nome: 'Verde escuro' },
  { cor: '#FFB6C1', nome: 'Rosa (Folga)' },
  { cor: '#FFFF99', nome: 'Amarelo (Almoço/Sábado)' },
  { cor: '#2196F3', nome: 'Azul' },
  { cor: '#9C27B0', nome: 'Roxo' },
  { cor: '#FF9800', nome: 'Laranja' },
  { cor: '#EF5350', nome: 'Vermelho claro' },
  { cor: '#9E9E9E', nome: 'Cinza' },
];

interface TipoDiaEditorProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tipoDia?: TipoDia | null;
  onSave: (tipoDia: Omit<TipoDia, 'id'> & { id?: string }) => void;
}

const generateId = () => `tipo-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

const DEFAULT_FORM_DATA: Omit<TipoDia, 'id'> = {
  sigla: '',
  nome: '',
  cor: '#90EE90',
  entrada1: '',
  saida1: '',
  entrada2: '',
  saida2: '',
  entrada3: '',
  saida3: '',
  carga: '00:00',
  is_folga: false,
  is_extra: false,
  tempo_mais_menos: '',
  tolerancia_extra: 5,
  tolerancia_falta: 5,
  almoco_livre: false,
  compensado: false,
  neutro: false,
  fechamento: '0',
  somar_t: false,
};

export default function TipoDiaEditor({ open, onOpenChange, tipoDia, onSave }: TipoDiaEditorProps) {
  const [formData, setFormData] = useState<Omit<TipoDia, 'id'> & { id?: string }>(DEFAULT_FORM_DATA);

  useEffect(() => {
    if (tipoDia) {
      setFormData({
        ...DEFAULT_FORM_DATA,
        ...tipoDia,
      });
    } else {
      setFormData(DEFAULT_FORM_DATA);
    }
  }, [tipoDia, open]);

  const calculateCarga = () => {
    try {
      let totalMinutos = 0;
      
      if (formData.entrada1 && formData.saida1) {
        const [h1e, m1e] = formData.entrada1.split(':').map(Number);
        const [h1s, m1s] = formData.saida1.split(':').map(Number);
        let mins1 = (h1s * 60 + m1s) - (h1e * 60 + m1e);
        if (mins1 < 0) mins1 += 24 * 60;
        totalMinutos += mins1;
      }
      
      if (formData.entrada2 && formData.saida2) {
        const [h2e, m2e] = formData.entrada2.split(':').map(Number);
        const [h2s, m2s] = formData.saida2.split(':').map(Number);
        let mins2 = (h2s * 60 + m2s) - (h2e * 60 + m2e);
        if (mins2 < 0) mins2 += 24 * 60;
        totalMinutos += mins2;
      }
      
      if (formData.entrada3 && formData.saida3) {
        const [h3e, m3e] = formData.entrada3.split(':').map(Number);
        const [h3s, m3s] = formData.saida3.split(':').map(Number);
        let mins3 = (h3s * 60 + m3s) - (h3e * 60 + m3e);
        if (mins3 < 0) mins3 += 24 * 60;
        totalMinutos += mins3;
      }
      
      const horas = Math.floor(totalMinutos / 60);
      const minutos = totalMinutos % 60;
      return `${String(horas).padStart(2, '0')}:${String(minutos).padStart(2, '0')}`;
    } catch {
      return '00:00';
    }
  };

  useEffect(() => {
    if (!formData.is_folga) {
      const carga = calculateCarga();
      if (carga !== formData.carga) {
        setFormData(prev => ({ ...prev, carga }));
      }
    }
  }, [formData.entrada1, formData.saida1, formData.entrada2, formData.saida2, formData.entrada3, formData.saida3, formData.is_folga]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      ...formData,
      id: tipoDia?.id || generateId(),
    });
    onOpenChange(false);
  };

  const updateField = <K extends keyof typeof formData>(field: K, value: typeof formData[K]) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{tipoDia ? 'Editar' : 'Novo'} Tipo de Dia</DialogTitle>
        </DialogHeader>
        
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Identificação */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <Label className="text-xs">Sigla *</Label>
              <Input
                value={formData.sigla}
                onChange={(e) => updateField('sigla', e.target.value.toUpperCase().slice(0, 3))}
                placeholder="T1"
                maxLength={3}
                required
                className="h-8"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Nome *</Label>
              <Input
                value={formData.nome}
                onChange={(e) => updateField('nome', e.target.value)}
                placeholder="Turno Manhã"
                required
                className="h-8"
              />
            </div>
          </div>

          {/* Cor */}
          <div className="space-y-1">
            <Label className="text-xs">Cor</Label>
            <div className="flex flex-wrap gap-2">
              {CORES_PREDEFINIDAS.map((c) => (
                <button
                  key={c.cor}
                  type="button"
                  className={`w-7 h-7 rounded-md border-2 transition-all ${
                    formData.cor === c.cor ? 'border-foreground scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c.cor }}
                  onClick={() => updateField('cor', c.cor)}
                  title={c.nome}
                />
              ))}
            </div>
          </div>

          {/* Horários */}
          <div className="space-y-1">
            <Label className="text-xs">Horários</Label>
            <div className="grid grid-cols-6 gap-1">
              <div>
                <span className="text-[10px] text-muted-foreground">E1</span>
                <Input
                  type="time"
                  value={formData.entrada1}
                  onChange={(e) => updateField('entrada1', e.target.value)}
                  disabled={formData.is_folga}
                  className="h-7 text-xs"
                />
              </div>
              <div>
                <span className="text-[10px] text-muted-foreground">S1</span>
                <Input
                  type="time"
                  value={formData.saida1}
                  onChange={(e) => updateField('saida1', e.target.value)}
                  disabled={formData.is_folga}
                  className="h-7 text-xs"
                />
              </div>
              <div>
                <span className="text-[10px] text-muted-foreground">E2</span>
                <Input
                  type="time"
                  value={formData.entrada2}
                  onChange={(e) => updateField('entrada2', e.target.value)}
                  disabled={formData.is_folga}
                  className="h-7 text-xs"
                />
              </div>
              <div>
                <span className="text-[10px] text-muted-foreground">S2</span>
                <Input
                  type="time"
                  value={formData.saida2}
                  onChange={(e) => updateField('saida2', e.target.value)}
                  disabled={formData.is_folga}
                  className="h-7 text-xs"
                />
              </div>
              <div>
                <span className="text-[10px] text-muted-foreground">E3</span>
                <Input
                  type="time"
                  value={formData.entrada3}
                  onChange={(e) => updateField('entrada3', e.target.value)}
                  disabled={formData.is_folga}
                  className="h-7 text-xs"
                />
              </div>
              <div>
                <span className="text-[10px] text-muted-foreground">S3</span>
                <Input
                  type="time"
                  value={formData.saida3}
                  onChange={(e) => updateField('saida3', e.target.value)}
                  disabled={formData.is_folga}
                  className="h-7 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Tolerâncias */}
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1">
              <Label className="text-xs">Tempo +/-</Label>
              <Input
                value={formData.tempo_mais_menos}
                onChange={(e) => updateField('tempo_mais_menos', e.target.value)}
                placeholder="+00:30"
                className="h-8"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Tol. Extra (min)</Label>
              <Input
                type="number"
                min={0}
                max={60}
                value={formData.tolerancia_extra}
                onChange={(e) => updateField('tolerancia_extra', parseInt(e.target.value) || 0)}
                className="h-8"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Tol. Falta (min)</Label>
              <Input
                type="number"
                min={0}
                max={60}
                value={formData.tolerancia_falta}
                onChange={(e) => updateField('tolerancia_falta', parseInt(e.target.value) || 0)}
                className="h-8"
              />
            </div>
          </div>

          {/* Fechamento */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs">Fechamento</Label>
              <Input
                value={formData.fechamento}
                onChange={(e) => updateField('fechamento', e.target.value)}
                placeholder="0"
                className="h-8"
              />
            </div>
            <div className="flex items-center gap-2 pt-5">
              <span className="text-sm font-medium">Carga:</span>
              <span className="text-lg font-bold">{formData.carga}</span>
            </div>
          </div>

          {/* Flags - Primeira linha */}
          <div className="grid grid-cols-2 gap-4 py-2 border-t border-b">
            <div className="flex items-center gap-2">
              <Checkbox
                id="is_folga"
                checked={formData.is_folga}
                onCheckedChange={(checked) => {
                  updateField('is_folga', checked as boolean);
                  if (checked) {
                    updateField('carga', '00:00');
                    updateField('entrada1', '');
                    updateField('saida1', '');
                    updateField('entrada2', '');
                    updateField('saida2', '');
                    updateField('entrada3', '');
                    updateField('saida3', '');
                  }
                }}
              />
              <Label htmlFor="is_folga" className="cursor-pointer text-sm">É Folga</Label>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="is_extra"
                checked={formData.is_extra}
                onCheckedChange={(checked) => updateField('is_extra', checked as boolean)}
              />
              <Label htmlFor="is_extra" className="cursor-pointer text-sm">É Hora Extra</Label>
            </div>
          </div>

          {/* Flags - Segunda linha */}
          <div className="grid grid-cols-2 gap-4">
            <div className="flex items-center gap-2">
              <Checkbox
                id="almoco_livre"
                checked={formData.almoco_livre}
                onCheckedChange={(checked) => updateField('almoco_livre', checked as boolean)}
              />
              <Label htmlFor="almoco_livre" className="cursor-pointer text-sm">Almoço Livre</Label>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="compensado"
                checked={formData.compensado}
                onCheckedChange={(checked) => updateField('compensado', checked as boolean)}
              />
              <Label htmlFor="compensado" className="cursor-pointer text-sm">Compensado</Label>
            </div>
          </div>

          {/* Flags - Terceira linha */}
          <div className="grid grid-cols-2 gap-4">
            <div className="flex items-center gap-2">
              <Checkbox
                id="neutro"
                checked={formData.neutro}
                onCheckedChange={(checked) => updateField('neutro', checked as boolean)}
              />
              <Label htmlFor="neutro" className="cursor-pointer text-sm">Neutro</Label>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="somar_t"
                checked={formData.somar_t}
                onCheckedChange={(checked) => updateField('somar_t', checked as boolean)}
              />
              <Label htmlFor="somar_t" className="cursor-pointer text-sm">Somar T</Label>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit">Salvar</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
