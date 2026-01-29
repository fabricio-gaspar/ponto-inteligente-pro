
# Plano: Melhorar a Marcação da Escala Mensal

## Problemas Identificados

Após análise do código, identifiquei os seguintes problemas:

### 1. Troca Inesperada de Cor
A função `getCellColor` (linhas 305-328) sobrescreve a cor definida pelo usuário com cores padrão baseadas em regras automáticas:

```
Se domingo -> força amarelo (#FFFF99)
Se sábado e não folga -> força amarelo (#FFFF99)
Se folga -> força rosa (#FFB6C1)
Se trabalho -> força verde (#90EE90)
```

**Resultado**: Mesmo que o usuário selecione um tipo de dia com cor específica, o sistema exibe outra cor baseada nestas regras.

### 2. Experiência do Pincel Confusa
O pincel atual funciona assim:
- Usuário clica na paleta para ativar
- Depois clica célula por célula para aplicar

**Problemas**:
- Não suporta "arrastar" para pintar múltiplas células
- Não há feedback visual claro de que o pincel está ativo na área do grid
- Precisa alternar entre paleta e grid constantemente

### 3. Falta de Seleção em Massa
O sistema não oferece formas práticas de:
- Selecionar múltiplos dias de uma vez
- Aplicar o mesmo tipo a uma semana inteira
- Preencher padrões repetitivos (ex: 6x1)

## Solução Proposta

### Novo Sistema de Interação com 3 Modos

1. **Modo Clique Individual** (padrão)
   - Clique abre popover para escolher tipo
   - Comportamento atual mantido

2. **Modo Pincel com Drag**
   - Seleciona cor na paleta
   - Arrasta pelo grid para "pintar" múltiplas células
   - Cursor muda para indicar modo ativo

3. **Modo Seleção Múltipla**
   - Shift+Click para selecionar range
   - Ctrl+Click para adicionar/remover da seleção
   - Barra de ação flutuante para aplicar tipo selecionado

### Correção das Cores

Respeitar a cor definida no tipo de dia, usando `getCellColor` apenas como fallback quando não há cor específica.

## Mudanças Técnicas

### 1. Novo Estado de Interação
Adicionar ao `EscalaMensal.tsx`:
- `selectedCells`: Map de empId -> dayIndexes[] para seleção múltipla
- `isDragging`: boolean para modo arrasto
- `dragStartCell`: { empId, dayIndex } para início do arrasto

### 2. Handlers de Mouse Melhorados
Implementar handlers para suportar drag:
- `onMouseDown`: Iniciar arrasto se pincel ativo
- `onMouseEnter`: Aplicar cor se arrastando
- `onMouseUp`: Finalizar arrasto

### 3. Correção da Função `getCellColor`
Priorizar a cor do tipo de dia sobre as regras automáticas:
```typescript
const getCellColor = (tipo: TipoDia | undefined, ...): string => {
  // Se o tipo tem cor definida, usar ela
  if (tipo && tipo.cor) {
    return tipo.cor;
  }
  // Fallback apenas para células sem tipo
  return 'transparent';
};
```

### 4. Barra de Ação Flutuante
Adicionar componente que aparece quando há células selecionadas:
- Mostra quantidade de células selecionadas
- Botões rápidos para cada tipo de dia
- Botão "Limpar Seleção"

### 5. Atalhos de Preenchimento Rápido
Na paleta, adicionar:
- "Aplicar a todos os domingos"
- "Aplicar a todos os sábados"
- "Aplicar padrão 6x1"

## Arquivos a Modificar

| Arquivo | Alteração |
|---------|-----------|
| `src/pages/movimentacoes/EscalaMensal.tsx` | Novos estados, handlers de drag, correção getCellColor |
| `src/components/horarios/PaletaPincel.tsx` | Adicionar botões de preenchimento rápido |
| `src/components/horarios/FloatingActionBar.tsx` | **CRIAR** - Barra de ações para seleção múltipla |
| `src/components/horarios/index.ts` | Exportar novo componente |

## Detalhes de Implementação

### Grid Cell com Suporte a Drag

```typescript
<td
  onMouseDown={(e) => handleCellMouseDown(emp.id, dayIndex, e)}
  onMouseEnter={() => handleCellMouseEnter(emp.id, dayIndex)}
  onMouseUp={handleCellMouseUp}
  className={cn(
    "border px-0 py-0 text-center select-none",
    isSelected && "ring-2 ring-primary ring-inset"
  )}
>
```

### Lógica de Arrasto

```typescript
const handleCellMouseDown = (empId: string, dayIndex: number, e: React.MouseEvent) => {
  if (!pincelAtivo) return;
  e.preventDefault();
  setIsDragging(true);
  setDragStartCell({ empId, dayIndex });
  // Aplicar imediatamente na célula inicial
  handleDayChange(empId, dayIndex, pincelAtivo.id);
};

const handleCellMouseEnter = (empId: string, dayIndex: number) => {
  if (!isDragging || !pincelAtivo) return;
  handleDayChange(empId, dayIndex, pincelAtivo.id);
};

const handleCellMouseUp = () => {
  setIsDragging(false);
  setDragStartCell(null);
};
```

### Feedback Visual Melhorado

Quando pincel ativo:
- Cursor muda para `crosshair` em toda a área do grid
- Células "pintadas" têm animação de ripple
- Borda do grid fica destacada com cor do pincel

### Preenchimento por Padrão

```typescript
const aplicarPadrao = (tipoId: string, diasDaSemana: number[]) => {
  // diasDaSemana: 0=dom, 1=seg, ..., 6=sab
  filteredEmployees.forEach(emp => {
    daysInGrid.forEach((day, idx) => {
      if (diasDaSemana.includes(getDay(day.date))) {
        handleDayChange(emp.id, idx, tipoId);
      }
    });
  });
};
```

## Fluxo do Usuário (Novo)

1. **Marcação Rápida com Arrasto**:
   - Clicar no tipo de dia na paleta (ativa pincel)
   - Clicar e arrastar pelas células do grid
   - Todas as células por onde passar recebem o tipo
   - Soltar o mouse finaliza

2. **Preenchimento em Massa**:
   - Com pincel ativo, clicar em "Aplicar a todos os Domingos"
   - Sistema marca automaticamente todos os domingos do mês

3. **Seleção Múltipla**:
   - Ctrl+Click em várias células
   - Barra flutuante aparece
   - Clicar no tipo desejado aplica a todas

## Benefícios

1. **Produtividade**: Marcar 31 dias leva segundos em vez de minutos
2. **Consistência**: Cores respeitam o que foi configurado
3. **Flexibilidade**: 3 modos diferentes para diferentes necessidades
4. **Feedback Visual**: Sempre claro qual modo está ativo
