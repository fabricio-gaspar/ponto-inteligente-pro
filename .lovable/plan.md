
# Adequação à Portaria 671/2021 — Plano de Implementação

## Análise do Estado Atual vs. Requisitos Legais

Após analisar toda a base de código, banco de dados e serviços, esta é a situação atual:

| Item | Estado Atual | Risco Legal |
|---|---|---|
| Exclusão física de batidas (DELETE) | ATIVO — existe DELETE real | CRÍTICO |
| Hash SHA-256 gerado no cliente | Sim, no navegador | ALTO |
| Encadeamento criptográfico (hash_anterior) | Ausente | ALTO |
| Adicional noturno no ACJEF | `'0000'` hardcoded | ALTO |
| Senhas do portal em texto plano | `portal_senha` text | ALTO |
| Consentimento biométrico formal | Ausente na DB | ALTO |
| audit_logs permite DELETE/UPDATE | Sim | MÉDIO |
| NSR por empresa (não global) | NSR é global | MÉDIO |
| IP registrado em ações admin | Ausente | MÉDIO |
| Log de exportação fiscal | Ausente | MÉDIO |

---

## BLOCO 1 — Imutabilidade Absoluta (CRÍTICO)

### 1.1 — Migração de schema: Soft Delete nas Batidas

Criar uma migration que:
- Adiciona campos à tabela `punches`:
  - `status text NOT NULL DEFAULT 'ATIVO' CHECK (status IN ('ATIVO', 'CANCELADO'))`
  - `cancelado_por uuid` (referência ao usuário que cancelou)
  - `cancelado_em timestamptz`
  - `motivo_cancelamento text`
  - `hash_anterior text` (para encadeamento criptográfico)
- Cria trigger PostgreSQL que BLOQUEIA qualquer `UPDATE` nos campos imutáveis (`timestamp`, `employee_id`, `type`, `nsr`, `hash`):

```sql
CREATE OR REPLACE FUNCTION block_punch_immutable_fields()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.timestamp IS DISTINCT FROM NEW.timestamp
  OR OLD.employee_id IS DISTINCT FROM NEW.employee_id
  OR OLD.type IS DISTINCT FROM NEW.type
  OR OLD.nsr IS DISTINCT FROM NEW.nsr
  OR OLD.hash IS DISTINCT FROM NEW.hash THEN
    RAISE EXCEPTION 'Campos imutáveis de batida não podem ser alterados (Portaria 671/2021)';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER enforce_punch_immutability
  BEFORE UPDATE ON public.punches
  FOR EACH ROW EXECUTE FUNCTION block_punch_immutable_fields();
```

- Cria policy RLS que bloqueia DELETE direto na tabela `punches` (somente `UPDATE` do campo `status` para 'CANCELADO' é permitido)
- Adiciona tabela `biometric_consents` para LGPD:

```sql
CREATE TABLE public.biometric_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id),
  versao_termo text NOT NULL,
  data_aceite timestamptz NOT NULL DEFAULT now(),
  ip text,
  hash_termo text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
```

- Adiciona tabela `export_logs` para rastreabilidade fiscal:

```sql
CREATE TABLE public.export_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text NOT NULL CHECK (tipo IN ('AFDT', 'ACJEF', 'ESPELHO_CSV')),
  empresa_id uuid REFERENCES public.companies(id),
  periodo_inicio date,
  periodo_fim date,
  usuario_id uuid,
  usuario_email text,
  hash_arquivo text,
  created_at timestamptz NOT NULL DEFAULT now()
);
```

- Protege `audit_logs` com trigger que bloqueia DELETE e UPDATE:

```sql
CREATE OR REPLACE FUNCTION block_audit_log_modification()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Registros de auditoria são imutáveis (Portaria 671/2021)';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER enforce_audit_immutability
  BEFORE DELETE OR UPDATE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION block_audit_log_modification();
```

---

## BLOCO 2 — Refatoração da UI de Batidas

### 2.1 — `src/pages/movimentacoes/Batidas.tsx`

Substituir completamente a lógica de exclusão por **cancelamento lógico**:

- Remover o botão `<Trash2>` e `handleConfirmDelete` (que faz DELETE real)
- Substituir por botão "Cancelar Registro" com ícone `<Ban>`
- O diálogo passa a fazer `UPDATE` na batida: `{ status: 'CANCELADO', cancelado_por: user.id, cancelado_em: now(), motivo_cancelamento: motivo }`
- O audit_log continua sendo gerado (mantém conformidade)
- Batidas com `status = 'CANCELADO'` aparecem com badge visual diferente e riscadas
- Adicionar filtro para mostrar/ocultar batidas canceladas

