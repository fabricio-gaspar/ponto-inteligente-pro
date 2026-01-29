import React from 'react';
import { Button } from '@/components/ui/button';
import { Plus, Pencil, Trash2, Paintbrush, X } from 'lucide-react';
import { TipoDia } from '@/types';
import { cn } from '@/lib/utils';

interface PaletaPincelProps {
  tiposDia: TipoDia[];
  pincelAtivo: TipoDia | null;
  onPincelSelect: (tipo: TipoDia | null) => void;
  onAdd: () => void;
  onEdit: (tipo: TipoDia) => void;
  onDelete: (tipo: TipoDia) => void;
  onQuickFill?: (tipoId: string, diasSemana: number[]) => void;
}

// Helper para determinar se a cor é clara ou escura
function isLightColor(hex: string): boolean {
  const c = hex.replace('#', '');
  const r = parseInt(c.substring(0, 2), 16);
  const g = parseInt(c.substring(2, 4), 16);
  const b = parseInt(c.substring(4, 6), 16);
  const brightness = (r * 299 + g * 587 + b * 114) / 1000;
  return brightness > 128;
}

export default function PaletaPincel({ 
  tiposDia, 
  pincelAtivo, 
  onPincelSelect, 
  onAdd,
  onEdit,
  onDelete,
  onQuickFill
}: PaletaPincelProps) {
  
  const handleCardClick = (tipo: TipoDia) => {
    if (pincelAtivo?.id === tipo.id) {
      // Desativar se clicar no mesmo
      onPincelSelect(null);
    } else {
      // Ativar pincel com este tipo
      onPincelSelect(tipo);
    }
  };

  return (
    <div className="bg-card border border-border rounded-sm overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 bg-muted/30 border-b border-border">
        <div className="flex items-center gap-2">
          <Paintbrush className="w-4 h-4 text-primary" />
          <span className="text-xs font-semibold uppercase text-muted-foreground">
            Paleta de Cores
          </span>
        </div>
        <div className="flex items-center gap-1">
          <Button 
            variant="outline" 
            size="icon" 
            className="h-7 w-7" 
            onClick={onAdd} 
            title="Adicionar novo tipo"
          >
            <Plus className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>

      {/* Indicador de Pincel Ativo */}
      {pincelAtivo && (
        <div className="flex items-center justify-between px-3 py-2 bg-primary/10 border-b border-primary/20">
          <div className="flex items-center gap-2">
            <Paintbrush className="w-4 h-4 text-primary animate-pulse" />
            <span className="text-sm font-medium text-primary">
              Pincel Ativo:
            </span>
            <span 
              className="inline-block px-2 py-0.5 rounded text-xs font-bold"
              style={{ 
                backgroundColor: pincelAtivo.cor,
                color: isLightColor(pincelAtivo.cor) ? '#000' : '#fff'
              }}
            >
              {pincelAtivo.sigla}
            </span>
            <span className="text-sm text-muted-foreground">
              {pincelAtivo.nome}
            </span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 gap-1 text-muted-foreground hover:text-foreground"
            onClick={() => onPincelSelect(null)}
          >
            <X className="w-3.5 h-3.5" />
            Desativar
          </Button>
        </div>
      )}

      {/* Grid de Cartões */}
      <div className="p-3">
        {tiposDia.length === 0 ? (
          <div className="text-center py-6 text-muted-foreground">
            <Paintbrush className="w-8 h-8 mx-auto mb-2 opacity-30" />
            <p className="text-sm">Nenhum tipo de dia cadastrado.</p>
            <p className="text-xs mt-1">
              Clique em <strong>+</strong> para criar tipos como "DIA" (trabalho) e "FGO" (folga).
            </p>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {tiposDia.map((tipo) => {
              const isActive = pincelAtivo?.id === tipo.id;
              
              return (
                <div
                  key={tipo.id}
                  className={cn(
                    "group relative flex flex-col items-center justify-center min-w-[70px] p-2 rounded-lg border-2 cursor-pointer transition-all hover:scale-105",
                    isActive 
                      ? "border-primary ring-2 ring-primary/30 shadow-lg scale-105" 
                      : "border-transparent hover:border-muted-foreground/30"
                  )}
                  style={{ backgroundColor: `${tipo.cor}20` }}
                  onClick={() => handleCardClick(tipo)}
                >
                  {/* Badge de cor com sigla */}
                  <div
                    className="w-full px-3 py-2 rounded-md text-center font-bold text-sm shadow-sm"
                    style={{
                      backgroundColor: tipo.cor,
                      color: isLightColor(tipo.cor) ? '#000' : '#fff',
                    }}
                  >
                    {tipo.sigla}
                  </div>
                  
                  {/* Nome do tipo */}
                  <span className="mt-1.5 text-[10px] text-muted-foreground text-center leading-tight max-w-[70px] truncate">
                    {tipo.nome}
                  </span>
                  
                  {/* Indicador de folga */}
                  {tipo.is_folga && (
                    <span className="mt-0.5 text-[9px] text-warning-foreground bg-warning/30 px-1.5 rounded-full">
                      Folga
                    </span>
                  )}
                  
                  {/* Indicador de ativo */}
                  {isActive && (
                    <div className="absolute -top-1 -right-1 w-4 h-4 bg-primary rounded-full flex items-center justify-center">
                      <Paintbrush className="w-2.5 h-2.5 text-primary-foreground" />
                    </div>
                  )}

                  {/* Botões de ação (aparecem no hover) */}
                  <div className="absolute -top-2 left-1/2 -translate-x-1/2 opacity-0 group-hover:opacity-100 transition-opacity flex gap-1">
                    <button
                      type="button"
                      className="w-5 h-5 bg-card border border-border rounded shadow-sm flex items-center justify-center hover:bg-muted"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEdit(tipo);
                      }}
                      title="Editar"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      className="w-5 h-5 bg-card border border-destructive/50 rounded shadow-sm flex items-center justify-center hover:bg-destructive/10 text-destructive"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDelete(tipo);
                      }}
                      title="Remover"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Dica de uso */}
      <div className="px-3 py-2 bg-muted/20 border-t border-border">
        <p className="text-[10px] text-muted-foreground text-center">
          <strong>Dica:</strong> Clique em um tipo acima para ativar o pincel, depois <strong>clique e arraste</strong> pelas células para pintar.
        </p>
      </div>

      {/* Atalhos de preenchimento rápido */}
      {pincelAtivo && onQuickFill && (
        <div className="px-3 py-2 bg-primary/5 border-t border-primary/20">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-primary">Preenchimento Rápido:</span>
            <Button
              variant="outline"
              size="sm"
              className="h-6 text-xs gap-1"
              onClick={() => onQuickFill(pincelAtivo.id, [0])}
            >
              Todos Domingos
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-6 text-xs gap-1"
              onClick={() => onQuickFill(pincelAtivo.id, [6])}
            >
              Todos Sábados
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-6 text-xs gap-1"
              onClick={() => onQuickFill(pincelAtivo.id, [1, 2, 3, 4, 5])}
            >
              Dias Úteis
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-6 text-xs gap-1"
              onClick={() => onQuickFill(pincelAtivo.id, [0, 1, 2, 3, 4, 5, 6])}
            >
              Mês Inteiro
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
