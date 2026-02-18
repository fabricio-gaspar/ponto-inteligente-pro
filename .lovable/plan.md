
# Plano de Conformidade Legal — Portaria 671/2021, CLT e LGPD

## Diagnóstico Completo do Sistema

Após análise técnica detalhada de todos os arquivos relevantes, foram identificadas 5 lacunas críticas de conformidade:

---

### LACUNA 1 — Exclusão de Batidas sem Audit Log (CRÍTICO)
**Arquivo:** `src/pages/movimentacoes/Batidas.tsx`

O `handleDelete` executa `supabase.from('punches').delete()` diretamente, sem:
- Registrar quem excluiu (user_id)
- Gravar o conteúdo original antes da exclusão
- Adicionar confirmação de motivo

**Impacto legal:** Portaria 671/2021 exige trilha completa de auditoria em qualquer alteração de registro de ponto.

**Correção:**
- Adicionar diálogo de confirmação com campo de motivo obrigatório
- Registrar na tabela `audit_logs` antes de excluir: `{ action: 'DELETE_PUNCH', entity_type: 'punch', entity_id, user_id, details: { motivo, dadosOriginais } }`
- Usar `useAuth()` para capturar o `user.id` do usuário logado

---

### LACUNA 2 — Interjornada de 11 horas ausente na Auditoria (CRÍTICO)
**Arquivo:** `src/pages/relatorios/Auditoria.tsx`

A auditoria verifica jornada excessiva (>12h) e intervalos curtos intradiários, mas **não verifica** o descanso mínimo de 11 horas entre o fim de um turno e o início do próximo (Art. 66 CLT).

**Impacto legal:** Violação sistemática deste direito pode gerar passivo trabalhista significativo.

**Correção:**
- Dentro do loop de auditoria, para cada par de punches consecutivos entre dias diferentes (fim do dia N e início do dia N+1), calcular a diferença em minutos
- Se `diferença < 660 minutos (11h)`, gerar finding CRÍTICO: "Interjornada insuficiente" com detalhes do intervalo real

---

### LACUNA 3 — ACJEF exporta dados mockados (CRÍTICO)
**Arquivo:** `src/services/exportService.ts`

O `generateACJEF` usa valores hardcoded `'0800'` para horas trabalhadas diurnas e `'0000'` para todas as demais — tornando o arquivo inválido para qualquer fiscalização.

**Impacto legal:** Arquivo fiscal inválido. Pode caracterizar fraude documental perante o Ministério do Trabalho.

**Correção:**
- Integrar o `generateTimecard` do `timecardService.ts` para obter as horas reais calculadas por funcionário e por dia
- Preencher `horasTrabalhadasDiurnas` com as horas normais reais (campo `normais` do `TimecardDayRow`)
- Calcular e preencher `horasExtrasDiurnas` com `ex50 + ex70 + ex100`
- Preencher `horasFaltaAtrasos` com `faltas`
- Formatar todos os campos no padrão `HHMM` com 4 dígitos

---

### LACUNA 4 — Consentimento LGPD para biometria facial ausente (ALTO)
**Arquivo:** `src/pages/cadastros/FuncionarioForm.tsx`

Quando `facial_enabled` é ativado no cadastro do funcionário, nenhum termo de consentimento é gerado, armazenado ou exibido.

**Impacto legal:** A Lei Geral de Proteção de Dados (LGPD — Lei 13.709/2018) classifica dados biométricos como dados sensíveis (Art. 11), exigindo consentimento específico e registrado.

**Correção:**
- Ao ativar o `Switch` de biometria facial, exibir um `Dialog` com o texto do Termo de Consentimento (LGPD Art. 11)
- O usuário admin deve confirmar que o funcionário consentiu
- Salvar no `audit_log`: `{ action: 'LGPD_CONSENT_FACIAL', entity_type: 'employee', entity_id, user_id, details: { timestamp, ip: 'admin_session' } }`
- Mostrar badge "Consentimento LGPD Registrado" na aba de biometria

---

### LACUNA 5 — Rastreabilidade de usuário nas edições do Cartão Ponto (MÉDIO)
**Arquivo:** `src/pages/CartaoPonto.tsx` + `src/services/databaseService.ts`

O `saveTimecardEdits` salva as edições mas a tabela `timecard_edits` não tem campo `edited_by`. O `audit_log` não é gerado ao salvar edições manuais no cartão ponto.

**Impacto legal:** Sem rastreabilidade do responsável pela edição, o sistema não atende ao requisito de trilha de auditoria da Portaria 671.

**Correção:**
- No `handleSave` do `CartaoPonto.tsx`, usar `useAuth()` para obter o `user.id`
- Registrar em `audit_logs` ao salvar: `{ action: 'TIMECARD_EDIT', entity_type: 'timecard_edits', entity_id: employeeId+month+year, user_id, details: { manualEditsCount, flagOverridesCount, justificativasCount } }`

---

## Resumo dos Arquivos a Modificar

| Arquivo | Lacuna | Complexidade |
|---|---|---|
| `src/pages/movimentacoes/Batidas.tsx` | Audit log na exclusão + confirmação com motivo | Média |
| `src/pages/relatorios/Auditoria.tsx` | Verificação de interjornada 11h (Art. 66 CLT) | Baixa |
| `src/services/exportService.ts` | ACJEF com dados reais via `timecardService` | Alta |
| `src/pages/cadastros/FuncionarioForm.tsx` | Fluxo de consentimento LGPD para biometria | Média |
| `src/pages/CartaoPonto.tsx` | Audit log ao salvar edições manuais | Baixa |

---

## Nenhuma alteração de banco de dados é necessária

As tabelas `audit_logs` e `timecard_edits` já existem com a estrutura correta para receber todas as informações necessárias.

---

## O que o sistema já tem (não será alterado)

- Imutabilidade das batidas originais via campo `locked` e hash SHA-256
- NSR sequencial na tabela `punches`
- Estrutura de `timecard_edits` separada das batidas originais
- Geração correta do AFDT (arquivo de batidas brutas)
- Verificação de jornada >12h, intervalos curtos intradiários e excesso de extras
- Exportação do Espelho de Ponto com assinatura digital
