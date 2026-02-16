

# Escala Mensal - Visao "Todas" e Filtro Completo

## Resumo

Ajustar a pagina de Escala Mensal para que selecionar "Todas" no filtro de empresa mostre todos os funcionarios com horario MENSAL de todas as empresas, em vez de exibir a mensagem "Selecione uma empresa". O filtro por departamento continua funcionando normalmente em ambos os cenarios.

## Mudancas

### 1. Carregar escalas de todas as empresas quando "Todas" selecionado

No `useEffect` do `loadMonthly` (linhas 92-110), quando `selectedCompany === 'all'`, carregar todos os schedules mensais de todas as empresas para popular a paleta consolidada e permitir o uso do dropdown de escalas.

### 2. Remover bloqueio visual de "Selecione uma empresa"

Na linha 444-449, remover o bloco que exibe a mensagem "Selecione uma empresa" quando `selectedCompany === 'all'`. Em vez disso, mostrar a grade normalmente com todos os funcionarios mensais.

### 3. Ocultar dropdown de Escala quando "Todas" selecionado

O dropdown de selecao de escala especifica (linhas 422-438) sera ocultado quando `selectedCompany === 'all'`, pois nao faz sentido selecionar uma escala de empresa especifica neste modo. A paleta de tipos de dia sera consolidada de todos os schedules mensais.

### 4. Ajustar o dialog "Aplicar Escala ao Depto"

O dropdown de escalas no dialog de aplicar ao departamento (linhas 634-638) usara `schedules` (todos os mensais) em vez de `monthlySchedulesForCompany` quando "Todas" estiver selecionado, para que todas as escalas estejam disponiveis.

## Detalhes Tecnicos

### Arquivo: `src/pages/movimentacoes/EscalaMensal.tsx`

**useEffect loadMonthly (linhas 92-110):**
- Bloco `else` (quando `selectedCompany === 'all'`): em vez de limpar tudo, manter `monthlySchedulesForCompany` vazio e `selectedScheduleId` nulo (a paleta ja e consolidada no `loadData`)

**Renderizacao da grade (linha 444):**
- Remover a condicional `selectedCompany === 'all'` que bloqueia a grade
- A grade aparece para todos os cenarios, caindo no check de `filteredEmployees.length === 0` caso nao haja funcionarios mensais

**Dropdown de Escala (linhas 422-438):**
- Envolver em `{selectedCompany !== 'all' && (...)}` para ocultar quando todas as empresas estiverem selecionadas

**Dialog Aplicar Depto (linhas 634-638):**
- Usar `selectedCompany === 'all' ? schedules : monthlySchedulesForCompany` para listar as escalas disponiveis

### Nenhuma migracao necessaria
Todas as informacoes ja existem no banco.

