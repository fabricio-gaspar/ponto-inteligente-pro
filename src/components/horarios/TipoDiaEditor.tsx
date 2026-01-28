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

// Valores padrão para campos técnicos (gerenciados no menu Horários)
const DEFAULT_FORM_DATA: Omit<TipoDia, 'id'> = {
  sigla: '',
  nome: '',
  cor: '#90EE90',
  is_folga: false,
  // Campos técnicos com valores padrão (configurados no menu Horários)
  entrada1: '',
  saida1: '',
  entrada2: '',
  saida2: '',
  entrada3: '',
  saida3: '',
  carga: '00:00',
  is_extra: false,
  tempo_mais_menos: '',
  tolerancia_extra: 0,
  tolerancia_falta: 0,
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
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{tipoDia ? 'Editar' : 'Novo'} Tipo de Dia</DialogTitle>
        </DialogHeader>
        
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Identificação */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Sigla *</Label>
              <Input
                value={formData.sigla}
                onChange={(e) => updateField('sigla', e.target.value.toUpperCase().slice(0, 3))}
                placeholder="DIA"
                maxLength={3}
                required
                className="h-9"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Nome *</Label>
              <Input
                value={formData.nome}
                onChange={(e) => updateField('nome', e.target.value)}
                placeholder="Dia de Trabalho"
                required
                className="h-9"
              />
            </div>
          </div>

          {/* Cor */}
          <div className="space-y-2">
            <Label className="text-xs font-medium">Cor</Label>
            <div className="flex flex-wrap gap-2">
              {CORES_PREDEFINIDAS.map((c) => (
                <button
                  key={c.cor}
                  type="button"
                  className={`w-8 h-8 rounded-md border-2 transition-all ${
                    formData.cor === c.cor ? 'border-foreground scale-110 shadow-md' : 'border-transparent hover:scale-105'
                  }`}
                  style={{ backgroundColor: c.cor }}
                  onClick={() => updateField('cor', c.cor)}
                  title={c.nome}
                />
              ))}
            </div>
          </div>

          {/* É Folga */}
          <div className="flex items-center gap-3 py-3 px-3 bg-muted/30 rounded-md border">
            <Checkbox
              id="is_folga"
              checked={formData.is_folga}
              onCheckedChange={(checked) => updateField('is_folga', checked as boolean)}
            />
            <Label htmlFor="is_folga" className="cursor-pointer text-sm font-medium">
              É Folga
            </Label>
            <span className="text-xs text-muted-foreground ml-auto">
              Marque se este tipo representa um dia sem trabalho
            </span>
          </div>

          <DialogFooter className="gap-2 pt-2">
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
