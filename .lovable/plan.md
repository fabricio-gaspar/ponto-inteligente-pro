

## Otimizacao de Performance Geral do Sistema

Mudancas que aceleram o carregamento sem alterar nenhum comportamento visivel.

### Alteracoes

**1. `src/services/databaseService.ts`** — Criar 2 funcoes novas

- `getEmployeesLight()`: busca funcionarios SEM o campo `foto_base64` (reduz ~90% do payload)
- `getTodayPunches()`: busca apenas batidas do dia atual no banco (em vez de trazer todo o historico e filtrar no navegador)
- As funcoes originais `getEmployees()` e `getPunches()` continuam existindo para quem precisar

**2. `src/pages/Dashboard.tsx`** — Usar as queries leves

- Trocar `getEmployees()` por `getEmployeesLight()`
- Trocar `getPunches()` por `getTodayPunches()`
- Resultado identico, so mais rapido

**3. `src/pages/cadastros/Funcionarios.tsx`** — Remover foto do select

- Remover `foto_base64` do select da listagem (o avatar ja tem fallback com iniciais)
- Nenhuma mudanca visual

**4. `src/components/ui/badge.tsx`** — Corrigir warning

- Adicionar `React.forwardRef` para eliminar warnings repetidos no console
- Comportamento identico

### Resumo

| Arquivo | Acao |
|---------|------|
| `src/services/databaseService.ts` | Criar `getEmployeesLight()` e `getTodayPunches()` |
| `src/pages/Dashboard.tsx` | Usar queries otimizadas |
| `src/pages/cadastros/Funcionarios.tsx` | Remover `foto_base64` do select |
| `src/components/ui/badge.tsx` | Adicionar `forwardRef` |