---

## BLOCO 3 — Adicional Noturno no ACJEF

### 3.1 — `src/services/calculationEngine.ts` — Nova função

Criar função `calcularAdicionaNoturno(e1, s1, e2, s2, e3, s3)`:

**Regra (Art. 73 CLT + Portaria 671):**
- Período noturno: 22:00 às 05:00
- Redução ficta: cada hora noturna equivale a 52 minutos e 30 segundos
- Calcular interseção de cada período trabalhado com a faixa noturna
- Aplicar redução ficta: `minutosNoturnosReais * (52.5 / 60)`

### 3.2 — `src/services/exportService.ts`

- Substituir `horasTrabalhadasNoturnas: '0000'` por chamada real à função
- Separar extras noturnas das diurnas no ACJEF
- Registrar log de exportação na tabela `export_logs` após cada geração bem-sucedida

---

## BLOCO 4 — Segurança LGPD

### 4.1 — Senhas do Portal (`src/pages/config/UsuariosConfig.tsx` e edge function)

A tabela `employees` tem `portal_senha text` (texto plano). A solução é:
- Criar edge function `hash-portal-password` que recebe a senha em texto e retorna o hash bcrypt
- Atualizar a edge function `employee-portal/index.ts` para comparar com bcrypt ao invés de comparação direta de strings
- Nota técnica: A Portaria 671 não especifica algoritmo de hash para senhas do portal de funcionários, mas a LGPD exige proteção adequada de dados pessoais.

### 4.2 — Consentimento Biométrico (`src/pages/cadastros/FuncionarioForm.tsx`)

- Ao ativar `facial_enabled = true`, verificar se existe registro em `biometric_consents` para o funcionário
- Se não existir, exibir modal com o texto completo do Termo de Consentimento Biométrico
- Somente após aceitação registrar em `biometric_consents` e ativar `facial_enabled`
- O Quiosque também valida: se `facial_enabled = true` mas não há consentimento registrado, bloqueia

---

## BLOCO 5 — IP em Ações Administrativas

### 5.1 — `src/services/databaseService.ts` ou hook global

Criar utilitário `getClientIP()` que:
- Tenta `fetch('https://api.ipify.org?format=json')` com timeout de 2 segundos
- Fallback para `'IP_NAO_DETECTADO'` se offline
- Incluir IP nos campos `details` de cada `audit_log` gerado

---

## Ordem de Execução

As implementações serão feitas nesta ordem de prioridade:

1. **Migration SQL** (schema + triggers + tabelas novas) — BLOCO 1.1
2. **Batidas.tsx** — substituir DELETE por soft delete — BLOCO 2.1
3. **calculationEngine.ts** — adicional noturno — BLOCO 3.1
4. **exportService.ts** — ACJEF correto + export_logs — BLOCO 3.2
5. **FuncionarioForm.tsx** — modal de consentimento biométrico — BLOCO 4.2
6. **employee-portal edge function** — bcrypt para senhas — BLOCO 4.1

---

## O que NÃO será alterado

- Lógica de reconhecimento facial (já implementada)
- Estrutura de horários e cálculo de folgas
- Autenticação dos usuários admin (já usa Supabase Auth)
- Exportação AFDT (já está correta)
- Assinatura digital do espelho de ponto (já implementada)
- NSR sequencial global (tecnicamente válido pela Portaria 671 para REP-P)

---

## Arquivos a Modificar

| Arquivo | Mudança |
|---|---|
| `supabase/migrations/` | Nova migration: soft-delete, triggers imutabilidade, tabela biometric_consents, export_logs, proteção audit_logs |
| `src/pages/movimentacoes/Batidas.tsx` | Substituir DELETE por CANCELAMENTO lógico |
| `src/services/calculationEngine.ts` | Adicionar função `calcularAdicionaNoturno()` |
| `src/services/exportService.ts` | ACJEF com noturno real + registro de export_log |
| `src/pages/cadastros/FuncionarioForm.tsx` | Modal de consentimento biométrico obrigatório |
| `supabase/functions/employee-portal/index.ts` | Comparação de senha via bcrypt |
