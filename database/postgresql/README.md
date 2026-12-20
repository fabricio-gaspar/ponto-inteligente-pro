# Reconstrução da estrutura em PostgreSQL puro

Este pacote recria a estrutura pública do Ponto Inteligente Pro em um **banco PostgreSQL 17 vazio**. Ele contém somente definições: tabelas, tipos, sequências, restrições, índices, funções, triggers, RLS, políticas e permissões.

**Não contém registros de clientes ou funcionários, arquivos, senhas, tokens, chaves ou outros segredos.** Também não é um backup e não restaura dados.

## Conteúdo

| Arquivo | Finalidade |
| --- | --- |
| `001-compatibility.sql` | Papéis de acesso e camada mínima de compatibilidade para `auth`, `storage` e extensões |
| `002-tables.sql` | 47 tabelas públicas, dois enums, sequência, restrições e índices |
| `003-functions.sql` | 44 funções públicas, incluindo integridade de marcações e regras de jornada |
| `004-security.sql` | RLS, 83 políticas públicas, 47 triggers públicos, grants e revokes |
| `../../supabase/migrations/20261128160537_fiscal_punch_evidence.sql` | Evidências privadas de marcação |
| `../../supabase/migrations/20261128163826_aej_dsr_banco_horas.sql` | Revisões de jornada, fechamento e banco |
| `../../supabase/migrations/20261218100000_employee_employment_history.sql` | Histórico de vínculo, gatilho e proteção por organização |
| `../../supabase/migrations/20261219000000_closure_consistency.sql` | Revisão transacional das evidências de jornada por organização |
| `../../supabase/migrations/20261224000000_attendance_credit_policy.sql` | Validação das escolhas de abono em justificativas |
| `../../supabase/migrations/20261225000000_holiday_automation.sql` | Geração prospectiva de datas fixas de feriados |
| `../../supabase/migrations/20261226000000_sao_roque_2027_holidays.sql` | Datas móveis de São Roque em 2027 conforme calendário consultado |
| `../../supabase/migrations/20261227000000_hour_bank_balance.sql` | Extrato e validação do saldo do banco de horas |
| `../../supabase/migrations/20261230000000_transactional_biometric_consent.sql` | Sessão restrita e registro transacional da decisão biométrica |
| `../../supabase/migrations/20270102000000_prepaid_license_proposals.sql` | Propostas isoladas de licenças sem cobrança ou ativação |
| `../../supabase/migrations/20270105000000_prepaid_cycle_estimates.sql` | Estimativas de ciclo e acréscimo, sem efeitos financeiros |
| `verify.sql` | Verificação estrutural e teste transacional de isolamento entre organizações |

Com as migrações incluídas, a instalação final contém 48 tabelas e 63 funções públicas, 143 índices, 65 triggers e 84 políticas públicas.

As migrações `20270103000000_prepaid_invoice_link.sql` e `20270104000000_prepaid_contract_link.sql` dependem do painel Master e de suas tabelas privadas, que não fazem parte deste instalador público. Elas não são aplicadas por este pacote. Os vínculos reúnem evidências de proposta, versão contratual e lançamento Asaas existente, mas não validam o contrato integralmente, não emitem cobrança e não ativam licenças. A estimativa de proporcionalidade não efetiva cobrança; renovação automática, aviso e ciclo de concessão ainda não estão implementados.

A estrutura foi extraída por definições de catálogo do banco atual, sem exportar seus registros. A origem usa PostgreSQL 17.6.

## Requisitos

- PostgreSQL 17 e cliente `psql`.
- Extensões `pgcrypto` e `uuid-ossp` disponíveis no servidor.
- Usuário com permissão para criar schemas, extensões e, caso ainda não existam, os papéis `anon`, `authenticated` e `service_role`.
- Um banco novo e vazio. O instalador recusa um banco que já tenha tabelas no schema `public`.

## Instalação

Crie um banco vazio usando as ferramentas do seu servidor e defina a conexão sem gravar a senha no repositório:

```bash
export DATABASE_URL='postgresql://USUARIO:SENHA@localhost:5432/NOME_DO_BANCO'
chmod +x database/postgresql/install.sh
./database/postgresql/install.sh
```

A instalação usa uma única transação e `ON_ERROR_STOP`: qualquer erro interrompe e desfaz a instalação.

Em seguida, execute:

```bash
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 \
  -f database/postgresql/verify.sql
```

O teste cria somente registros sintéticos dentro de uma transação e termina com `ROLLBACK`. Ele confere quantidades de objetos, RLS, permissões críticas, leitura e escrita entre organizações, integridade e idempotência de marcações, consumo biométrico e sinalização de horário fora da janela. A validação de referência foi executada com PostgreSQL 17.12.

## Limites fora do Lovable Cloud

Este pacote reconstrói **o banco**, não todos os serviços necessários para executar o aplicativo:

- `auth.users`, `auth.sessions` e `auth.uid()` são apenas uma camada de compatibilidade. Não formam um serviço de login, não emitem JWT e não armazenam autenticação de senha. Um provedor de identidade deve criar os usuários e definir `request.jwt.claim.sub` de forma confiável em cada conexão ou transação.
- `storage.buckets` e `storage.objects` preservam referências e regras, mas não armazenam nem entregam arquivos. É necessário integrar um serviço privado de arquivos e manter os downloads condicionados a uma sessão válida.
- As funções web em `supabase/functions/` precisam de um ambiente de execução compatível e de suas próprias variáveis secretas. O frontend atual usa o cliente da plataforma e precisará de configuração ou adaptação para o novo backend.
- `service_role` tem `BYPASSRLS` e acesso privilegiado. Mantenha esse papel sem login até configurar um backend seguro; nunca o exponha ao navegador.
- As sequências começam do início. Não use este pacote para retomar produção sem importar dados e ajustar sequências de maneira consistente.
- O schema gerenciado `vault`, a extensão `supabase_vault` e métricas de `pg_stat_statements` não são dependências do aplicativo e não fazem parte deste pacote.

## Manutenção

Depois de alterar a estrutura por migrações aprovadas, atualize este pacote e execute novamente a instalação e o `verify.sql` em um banco descartável. Os arquivos históricos em `supabase/migrations/` e `drizzle/migrations/` permanecem como histórico; este diretório é a instalação limpa para PostgreSQL puro.
