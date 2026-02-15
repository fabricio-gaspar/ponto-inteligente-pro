
# Revisao Tecnica Completa - PontoWeb Pro

## 1. SEGURANCA (Gravidade ALTA)

### 1.1 Politicas RLS permissivas em 10 tabelas
**Gravidade: ALTA**

As tabelas `employees`, `punches`, `companies`, `schedules`, `departments`, `funcoes`, `holidays`, `escalas_mensais`, `extra_config`, `abonos`, `justificativas`, `assinaturas`, `audit_logs`, `timecard_edits` possuem RLS com `USING (true)` e `WITH CHECK (true)`. Isso significa que qualquer usuario anonimo com a chave publica pode ler, inserir, atualizar e deletar TODOS os dados.

**Correcao:** Substituir por politicas que exijam autenticacao:

```sql
-- Exemplo para employees:
DROP POLICY "Allow all access to employees" ON employees;

CREATE POLICY "Authenticated users can read employees"
  ON employees FOR SELECT
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "Authenticated users can manage employees"
  ON employees FOR ALL
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (auth.uid() IS NOT NULL);
```

Repetir para todas as 10 tabelas afetadas. Para tabelas mais sensiveis (audit_logs, timecard_edits), restringir por role usando a funcao `has_role()` ja existente.

### 1.2 Kiosk sem autenticacao acessa dados sensiveis
**Gravidade: ALTA**

A rota `/kiosk` nao requer autenticacao (`<Kiosk />` sem `<ProtectedRoute>`). Qualquer pessoa com o link pode acessar fotos base64 dos funcionarios, CPFs, e registrar batidas falsas.

**Correcao:** Implementar autenticacao no Kiosk com um usuario de servico dedicado, ou ao menos proteger a rota. Como alternativa minima, usar JWT verify no edge function e validar no frontend.

### 1.3 Edge function facial-compare sem JWT
**Gravidade: MEDIA**

O `verify_jwt = false` no `config.toml` permite que qualquer pessoa chame a funcao de comparacao facial sem autenticacao.

**Correcao:** Ativar `verify_jwt = true` ou validar o token manualmente no codigo da funcao.

### 1.4 PIN do Kiosk armazenado em localStorage
**Gravidade: MEDIA**

O PIN de saida do quiosque (`pontowebpro_kiosk_pin`) e armazenado em texto plano no localStorage com valor padrao `1234`. Qualquer pessoa pode inspecionar o navegador e sair do modo quiosque.

**Correcao:** Armazenar o PIN como hash no banco de dados, validar via edge function.

### 1.5 Dados sensiveis expostos (CPF, fotos base64)
**Gravidade: MEDIA**

Fotos em base64 e CPFs sao retornados em queries abertas. Combinado com RLS permissivo, qualquer pessoa pode extrair essas informacoes.

**Correcao:** Criar view que exclua `foto_base64` e `cpf` para consultas publicas. Mover fotos para Supabase Storage com politicas de acesso.

---

## 2. BACKEND (Logica e Performance)

### 2.1 Busca de CPF carrega TODOS os funcionarios
**Gravidade: MEDIA**

`getEmployeeByCPF` em `databaseService.ts` (linha 54) faz `select('*')` sem filtro e depois filtra no client-side:

```typescript
const { data, error } = await supabase.from('employees').select('*');
return (data || []).find((e: any) => e.cpf.replace(/\D/g, '') === cleanCPF);
```

Com muitos funcionarios, isso e extremamente ineficiente e expoe todos os dados.

**Correcao:** Normalizar o CPF no banco (coluna sem mascara) e usar filtro direto:
```typescript
const { data } = await supabase.from('employees').select('*')
  .eq('cpf_normalizado', cleanCPF).maybeSingle();
```

### 2.2 lockPunchesForPeriod faz N queries sequenciais
**Gravidade: MEDIA**

`lockPunchesForPeriod` (linha 417-433) busca todos os punches e depois chama `lockPunch` individualmente em loop, gerando N+1 queries + N audit logs.

**Correcao:** Fazer um unico UPDATE em batch:
```typescript
await supabase.from('punches').update({ locked: true, locked_at: new Date().toISOString() })
  .eq('employee_id', employeeId).gte('timestamp', startDate).lte('timestamp', endDate).eq('locked', false);
```

### 2.3 ACJEF gera horas trabalhadas hardcoded
**Gravidade: MEDIA**

Em `exportService.ts` (linha 185), as horas trabalhadas sao sempre `'0800'` fixo, ignorando o calculo real:

```typescript
horasTrabalhadasDiurnas: '0800', // HARDCODED
```

**Correcao:** Integrar com `timecardService.generateTimecard()` para usar valores reais.

### 2.4 identifyByFace compara sequencialmente
**Gravidade: BAIXA**

A funcao `identifyByFace` compara a foto capturada com TODOS os funcionarios sequencialmente. Com 100+ funcionarios, pode levar 5+ segundos.

