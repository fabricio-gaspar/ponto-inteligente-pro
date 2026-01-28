import React, { useState } from 'react';
import { ChevronDown, ChevronUp, HelpCircle, Plus, MousePointer, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';

export default function GuiaEscalaMensal() {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen}>
      <div className="bg-card border border-border rounded-sm overflow-hidden">
        <CollapsibleTrigger asChild>
          <button className="w-full flex items-center justify-between px-4 py-3 hover:bg-muted/30 transition-colors">
            <div className="flex items-center gap-2">
              <HelpCircle className="w-4 h-4 text-primary" />
              <span className="text-sm font-medium">Como Usar a Escala Mensal</span>
            </div>
            {isOpen ? (
              <ChevronUp className="w-4 h-4 text-muted-foreground" />
            ) : (
              <ChevronDown className="w-4 h-4 text-muted-foreground" />
            )}
          </button>
        </CollapsibleTrigger>
        
        <CollapsibleContent>
          <div className="px-4 pb-4 space-y-4 border-t border-border pt-4">
            {/* Step 1 */}
            <div className="flex gap-3">
              <div className="flex items-center justify-center w-8 h-8 rounded-full bg-primary/10 text-primary shrink-0">
                <Plus className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-sm font-semibold text-foreground">1. Criar Tipos de Dia</h4>
                <ul className="text-xs text-muted-foreground mt-1 space-y-0.5 list-disc list-inside">
                  <li>Clique no botão <strong>[+]</strong> na seção "Tipos de Dia"</li>
                  <li>Defina Sigla (ex: DIA, FGO), Nome e Cor</li>
                  <li>Marque "É Folga" se for dia não trabalhado</li>
                </ul>
              </div>
            </div>
            
            {/* Step 2 */}
            <div className="flex gap-3">
              <div className="flex items-center justify-center w-8 h-8 rounded-full bg-primary/10 text-primary shrink-0">
                <MousePointer className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-sm font-semibold text-foreground">2. Pintar o Calendário</h4>
                <ul className="text-xs text-muted-foreground mt-1 space-y-0.5 list-disc list-inside">
                  <li>Clique em qualquer célula do grid do funcionário</li>
                  <li>Escolha o tipo de dia no menu que aparece</li>
                  <li>Use <kbd className="px-1 py-0.5 bg-muted rounded text-[10px]">Shift+Click</kbd> para selecionar vários dias</li>
                </ul>
              </div>
            </div>
            
            {/* Step 3 */}
            <div className="flex gap-3">
              <div className="flex items-center justify-center w-8 h-8 rounded-full bg-primary/10 text-primary shrink-0">
                <Save className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-sm font-semibold text-foreground">3. Salvar</h4>
                <ul className="text-xs text-muted-foreground mt-1 space-y-0.5 list-disc list-inside">
                  <li>As alterações são salvas automaticamente em cada célula</li>
                  <li>Clique em "Salvar Tudo" para confirmar todas de uma vez</li>
                  <li>O botão fica laranja quando há alterações pendentes</li>
                </ul>
              </div>
            </div>
          </div>
        </CollapsibleContent>
      </div>
    </Collapsible>
  );
}
