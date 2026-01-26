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
  { cor: '#4CAF50', nome: 'Verde claro' },
  { cor: '#2E7D32', nome: 'Verde escuro' },
  { cor: '#2196F3', nome: 'Azul' },
  { cor: '#9C27B0', nome: 'Roxo' },
  { cor: '#FFEB3B', nome: 'Amarelo' },
  { cor: '#FF9800', nome: 'Laranja' },
  { cor: '#EF5350', nome: 'Vermelho claro' },
  { cor: '#F44336', nome: 'Vermelho' },
  { cor: '#9E9E9E', nome: 'Cinza' },
  { cor: '#E91E63', nome: 'Rosa' },
];

interface TipoDiaEditorProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tipoDia?: TipoDia | null;
  onSave: (tipoDia: Omit<TipoDia, 'id'> & { id?: string }) => void;
}

const generateId = () => `tipo-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

export default function TipoDiaEditor({ open, onOpenChange, tipoDia, onSave }: TipoDiaEditorProps) {
  const [formData, setFormData] = useState<Omit<TipoDia, 'id'> & { id?: string }>({
    sigla: '',
    nome: '',
    cor: '#4CAF50',
    entrada1: '',
    saida1: '',
    entrada2: '',
    saida2: '',
    entrada3: '',
    saida3: '',
    carga: '00:00',
    is_folga: false,
    is_extra: false,
  });

  useEffect(() => {
    if (tipoDia) {
      setFormData(tipoDia);
    } else {
      setFormData({
        sigla: '',
        nome: '',
        cor: '#4CAF50',
        entrada1: '',
        saida1: '',
        entrada2: '',
        saida2: '',
        entrada3: '',
        saida3: '',
        carga: '00:00',
        is_folga: false,
        is_extra: false,
      });
    }
  }, [tipoDia, open]);

  const calculateCarga = () => {
    try {
      let totalMinutos = 0;
      
      if (formData.entrada1 && formData.saida1) {
        const [h1e, m1e] = formData.entrada1.split(':').map(Number);
        const [h1s, m1s] = formData.saida1.split(':').map(Number);
        let mins1 = (h1s * 60 + m1s) - (h1e * 60 + m1e);
        if (mins1 < 0) mins1 += 24 * 60; // Turno noturno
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
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{tipoDia ? 'Editar' : 'Novo'} Tipo de Dia</DialogTitle>
        </DialogHeader>
        
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Sigla *</Label>
              <Input
                value={formData.sigla}
                onChange={(e) => updateField('sigla', e.target.value.toUpperCase().slice(0, 3))}
                placeholder="T1"
                maxLength={3}
                required
                className="h-9"
              />
            </div>
            <div className="space-y-2">
              <Label>Nome *</Label>
              <Input
                value={formData.nome}
                onChange={(e) => updateField('nome', e.target.value)}
                placeholder="Turno Manhã"
                required
                className="h-9"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Cor</Label>
            <div className="flex flex-wrap gap-2">
              {CORES_PREDEFINIDAS.map((c) => (
                <button
                  key={c.cor}
                  type="button"
                  className={`w-8 h-8 rounded-md border-2 transition-all ${
                    formData.cor === c.cor ? 'border-foreground scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c.cor }}
                  onClick={() => updateField('cor', c.cor)}
                  title={c.nome}
                />
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Label>Horários</Label>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <span className="text-xs text-muted-foreground">Entrada 1</span>
                <Input
                  type="time"
                  value={formData.entrada1}
                  onChange={(e) => updateField('entrada1', e.target.value)}
                  disabled={formData.is_folga}
                  className="h-8"
                />
              </div>
              <div>
                <span className="text-xs text-muted-foreground">Saída 1</span>
                <Input
                  type="time"
                  value={formData.saida1}
                  onChange={(e) => updateField('saida1', e.target.value)}
                  disabled={formData.is_folga}
                  className="h-8"
                />
              </div>
              <div>
                <span className="text-xs text-muted-foreground">Entrada 2</span>
                <Input
                  type="time"
                  value={formData.entrada2}
                  onChange={(e) => updateField('entrada2', e.target.value)}
                  disabled={formData.is_folga}
                  className="h-8"
                />
              </div>
              <div>
                <span className="text-xs text-muted-foreground">Saída 2</span>
                <Input
                  type="time"
                  value={formData.saida2}
                  onChange={(e) => updateField('saida2', e.target.value)}
                  disabled={formData.is_folga}
                  className="h-8"
                />
              </div>
              <div>
                <span className="text-xs text-muted-foreground">Entrada 3</span>
                <Input
                  type="time"
                  value={formData.entrada3}
                  onChange={(e) => updateField('entrada3', e.target.value)}
                  disabled={formData.is_folga}
                  className="h-8"
                />
              </div>
              <div>
                <span className="text-xs text-muted-foreground">Saída 3</span>
                <Input
                  type="time"
                  value={formData.saida3}
                  onChange={(e) => updateField('saida3', e.target.value)}
                  disabled={formData.is_folga}
                  className="h-8"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-6">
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
              <Label htmlFor="is_folga" className="cursor-pointer">É folga</Label>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="is_extra"
                checked={formData.is_extra}
                onCheckedChange={(checked) => updateField('is_extra', checked as boolean)}
              />
              <Label htmlFor="is_extra" className="cursor-pointer">É hora extra</Label>
            </div>
          </div>

          <div className="flex items-center gap-2 p-3 bg-muted rounded-md">
            <span className="text-sm font-medium">Carga Horária:</span>
            <span className="text-lg font-bold">{formData.carga}</span>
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