**Correcao:** Usar `Promise.all` para paralelizar ou implementar um indice de pre-filtragem (ex: por histograma rapido primeiro).

### 2.5 Comparacao facial local tem baixa confiabilidade
**Gravidade: MEDIA**

O `localFacialCompare.ts` usa histograma + pHash + zone map, que compara IMAGENS, nao ROSTOS. Duas pessoas com iluminacao similar podem dar match. O threshold de 0.62 e muito baixo.

**Correcao:** Usar a edge function `facial-compare` que chama IA (Gemini) para comparacao real, ou aumentar o threshold para 0.75+ e usar somente como pre-filtro.

### 2.6 AudioContext criado a cada beep
**Gravidade: BAIXA**

`BEEP_SUCCESS` e `BEEP_ERROR` criam um novo `AudioContext` a cada chamada. Em dispositivos moveis, isso pode falhar por politica de autoplay.

**Correcao:** Reutilizar um unico AudioContext global, inicializado no primeiro gesto do usuario.

---

## 3. BANCO DE DADOS

### 3.1 Falta de chaves estrangeiras
**Gravidade: ALTA**

Nenhuma tabela possui foreign keys declaradas no schema. `employees.empresa_id`, `employees.horario_id`, `punches.employee_id`, `escalas_mensais.employee_id` etc. nao tem referencia formal. Isso permite dados orfaos (ex: deletar empresa sem deletar funcionarios).

**Correcao:** Adicionar foreign keys com `ON DELETE CASCADE` ou `ON DELETE RESTRICT`:
```sql
ALTER TABLE employees ADD CONSTRAINT fk_employees_company
  FOREIGN KEY (empresa_id) REFERENCES companies(id) ON DELETE RESTRICT;

ALTER TABLE punches ADD CONSTRAINT fk_punches_employee
  FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE;
```

### 3.2 Falta de indices em colunas frequentemente filtradas
**Gravidade: MEDIA**

As queries mais frequentes filtram por `employee_id`, `timestamp`, `matricula`, `empresa_id`, mas nao ha indices explicitamente criados.

**Correcao:**
```sql
CREATE INDEX idx_punches_employee_timestamp ON punches(employee_id, timestamp);
CREATE INDEX idx_employees_matricula ON employees(matricula);
CREATE INDEX idx_employees_empresa ON employees(empresa_id);
CREATE INDEX idx_escalas_employee_period ON escalas_mensais(employee_id, ano, mes);
```

### 3.3 foto_base64 na tabela employees
**Gravidade: MEDIA**

Fotos em base64 (potencialmente 500KB+ cada) armazenadas diretamente na tabela `employees` impactam performance em toda query `SELECT *`.

**Correcao:** Migrar fotos para Supabase Storage. Armazenar apenas a URL na tabela.

### 3.4 Campo `hash` em punches sem indice unique
**Gravidade: BAIXA**

O campo `hash` e usado para deduplicacao no sync, mas nao ha constraint UNIQUE no banco.

**Correcao:**
```sql
ALTER TABLE punches ADD CONSTRAINT uniq_punch_hash UNIQUE (hash);
```

### 3.5 Tabela abonos com campo `funcionario` redundante
**Gravidade: BAIXA**

A tabela `abonos` tem tanto `funcionario_id` (UUID) quanto `funcionario` (TEXT com nome). Mesma redundancia em `justificativas`.

**Correcao:** Remover coluna `funcionario` texto e fazer JOIN com `employees` quando necessario.

---

## 4. FRONTEND

### 4.1 Dashboard usa dados mock (hardcoded)
**Gravidade: MEDIA**

O Dashboard (`Dashboard.tsx` linhas 46-71) usa alertas e tendencias mockadas, nao refletindo dados reais:

```typescript
const alertas = [
  { id: '1', tipo: 'ATRASO', funcionario: 'João Silva', ... }, // MOCK
];
const tendenciaData = Array.from({ length: 7 }, ... Math.random() ...); // RANDOM
```

**Correcao:** Calcular alertas reais a partir de `punches` vs `schedules`, e tendencia a partir de contagem real de batidas por dia.

### 4.2 CartaoPonto.tsx com 675 linhas - componente monolitico
**Gravidade: BAIXA**

O `CartaoPonto.tsx` e excessivamente grande, misturando logica de negocios, estado e renderizacao em um unico componente.

**Correcao:** Extrair em hooks customizados (`useTimecardData`, `useManualEdits`) e sub-componentes (`TimecardGrid`, `TimecardSummary`, `JustificativaDialog`).

### 4.3 useEffect com dependencia `employees` causa loop potencial
**Gravidade: BAIXA**

Em `CartaoPonto.tsx` linha 146, o useEffect depende de `employees` que e um array de objetos. Toda vez que o array e recriado (mesmo com mesmos dados), o effect re-executa.

**Correcao:** Usar `selectedEmployeeId` como dependencia unica, ou memoizar o array de employees.

### 4.4 Auth.tsx navega durante render
**Gravidade: MEDIA**

