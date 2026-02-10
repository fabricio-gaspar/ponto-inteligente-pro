

# Plano: Migracao Completa de localStorage para Lovable Cloud

## Resumo

O sistema inteiro ainda opera com `localStorage` como banco de dados principal atraves do `databaseService.ts`. Todas as 16 paginas que consomem esse servico precisam ser migradas. Alem disso, 4 paginas tem uso direto de `localStorage` (Departamentos, Funcoes, Justificativas, Abonos, RepConfig, ExtrasConfig).

## Inventario Completo do que Usa localStorage

### 1. Servico Central: `databaseService.ts` (1228 linhas)
Todas as funcoes CRUD de todas as entidades usam `getStorage`/`setStorage` (wrappers de `localStorage`):
- Employees, Companies, Schedules, Punches, Holidays
- ExtraConfig, Escalas Mensais, Audit Logs, Assinaturas, Timecard Edits
- Departamentos, Funcoes (chaves separadas)
- Seed functions (seedDemoData, seedFuncionariosCliente, seedPunchesForAdemir, seedEscalaMensalForAdemir)

### 2. Paginas com localStorage Direto
| Pagina | Chave localStorage |
|---|---|
| `Departamentos.tsx` | `pontoweb_departamentos` |
| `Funcoes.tsx` | `pontoweb_funcoes` |
| `Justificativas.tsx` | `pontoweb_justificativas` |
| `Abonos.tsx` | `pontoweb_abonos` |
| `RepConfig.tsx` | `pontoweb_rep_config` |
| `ExtrasConfig.tsx` | via `getExtraConfig`/`saveExtraConfig` |

### 3. Paginas que Importam de databaseService (16 paginas)
- `Empresas.tsx`, `EmpresaForm.tsx`
- `Horarios.tsx`, `HorarioForm.tsx`
- `Funcionarios.tsx`, `FuncionarioForm.tsx` (ja migradas parcialmente)
- `Feriados.tsx`
- `CartaoPonto.tsx`
- `EscalaMensal.tsx`
- `Dashboard.tsx`
- `Batidas.tsx`
- `Justificativas.tsx`, `Abonos.tsx`
- Relatorios: `Espelho.tsx`, `Resumo.tsx`, `Extras.tsx`, `Auditoria.tsx`

### 4. Servicos Dependentes
- `timecardService.ts` -- consome `databaseService` para calculos
- `main.tsx` -- chama 4 funcoes de seed no startup

### 5. Uso Legitimo de localStorage (NAO migrar)
- `offlineStorage.ts` (IndexedDB) -- cache offline do quiosque, permanece
- `supabase/client.ts` -- auth storage, gerenciado automaticamente

## Estrategia de Migracao

A abordagem sera reescrever o `databaseService.ts` para usar o Supabase como backend, mantendo a mesma interface publica (nomes de funcoes) mas tornando-as assincronas. As paginas serao atualizadas para usar `async/await` ou hooks com `useEffect`.

### Tabelas do Supabase ja existentes (mapeamento)
| Entidade | Tabela Supabase | Status |
|---|---|---|
| Companies | `companies` | Pronta |
| Departments | `departments` | Pronta |
| Funcoes | `funcoes` | Pronta |
| Schedules | `schedules` | Pronta |
| Employees | `employees` | Pronta |
| Punches | `punches` | Pronta |
| Holidays | `holidays` | Pronta |
| Escalas Mensais | `escalas_mensais` | Pronta |
| Justificativas | `justificativas` | Pronta |
| Abonos | `abonos` | Pronta |
| Timecard Edits | `timecard_edits` | Pronta |
| Assinaturas | `assinaturas` | Pronta |
| Audit Logs | `audit_logs` | Pronta |
| Extra Config | `extra_config` | Pronta |

Todas as 14 tabelas ja existem no banco. A coluna `rep_config` na tabela `companies` armazena as configs do REP-P (atualmente em `pontoweb_rep_config`).

## Fases de Implementacao

### Fase 1 -- Reescrever `databaseService.ts`
Substituir todo o localStorage por chamadas ao Supabase:
- Todas as funcoes se tornam `async` retornando `Promise`
- `getStorage`/`setStorage` removidos
- Seed functions adaptadas para verificar dados no Supabase em vez de localStorage
- Manter a mesma interface publica para minimizar impacto

### Fase 2 -- Migrar Cadastros Basicos
Atualizar paginas que usam CRUD simples:
- **Empresas.tsx + EmpresaForm.tsx**: Buscar/salvar empresas via Supabase
- **Horarios.tsx + HorarioForm.tsx**: Buscar/salvar schedules via Supabase
- **Feriados.tsx**: Buscar/salvar holidays via Supabase
- **Departamentos.tsx**: Migrar de localStorage direto para tabela `departments`
- **Funcoes.tsx**: Migrar de localStorage direto para tabela `funcoes`

