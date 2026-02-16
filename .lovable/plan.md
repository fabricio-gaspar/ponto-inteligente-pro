

# Escala Mensal - Filtro por Horario Mensal + Gestao por Departamento

## Resumo

Duas melhorias na pagina de Escala Mensal:

1. **Filtrar apenas funcionarios com horario MENSAL** - Somente quem tem `horario_id` vinculado a um schedule do tipo `MENSAL` aparece na grade.
2. **Criar e montar escala por departamento** - Permitir aplicar uma escala padrao a todos os funcionarios de um departamento de uma so vez.

## Mudancas Tecnicas

### 1. Filtro de funcionarios (arquivo `src/pages/movimentacoes/EscalaMensal.tsx`)

Na funcao `loadData`, na linha 134, onde atualmente temos:

```text
let filteredEmps = allEmployees.filter(e => e.ativo);
// No longer filter by MENSAL schedule - show all employees
```

Mudar para:

```text
let filteredEmps = allEmployees.filter(e => e.ativo);
// Filtrar apenas funcionarios vinculados a horarios MENSAIS
const monthlyScheduleIds = new Set(monthlySchedules.map(s => s.id));
filteredEmps = filteredEmps.filter(e => monthlyScheduleIds.has(e.horario_id));
```

Isso garante que somente funcionarios cujo `horario_id` aponta para um schedule tipo `MENSAL` aparecem.

### 2. Botao "Aplicar ao Departamento"

Adicionar um botao no header ou na sidebar que permite:
- Selecionar um departamento no dropdown ja existente
- Selecionar um tipo de dia da paleta
- Clicar "Aplicar" para preencher a escala padrao em todos os funcionarios daquele departamento

Implementacao:
- Adicionar um botao "Aplicar Escala ao Depto" ao lado do filtro de departamento
- Ao clicar, abre um dialog simples com:
  - Departamento selecionado (ja preenchido pelo filtro)
  - Dropdown para escolher a escala padrao a copiar
  - Botao confirmar que aplica `getEscalaPadrao(schedule)` a todos os funcionarios do departamento filtrado

### 3. Mensagem de estado vazio atualizada

Quando nenhum funcionario com horario mensal for encontrado, exibir mensagem orientando o usuario a vincular funcionarios a um horario do tipo Mensal no cadastro.

### Arquivos modificados:
1. `src/pages/movimentacoes/EscalaMensal.tsx` - Filtro de funcionarios + botao de aplicacao por departamento

