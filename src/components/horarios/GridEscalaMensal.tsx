import React, { useState } from 'react';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { TipoDia } from '@/types';
import { cn } from '@/lib/utils';

interface GridEscalaMensalProps {
  tiposDia: TipoDia[];
  escalaPadrao: string[]; // 31 posições com IDs de TipoDia
  onChange: (escala: string[]) => void;
}

export default function GridEscalaMensal({ tiposDia, escalaPadrao, onChange }: GridEscalaMensalProps) {
  const [selectedDays, setSelectedDays] = useState<number[]>([]);
  const [openPopover, setOpenPopover] = useState<number | null>(null);

  const getTipoDia = (id: string): TipoDia | undefined => {
    return tiposDia.find(t => t.id === id);
  };

  const handleDayClick = (dayIndex: number, e: React.MouseEvent) => {
    if (e.shiftKey && selectedDays.length > 0) {
      // Seleção múltipla com Shift
      const lastSelected = selectedDays[selectedDays.length - 1];
      const start = Math.min(lastSelected, dayIndex);
      const end = Math.max(lastSelected, dayIndex);
      const range = Array.from({ length: end - start + 1 }, (_, i) => start + i);
      setSelectedDays(range);
    } else if (e.ctrlKey || e.metaKey) {
      // Toggle seleção com Ctrl/Cmd
      setSelectedDays(prev => 
        prev.includes(dayIndex) 
          ? prev.filter(d => d !== dayIndex)
          : [...prev, dayIndex]
      );
    } else {
      setSelectedDays([dayIndex]);
      setOpenPopover(dayIndex);
    }
  };

  const handleSelectTipoDia = (tipoId: string) => {
    const newEscala = [...escalaPadrao];
    
    if (selectedDays.length > 0) {
      selectedDays.forEach(dayIndex => {
        newEscala[dayIndex] = tipoId;
      });
    } else if (openPopover !== null) {
      newEscala[openPopover] = tipoId;
    }
    
    onChange(newEscala);
    setOpenPopover(null);
    setSelectedDays([]);
  };

  const isLightColor = (hex: string): boolean => {
    const c = hex.replace('#', '');
    const r = parseInt(c.substring(0, 2), 16);
    const g = parseInt(c.substring(2, 4), 16);
    const b = parseInt(c.substring(4, 6), 16);
    const brightness = (r * 299 + g * 587 + b * 114) / 1000;
    return brightness > 128;
  };

  return (
    <div className="border rounded-lg overflow-hidden">
      <div className="p-3 bg-muted/30 border-b">
        <h3 className="font-medium text-sm">ESCALA PADRÃO MENSAL</h3>
        <p className="text-xs text-muted-foreground mt-1">
          Clique para atribuir tipo de dia. Use Shift+Click para seleção múltipla.
        </p>
      </div>
      
      {tiposDia.length === 0 ? (
        <div className="p-8 text-center text-muted-foreground">
          <p>Cadastre pelo menos um tipo de dia para configurar a escala.</p>
        </div>
      ) : (
        <div className="p-4 overflow-x-auto">
          <div className="flex gap-1 min-w-max">
            {Array.from({ length: 31 }, (_, i) => {
              const dayNumber = i + 1;
              const tipoId = escalaPadrao[i] || '';
              const tipo = getTipoDia(tipoId);
              const isSelected = selectedDays.includes(i);
              
              return (
                <Popover 
                  key={i} 
                  open={openPopover === i} 
                  onOpenChange={(open) => setOpenPopover(open ? i : null)}
                >
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      className={cn(
                        "flex flex-col items-center justify-center w-12 h-14 rounded border-2 transition-all cursor-pointer hover:scale-105",
                        isSelected && "ring-2 ring-primary ring-offset-2",
                        !tipo && "border-dashed border-muted-foreground/30 bg-muted/20"
                      )}
                      style={tipo ? {
                        backgroundColor: tipo.cor,
                        borderColor: tipo.cor,
                      } : undefined}
                      onClick={(e) => handleDayClick(i, e)}
                    >
                      <span 
                        className={cn(
                          "text-[10px] font-medium",
                          tipo ? (isLightColor(tipo.cor) ? 'text-gray-700' : 'text-white') : 'text-muted-foreground'
                        )}
                      >
                        {dayNumber}
                      </span>
                      {tipo ? (
                        <span 
                          className={cn(
                            "text-sm font-bold mt-0.5",
                            isLightColor(tipo.cor) ? 'text-gray-900' : 'text-white'
                          )}
                        >
                          {tipo.sigla}
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground mt-0.5">-</span>
                      )}
                    </button>
                  </PopoverTrigger>
                  
                  <PopoverContent className="w-auto p-2" align="center">
                    <div className="flex flex-wrap gap-1 max-w-[200px]">
                      {tiposDia.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          className="flex items-center gap-1 px-2 py-1 rounded hover:bg-muted transition-colors"
                          onClick={() => handleSelectTipoDia(t.id)}
                        >
                          <span
                            className="inline-block w-4 h-4 rounded-sm"
                            style={{ backgroundColor: t.cor }}
                          />
                          <span className="text-xs font-medium">{t.sigla}</span>
                        </button>
                      ))}
                    </div>
                  </PopoverContent>
                </Popover>
              );
            })}
          </div>
        </div>
      )}
      
      {/* Legenda */}
      {tiposDia.length > 0 && (
        <div className="p-3 border-t bg-muted/10">
          <div className="flex flex-wrap gap-3">
            {tiposDia.map((t) => (
              <div key={t.id} className="flex items-center gap-1.5">
                <span
                  className="inline-block w-4 h-4 rounded-sm"
                  style={{ backgroundColor: t.cor }}
                />
                <span className="text-xs">
                  <strong>{t.sigla}</strong> = {t.nome}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
