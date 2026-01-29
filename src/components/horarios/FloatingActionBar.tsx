import React from 'react';
import { Button } from '@/components/ui/button';
import { X, Check } from 'lucide-react';
import { TipoDia } from '@/types';
import { cn } from '@/lib/utils';

interface FloatingActionBarProps {
  selectedCount: number;
  tiposDia: TipoDia[];
  onApplyTipo: (tipoId: string) => void;
  onClear: () => void;
}

function isLightColor(hex: string): boolean {
  const c = hex.replace('#', '');
  const r = parseInt(c.substring(0, 2), 16);
  const g = parseInt(c.substring(2, 4), 16);
  const b = parseInt(c.substring(4, 6), 16);
  const brightness = (r * 299 + g * 587 + b * 114) / 1000;
  return brightness > 128;
}

export default function FloatingActionBar({
  selectedCount,
  tiposDia,
  onApplyTipo,
  onClear,
}: FloatingActionBarProps) {
  if (selectedCount === 0) return null;

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 bg-card border-2 border-primary shadow-2xl rounded-lg px-4 py-3 flex items-center gap-4 animate-in slide-in-from-bottom-4">
      <div className="flex items-center gap-2">
        <div className="bg-primary text-primary-foreground rounded-full w-8 h-8 flex items-center justify-center font-bold text-sm">
          {selectedCount}
        </div>
        <span className="text-sm font-medium text-foreground">
          {selectedCount === 1 ? 'célula selecionada' : 'células selecionadas'}
        </span>
      </div>

      <div className="h-6 w-px bg-border" />

      <div className="flex items-center gap-1">
        {tiposDia.map((tipo) => (
          <button
            key={tipo.id}
            type="button"
            onClick={() => onApplyTipo(tipo.id)}
            className={cn(
              "px-3 py-1.5 rounded-md font-bold text-xs transition-all hover:scale-105 hover:ring-2 hover:ring-primary",
            )}
            style={{
              backgroundColor: tipo.cor,
              color: isLightColor(tipo.cor) ? '#000' : '#fff',
            }}
            title={`Aplicar ${tipo.nome}`}
          >
            {tipo.sigla}
          </button>
        ))}
      </div>

      <div className="h-6 w-px bg-border" />

      <Button
        variant="ghost"
        size="sm"
        className="h-8 gap-1 text-muted-foreground hover:text-foreground"
        onClick={onClear}
      >
        <X className="w-4 h-4" />
        Limpar
      </Button>
    </div>
  );
}
