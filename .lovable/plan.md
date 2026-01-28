

# Plano: Melhorar Interface da Paleta de Cores com Ferramenta Pincel

## Objetivo
Simplificar o fluxo de trabalho na Escala Mensal implementando uma ferramenta de "pincel" que permite selecionar um tipo de dia e aplicá-lo diretamente nas células do calendário com apenas um clique.

---

## Seção 1: Problemas Atuais Identificados

### 1.1 Dependência de Horário Mensal
O sistema só salva tipos de dia se existir um horário do tipo "MENSAL" cadastrado em **Cadastros > Horários**. Se não existir, aparece erro.

### 1.2 Fluxo Complexo para Pintar
O fluxo atual exige:
- Clicar na célula do calendário
- Esperar abrir o popover
- Clicar no tipo desejado

Com 31 dias × vários funcionários, isso é muito trabalhoso.

---

## Seção 2: Solução - Ferramenta Pincel

### 2.1 Novo Conceito de Interação

| Estado | Comportamento |
|--------|--------------|
| Nenhum tipo selecionado | Clique na célula abre popover (atual) |
| Tipo selecionado (pincel ativo) | Clique na célula aplica o tipo diretamente |

### 2.2 Indicador Visual do Pincel

A paleta de cores terá:
- Borda destacada no tipo selecionado como "pincel ativo"
- Cursor muda para um ícone de pincel quando sobre o calendário
- Botão para desativar o pincel e voltar ao modo normal

### 2.3 Atalhos de Produtividade

| Ação | Como Fazer |
|------|-----------|
| Ativar pincel | Clique simples no tipo na paleta |
| Pintar célula | Clique na célula do calendário |
| Pintar múltiplas | Arrastar (click + drag) sobre células |
| Desativar pincel | Clique no tipo ativo ou botão "Limpar seleção" |
| Pintar linha inteira | Duplo clique no nome do funcionário |

---

## Seção 3: Criar Horário Mensal Automático

Para resolver o problema de dependência, o sistema criará automaticamente um horário mensal se não existir nenhum.

### 3.1 Lógica de Auto-Criação

Quando o usuário clicar em `[+]` para criar um tipo de dia:
1. Verificar se existe algum horário MENSAL
2. Se não existir, criar um automaticamente com configuração padrão
3. Usar esse horário para salvar os tipos de dia

---

## Seção 4: Nova Interface da Paleta

```text
+----------------------------------------------------------+
| PALETA DE CORES                        [+] [✏️] [-]      |
+----------------------------------------------------------+
| 🖌️ Pincel Ativo: [DIA - Dia de Trabalho]   [Desativar]   |
+----------------------------------------------------------+
| ┌────┐  ┌────┐  ┌────┐  ┌────┐                           |
| │DIA │  │FGO │  │FER │  │ATE │                           |
| │ 🟢 │  │ 🔴 │  │ 🟡 │  │ 🔵 │                           |
| └────┘  └────┘  └────┘  └────┘                           |
|  ✓ Ativo                                                  |
+----------------------------------------------------------+
| Clique em um tipo acima e depois "pinte" o calendário    |
+----------------------------------------------------------+
```

---

## Seção 5: Arquivos a Modificar

| Arquivo | Alteração |
|---------|-----------|
| `src/pages/movimentacoes/EscalaMensal.tsx` | Adicionar estado de pincel ativo, modificar lógica de clique nas células, criar horário mensal automático |
| `src/components/horarios/PaletaTiposDia.tsx` | Redesenhar como paleta de seleção com indicador de pincel |
| `src/services/databaseService.ts` | Adicionar função para criar horário mensal padrão |

---

## Seção Técnica: Detalhes de Implementação

### Estado do Pincel

```typescript
const [pincelAtivo, setPincelAtivo] = useState<TipoDia | null>(null);

// Ao clicar na célula do calendário
const handleCellClick = (empId: string, dayIndex: number) => {
  if (pincelAtivo) {
    // Modo pincel: aplica diretamente
    handleDayChange(empId, dayIndex, pincelAtivo.id);
  } else {
    // Modo normal: abre popover
    // (comportamento atual)
  }
};

// Ao clicar no tipo na paleta
const handlePaletaClick = (tipo: TipoDia) => {
  if (pincelAtivo?.id === tipo.id) {
    // Desativar se clicar no mesmo
    setPincelAtivo(null);
  } else {
    // Ativar pincel
    setPincelAtivo(tipo);
  }
};
```

### Cursor Personalizado

```css
.calendario-cell-pincel-ativo {
  cursor: crosshair; /* ou usar URL de ícone de pincel */
}
```

### Criação Automática de Horário Mensal

```typescript
const getOrCreateMonthlySchedule = (): Schedule => {
  const schedules = getSchedules();
  const monthly = schedules.find(s => s.tipo === 'MENSAL');
  
  if (monthly) return monthly;
  
  // Criar novo horário mensal padrão
  return createSchedule({
    numero: 999,
    descricao: 'ESCALA MENSAL PADRÃO',
    tipo: 'MENSAL',
    config: {
      tipos_dia: [],
      escala_padrao: Array(31).fill(''),
    },
  });
};
```

### Nova Paleta de Cores (Card Visual)

A paleta será um grid de "cartões" clicáveis em vez de uma tabela:

```text
+-----------------------------------------------+
| 🎨 PALETA DE CORES          [+] [✏️] [-]     |
+-----------------------------------------------+
| ┌──────────┐ ┌──────────┐ ┌──────────┐       |
| │   DIA    │ │   FGO    │ │   FER    │       |
| │  🟢🟢🟢  │ │  🔴🔴🔴  │ │  🟡🟡🟡  │       |
| │Trabalho  │ │  Folga   │ │  Férias  │       |
| └──────────┘ └──────────┘ └──────────┘       |
|   ✓ ATIVO                                     |
+-----------------------------------------------+
| Dica: Clique em um tipo e depois clique nos  |
| dias do calendário para aplicar              |
+-----------------------------------------------+
```

---

## Seção 6: Fluxo de Uso Após Implementação

1. Acessar **Movimentações > Escalas Mensais**
2. Clicar em `[+]` na paleta para criar tipo "DIA" (verde)
3. Clicar em `[+]` novamente para criar tipo "FGO" (rosa)
4. Clicar no tipo "DIA" na paleta (ativa o pincel)
5. Clicar nas células onde o funcionário trabalha (aplicação instantânea)
6. Clicar no tipo "FGO" na paleta (troca o pincel)
7. Clicar nas células de folga
8. Clicar em "Salvar" para confirmar

---

## Resumo das Entregas

1. Estado de "pincel ativo" que permite aplicar tipo com um clique
2. Paleta visual em formato de cartões (em vez de tabela)
3. Indicador claro de qual tipo está selecionado
4. Criação automática de horário mensal se não existir
5. Cursor diferenciado quando pincel está ativo
6. Suporte a "arrastar para pintar" múltiplas células