Em `Auth.tsx` linhas 24-27, `navigate()` e chamado diretamente no corpo do componente (durante render), o que viola as regras do React:

```typescript
if (user) {
  navigate('/dashboard', { replace: true }); // Side effect during render!
  return null;
}
```

**Correcao:** Usar `<Navigate>` do react-router ou mover para useEffect:
```typescript
if (user) return <Navigate to="/dashboard" replace />;
```

### 4.5 Tipo `any` usado extensivamente
**Gravidade: BAIXA**

`databaseService.ts` usa `as any` em praticamente todos os retornos do Supabase. Isso elimina a seguranca de tipos.

**Correcao:** Usar os tipos gerados em `src/integrations/supabase/types.ts` para tipar as queries corretamente.

---

## 5. FLUXO DO SISTEMA

### 5.1 Tipo de batida determinado por posicao, nao por logica
**Gravidade: MEDIA**

No `KioskMode.tsx` (linha 292), o tipo da batida e determinado por `todayPunches.length % 4`:

```typescript
const nextType = punchTypes[todayPunches.length % 4];
```

Se um funcionario esquecer de bater o ponto, todas as batidas subsequentes ficam com tipo errado.

**Correcao:** Implementar logica baseada no ultimo tipo registrado e no horario atual.

### 5.2 KioskMode busca todayPunches ANTES de identificar
**Gravidade: MEDIA**

Na funcao `handleCapture` (linhas 279-281), `fetchTodayPunches` e chamado APOS o match facial. Mas o `todayPunches` usado em `registerPunch` pode estar desatualizado (do state anterior). O `setTodayPunches(punches)` ainda nao atualizou o state quando `registerPunch` e chamado na mesma execucao.

**Correcao:** Passar `punches` diretamente para `registerPunch` ao inves de usar o state:
```typescript
const registerPunch = async (employee: Employee, punchesCount: number, foto_base64?: string) => {
  const nextType = punchTypes[punchesCount % 4];
  // ...
};
```

### 5.3 Feriado so verifica por data, nao por empresa
**Gravidade: BAIXA**

A funcao `isHoliday` (databaseService.ts linha 297) busca feriados por data e filtra no client-side. Mas `holidays.find` em `timecardService.ts` nao filtra por empresa.

**Correcao:** Passar `empresa_id` no filtro de feriados na geracao do timecard.

---

## 6. RESPONSIVIDADE

### 6.1 Tabela do Cartao Ponto nao responsiva
**Gravidade: MEDIA**

A tabela do CartaoPonto com 14+ colunas (E1, S1, E2, S2, E3, S3, Normais, Faltas, Ex50, Ex70, Ex100) nao cabe em telas menores que 1280px.

**Correcao:** Usar scroll horizontal com `overflow-x-auto` (ja parcialmente implementado), mas tambem considerar um layout card-based para mobile.

### 6.2 Kiosk nao adapta para orientacao portrait
**Gravidade: BAIXA**

O Kiosk e otimizado para landscape (relogio 128px, camera 16/10), mas tablets podem estar em portrait.

**Correcao:** Adicionar media queries para ajustar tamanho do relogio e aspect-ratio da camera em portrait.

---

## Resumo de Prioridades

| # | Item | Gravidade | Esforco |
|---|------|-----------|---------|
| 1 | RLS permissivo em 10 tabelas | ALTA | Medio |
| 2 | Kiosk sem autenticacao | ALTA | Medio |
| 3 | Falta de foreign keys | ALTA | Baixo |
| 4 | CPF/fotos expostos | MEDIA | Medio |
| 5 | Dados mock no Dashboard | MEDIA | Medio |
| 6 | ACJEF com valores hardcoded | MEDIA | Baixo |
| 7 | Tipo batida por posicao | MEDIA | Baixo |
| 8 | Navigate durante render | MEDIA | Baixo |
| 9 | foto_base64 na tabela | MEDIA | Alto |
| 10 | Indices faltando | MEDIA | Baixo |
| 11 | lockPunches N+1 queries | MEDIA | Baixo |
| 12 | Comparacao facial local | MEDIA | Medio |
| 13 | PIN em localStorage | MEDIA | Baixo |
| 14 | Busca CPF client-side | MEDIA | Baixo |
| 15 | todayPunches stale state | MEDIA | Baixo |
| 16 | Tabela nao responsiva | MEDIA | Medio |
| 17 | Tipo `any` excessivo | BAIXA | Alto |
| 18 | CartaoPonto monolitico | BAIXA | Medio |
| 19 | useEffect loop potencial | BAIXA | Baixo |
| 20 | identifyByFace sequencial | BAIXA | Baixo |
| 21 | AudioContext por beep | BAIXA | Baixo |
| 22 | Hash sem UNIQUE constraint | BAIXA | Baixo |
| 23 | Campos redundantes (abonos) | BAIXA | Baixo |
| 24 | Kiosk portrait | BAIXA | Baixo |

Recomendo comecar pelos itens 1-3 (seguranca + integridade) e depois os itens 4-8 (funcionalidade critica).
