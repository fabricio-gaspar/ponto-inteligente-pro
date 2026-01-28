
# Plano de Melhorias: Escalas Mensais

## Objetivo
Clonar fielmente a interface do Secullum Ponto Web para a página de Escalas Mensais, conforme a imagem de referência fornecida. As melhorias incluem ajustes visuais, funcionalidades de edição de tipos de dia, e adequação das cores e campos.

---

## Seção 1: Melhorias Visuais no Grid Principal

### 1.1 Cores das Células por Tipo de Dia
Ajustar a lógica de cores para seguir exatamente o padrão da imagem:

| Tipo | Cor de Fundo | Condição |
|------|-------------|----------|
| Dia Trabalhado (DIA) | Verde (#90EE90) | Sigla "DIA" ou nome contém "trabalh" |
| Manhã/Tarde (M/T) | Verde (#90EE90) | Qualquer turno de trabalho |
| Folga Domingo (FGD) | Rosa/Vermelho (#FFB6C1) | is_folga = true |
| Almoço (ALÇ) | Amarelo (#FFFF99) | Sigla "ALÇ" ou nome contém "almoço" |
| Sábados | Amarelo (#FFFF99) | Dia da semana = sáb |
| Domingos | Amarelo/Rosa (#FFFF99) | Dia da semana = dom |

### 1.2 Cabeçalho dos Dias
O cabeçalho já está correto mostrando `DD/mês` e dia da semana abreviado.

---

## Seção 2: Expansão do Tipo de Dia

### 2.1 Novos Campos no TipoDia (src/types/index.ts)
Adicionar campos que existem na imagem de referência mas faltam no sistema atual:

```text
TipoDia {
  ...campos existentes...
  + tempo_mais_menos: string       // Ex: "" ou "+00:30"
  + tolerancia_extra: number       // Ex: 5 (minutos)
  + tolerancia_falta: number       // Ex: 5 (minutos)
  + almoco_livre: boolean          // Checkbox
  + compensado: boolean            // Checkbox
  + neutro: boolean                // Checkbox
  + fechamento: string             // Ex: "0"
  + somar_t: boolean               // Checkbox
}
```

### 2.2 Atualizar TipoDiaEditor (src/components/horarios/TipoDiaEditor.tsx)
Adicionar os novos campos no formulário de edição:
- Campos numéricos para tolerâncias
- Checkboxes para flags (Almoço Livre, Compensado, Neutro, Somar T)
- Campo de texto para Tempo +/- e Fechamento

---

## Seção 3: Tabela de Tipos de Dia com Edição

### 3.1 Botões de Ação Funcionais
Os ícones Editar/Adicionar/Remover na tabela de tipos precisam ser funcionais:

- **Editar (Pencil):** Abre o TipoDiaEditor com o tipo selecionado
- **Adicionar (+):** Abre o TipoDiaEditor para novo tipo
- **Remover (-):** Remove o tipo selecionado (com confirmação)

### 3.2 Seleção de Linha
Implementar estado `selectedTipoId` para destacar visualmente qual tipo está selecionado na tabela.

### 3.3 Exibição dos Novos Campos
Atualizar as colunas da tabela para mostrar todos os campos novos:
- Tempo +/-
- Tol. de Extra
- Tol. de Falta
- Almoço Livre (checkbox)
- Compensado (checkbox)
- Neutro (checkbox)
- Fechamento
- Somar T (checkbox)
- Carga

---

## Seção 4: Persistência e Integração

### 4.1 Atualizar DatabaseService
Garantir que as alterações nos tipos de dia sejam salvas corretamente no horário mensal:
- Quando adicionar/editar/remover um tipo, atualizar o `Schedule.config.tipos_dia`
- Usar `updateSchedule` para persistir

### 4.2 Sincronização entre Horários e Escalas
Quando um tipo de dia é modificado em um horário, refletir nas escalas que o utilizam.

---

## Seção 5: Arquivos a Modificar

| Arquivo | Alteração |
|---------|-----------|
| `src/types/index.ts` | Adicionar novos campos ao TipoDia |
| `src/components/horarios/TipoDiaEditor.tsx` | Adicionar formulário para novos campos |
| `src/pages/movimentacoes/EscalaMensal.tsx` | Funcionalidade dos botões +/-/editar, seleção de linha, cores |
| `src/services/databaseService.ts` | Função para atualizar tipos de dia em horários |

---

## Seção Técnica: Detalhes de Implementação

### Interface TipoDia Atualizada
```typescript
export interface TipoDia {
  id: string;
  sigla: string;
  nome: string;
  cor: string;
  entrada1: string;
  saida1: string;
  entrada2: string;
  saida2: string;
  entrada3: string;
  saida3: string;
  carga: string;
  is_folga: boolean;
  is_extra: boolean;
  // Novos campos
  tempo_mais_menos: string;
  tolerancia_extra: number;
  tolerancia_falta: number;
  almoco_livre: boolean;
  compensado: boolean;
  neutro: boolean;
  fechamento: string;
  somar_t: boolean;
}
```

### Lógica de Cores do Grid
```typescript
const getCellColor = (tipo: TipoDia, isSaturday: boolean, isSunday: boolean) => {
  // Domingos sempre amarelo
  if (isSunday) return '#FFFF99';
  // Sábados amarelo se não for folga
  if (isSaturday && !tipo.is_folga) return '#FFFF99';
  // Folgas rosa/vermelho
  if (tipo.is_folga) return '#FFB6C1';
  // Almoço amarelo
  if (tipo.sigla === 'ALÇ' || tipo.nome.toLowerCase().includes('almoço')) {
    return '#FFFF99';
  }
  // Trabalho verde
  return '#90EE90';
};
```

### Estado de Seleção na Tabela
```typescript
const [selectedTipoId, setSelectedTipoId] = useState<string | null>(null);
const [editDialogOpen, setEditDialogOpen] = useState(false);
const [editingTipo, setEditingTipo] = useState<TipoDia | null>(null);
```

---

## Resumo das Entregas

1. Atualizar tipagem do TipoDia com campos de tolerância e flags
2. Expandir formulário TipoDiaEditor com todos os campos
3. Implementar botões funcionais de edição/adição/remoção na tabela de tipos
4. Adicionar seleção de linha visual
5. Ajustar cores do grid conforme referência
6. Persistir alterações no banco de dados