### Fase 3 -- Migrar Movimentacoes
- **Justificativas.tsx**: Migrar de localStorage para tabela `justificativas`
- **Abonos.tsx**: Migrar de localStorage para tabela `abonos`
- **Batidas.tsx**: Migrar `getPunches` para Supabase
- **EscalaMensal.tsx**: Migrar escalas para Supabase

### Fase 4 -- Migrar Cartao Ponto e Relatorios
- **CartaoPonto.tsx**: Migrar busca de employees, punches, holidays, schedules, timecard edits, assinaturas
- **timecardService.ts**: Tornar assincrono, todas as funcoes `async`
- **Espelho.tsx, Resumo.tsx, Extras.tsx, Auditoria.tsx**: Adaptar para consumir dados assincronos

### Fase 5 -- Migrar Configuracoes e Dashboard
- **RepConfig.tsx**: Migrar config para coluna `rep_config` da tabela `companies`
- **ExtrasConfig.tsx**: Migrar para tabela `extra_config`
- **Dashboard.tsx**: Migrar contadores e dados para Supabase

### Fase 6 -- Limpar Seeds e Startup
- Remover `seedDemoData`, `seedFuncionariosCliente`, `seedPunchesForAdemir`, `seedEscalaMensalForAdemir` do `main.tsx`
- Remover ou mover seeds para scripts separados de uso pontual
- Eliminar todas as referencias a `localStorage` (exceto offlineStorage e supabase auth)

## Detalhamento Tecnico

### Padrao de Migracao por Pagina

Cada pagina seguira este padrao:

```text
ANTES (sincrono):
  const data = getEmployees();    // localStorage

DEPOIS (assincrono):
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    supabase.from('employees').select('*')
      .then(({ data }) => { setData(data); setLoading(false); });
  }, []);
```

### Campos com Nomes Diferentes (Mapeamento)

Alguns campos no localStorage usam nomes diferentes das colunas no Supabase:

| localStorage | Supabase | Observacao |
|---|---|---|
| `Departamentos[].nFolha` | `departments.n_folha` | snake_case |
| `Justificativas[].dataInicio` | `justificativas.data_inicio` | snake_case |
| `Justificativas[].dataFim` | `justificativas.data_fim` | snake_case |
| `TimecardEdits.manualEdits` | `timecard_edits.manual_edits` | JSONB |
| `TimecardEdits.flagOverrides` | `timecard_edits.flag_overrides` | JSONB |

### Arquivos Alterados

| Arquivo | Tipo de Alteracao |
|---|---|
| `src/services/databaseService.ts` | Reescrita completa (Supabase) |
| `src/services/timecardService.ts` | Tornar assincrono |
| `src/main.tsx` | Remover seeds |
| `src/pages/cadastros/Departamentos.tsx` | Migrar para Supabase |
| `src/pages/cadastros/Funcoes.tsx` | Migrar para Supabase |
| `src/pages/cadastros/Empresas.tsx` | Migrar para Supabase |
| `src/pages/cadastros/EmpresaForm.tsx` | Migrar para Supabase |
| `src/pages/cadastros/Horarios.tsx` | Migrar para Supabase |
| `src/pages/cadastros/HorarioForm.tsx` | Migrar para Supabase |
| `src/pages/cadastros/Feriados.tsx` | Migrar para Supabase |
| `src/pages/movimentacoes/Justificativas.tsx` | Migrar para Supabase |
| `src/pages/movimentacoes/Abonos.tsx` | Migrar para Supabase |
| `src/pages/movimentacoes/Batidas.tsx` | Migrar para Supabase |
| `src/pages/movimentacoes/EscalaMensal.tsx` | Migrar para Supabase |
| `src/pages/CartaoPonto.tsx` | Migrar para Supabase |
| `src/pages/Dashboard.tsx` | Migrar para Supabase |
| `src/pages/config/RepConfig.tsx` | Migrar para companies.rep_config |
| `src/pages/config/ExtrasConfig.tsx` | Migrar para tabela extra_config |
| `src/pages/relatorios/Espelho.tsx` | Adaptar para async |
| `src/pages/relatorios/Resumo.tsx` | Adaptar para async |
| `src/pages/relatorios/Extras.tsx` | Adaptar para async |
| `src/pages/relatorios/Auditoria.tsx` | Adaptar para async |

**Total: ~23 arquivos alterados**

### Riscos e Mitigacoes

- **Risco**: Muitas paginas dependem de chamadas sincronas. A migracao para async pode introduzir bugs.
  - **Mitigacao**: Adicionar estados de `loading` em todas as paginas e tratar erros com toast.

- **Risco**: timecardService.ts e a engine de calculos central. Tornar assincrono impacta todos os relatorios.
  - **Mitigacao**: Carregar todos os dados necessarios de uma vez e passar como parametros para as funcoes de calculo (evitando chamadas Supabase dentro dos loops de calculo).

- **Risco**: Seeds removidos podem deixar o sistema vazio para novos usuarios.
  - **Mitigacao**: Manter um botao "Importar Dados Demo" na tela de Dashboard ou criar seeds como scripts executaveis separadamente.

