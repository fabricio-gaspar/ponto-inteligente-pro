

## Corrigir Ferramentas de Edição da Escala Mensal

### Problemas Identificados

1. **PaletaPincel (Paleta de Cores) nao esta renderizada** - O componente existe mas nao e usado na pagina. A paleta que permite criar tipos de dia e ativar o pincel nao aparece.

2. **PaletaTiposDia nao esta renderizada** - Tabela detalhada de tipos de dia tambem nao e exibida.

3. **TipoDiaEditor nunca abre para criar novos tipos** - O dialog esta condicionado a `editDialogOpen && editingTipo`, mas `editingTipo` nunca e definido (permanece null). Isso impede criar e editar tipos de dia.

4. **Celulas do grid nao mostram a sigla** - As celulas `<td>` estao vazias, sem exibir a sigla do tipo de dia atribuido.

5. **Click na celula abre dialog vazio** - Ao clicar numa celula sem pincel ativo, tenta abrir o editor mas `editingTipo` e null, entao nada acontece.

6. **Funcoes de gerenciamento de TipoDia incompletas** - Faltam handlers para adicionar, editar e deletar tipos de dia, e para persistir essas mudancas no schedule config.

### Solucao

Modificar **1 arquivo**: `src/pages/movimentacoes/EscalaMensal.tsx`

#### Mudancas:

1. **Adicionar PaletaPincel no sidebar (painel direito)** antes do GuiaEscalaMensal, com todas as props conectadas:
   - `tiposDia` = `tiposDiaGlobal`
   - `pincelAtivo` / `onPincelSelect` = estado existente
   - `onAdd` = abrir TipoDiaEditor para novo tipo
   - `onEdit` = abrir TipoDiaEditor com tipo selecionado
   - `onDelete` = remover tipo e atualizar schedule config
   - `onQuickFill` = preencher dias por dia da semana para todos funcionarios

2. **Corrigir handlers de TipoDia**:
   - `handleAddTipoDia`: abre TipoDiaEditor com `editingTipo = null`
   - `handleEditTipoDia(tipo)`: abre TipoDiaEditor com o tipo selecionado
   - `handleDeleteTipoDia(tipo)`: remove tipo do config e atualiza schedule no banco
   - `handleSaveTipoDia(tipoDia)`: salva (cria ou atualiza) tipo no schedule config via `updateSchedule`

3. **Corrigir o TipoDiaEditor** para abrir corretamente:
   - Remover a condicao `editingTipo &&` (permitir abrir com null para criar novo)
   - Conectar `onSave` para persistir no schedule config do Supabase

4. **Exibir sigla nas celulas do grid**: dentro de cada `<td>`, mostrar `tipo?.sigla` com cor de texto contrastante.

5. **Corrigir click na celula sem pincel**: ao clicar sem pincel, abrir um popover com a lista de tipos para selecao rapida (similar ao GridEscalaMensal existente).

6. **Adicionar handler de Quick Fill**: implementar `handleQuickFill(tipoId, diasSemana)` que aplica o tipo a todos os funcionarios filtrados nos dias da semana especificados.

### Secao Tecnica

- O config do schedule (JSONB) contem `tipos_dia: TipoDia[]` e `escala_padrao: string[]`
- Ao salvar tipos de dia, chamar `updateSchedule(scheduleId, { config: updatedConfig })` para persistir
- As celulas usam `Popover` do Radix para selecao inline quando nao ha pincel ativo
- O sidebar tera a ordem: PaletaPincel -> DistribuicaoHelper -> GuiaEscalaMensal

