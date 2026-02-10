

## Corrigir Escala Mensal - Exibir Funcionarios e Paleta de Cores

### Problema Principal

Nenhum funcionario aparece no grid da Escala Mensal porque **todos os funcionarios estao vinculados a horarios do tipo SEMANAL**, mas o codigo filtra apenas funcionarios vinculados a horarios MENSAL. Isso faz com que o grid fique vazio e a paleta de cores (que ja esta renderizada) pareca nao funcionar.

### Problemas Identificados

1. **Filtro excessivo de funcionarios (linha 130)**: O codigo `filteredEmps.filter(e => monthlyScheduleIds.includes(e.horario_id))` remove todos os funcionarios porque nenhum tem `horario_id` apontando para uma escala MENSAL.

2. **Dependencia de empresa selecionada**: Quando nenhuma empresa e selecionada (valor "Todas"), o `selectedScheduleId` fica null, e a paleta nao carrega os tipos de dia corretamente.

3. **Paleta renderizada mas sem contexto**: O componente PaletaPincel ja esta no sidebar, mas como nao ha funcionarios no grid e nenhuma escala MENSAL esta vinculada, parece que nada funciona.

### Solucao

Modificar **1 arquivo**: `src/pages/movimentacoes/EscalaMensal.tsx`

#### Mudancas:

1. **Remover o filtro restritivo de horario MENSAL nos funcionarios**: Exibir todos os funcionarios ativos da empresa selecionada no grid, independente do tipo de horario vinculado. A escala mensal e uma camada extra de planejamento, nao exclusiva de horarios do tipo MENSAL.

2. **Auto-selecionar empresa e escala**: Quando houver apenas uma empresa, seleciona-la automaticamente. Quando houver apenas uma escala mensal para a empresa, seleciona-la automaticamente. Isso garante que a paleta de cores carregue os tipos de dia ao abrir a pagina.

3. **Criar escala mensal automaticamente para a empresa**: Se ao selecionar uma empresa nao existir nenhuma escala MENSAL, criar uma automaticamente (ja existe logica parcial para isso).

4. **Melhorar feedback visual**: Quando nenhuma empresa estiver selecionada, mostrar uma mensagem orientando o usuario a selecionar uma empresa para comecar a configurar a escala.

### Secao Tecnica

Alteracoes no `loadData()`:
- Remover a linha `filteredEmps = filteredEmps.filter(e => monthlyScheduleIds.includes(e.horario_id))`
- Manter apenas o filtro por empresa e departamento

Alteracoes no `useEffect` de `selectedCompany`:
- Ao selecionar empresa, se nao existir escala MENSAL, criar automaticamente via `getOrCreateMonthlyScheduleForCompany`
- Definir `selectedScheduleId` automaticamente

Alteracoes no `useEffect` inicial:
- Se houver apenas 1 empresa, seleciona-la automaticamente no estado `selectedCompany`

Adicionar mensagem de orientacao no grid quando `selectedCompany === 'all'`:
- Exibir texto "Selecione uma empresa para gerenciar a escala mensal"

