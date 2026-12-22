# Reconstrução da estrutura em PostgreSQL puro

Este pacote recria a estrutura pública do Ponto Inteligente Pro em um **banco PostgreSQL 17 vazio**. Ele contém somente definições: tabelas, tipos, sequências, restrições, índices, funções, triggers, RLS, políticas e permissões.

**Não contém registros de clientes ou funcionários, arquivos, senhas, tokens, chaves ou outros segredos.** Também não é um backup e não restaura dados.

## Conteúdo

| Arquivo | Finalidade |
| --- | --- |
| `001-compatibility.sql` | Papéis de acesso e camada mínima de compatibilidade para `auth`, `storage` e extensões |
| `002-tables.sql` | 47 tabelas públicas, dois enums, sequência, restrições e índices |
| `003-functions.sql` | 44 funções públicas, incluindo integridade de marcações e regras de jornada |
| `004-security.sql` | RLS, 81 políticas públicas, 47 triggers públicos, grants e revokes |
| `../../supabase/migrations/20261128160537_fiscal_punch_evidence.sql` | Evidências privadas de marcação |
| `../../supabase/migrations/20261128163826_aej_dsr_banco_horas.sql` | Revisões de jornada, fechamento e banco |
| `../../supabase/migrations/20261218100000_employee_employment_history.sql` | Histórico de vínculo, gatilho e proteção por organização |
| `../../supabase/migrations/20261219000000_closure_consistency.sql` | Revisão transacional das evidências de jornada por organização |
| `../../supabase/migrations/20261224000000_attendance_credit_policy.sql` | Validação das escolhas de abono em justificativas |
| `../../supabase/migrations/20261225000000_holiday_automation.sql` | Geração prospectiva de datas fixas de feriados |
| `../../supabase/migrations/20261226000000_sao_roque_2027_holidays.sql` | Datas móveis de São Roque em 2027 conforme calendário consultado |
| `../../supabase/migrations/20261227000000_hour_bank_balance.sql` | Extrato e validação do saldo do banco de horas |
| `../../supabase/migrations/20261230000000_transactional_biometric_consent.sql` | Sessão restrita e registro transacional da decisão biométrica |
| `../../supabase/migrations/20261231000000_biometric_request.sql` | Solicitação administrativa de biometria |
| `../../supabase/migrations/20270101000000_biometric_administrative_authorization.sql` | Autorização administrativa de biometria e auditoria |
| `../../supabase/migrations/20270101010000_biometric_legacy_active_consent.sql` | Compatibilidade com consentimento v1 vigente já habilitado |
| `../../supabase/migrations/20270106000000_kiosk_public_domain_pairing.sql` | Espaço de nomes e vinculação por domínio público do quiosque |
| `../../supabase/migrations/20270111000000_overtime_rule_versions.sql` | Regras de horas extras por organização, vigência e auditoria |
| `../../supabase/migrations/20270112000000_numeric_kiosk_pairing.sql` | Código numérico de uso único e limite de tentativas por organização |
| `../../supabase/migrations/20270113000000_company_rep_config_cas.sql` | Salvamento concorrente das regras por estabelecimento |
| `../../supabase/migrations/20270114000000_disconnect_kiosk_device.sql` | Revogação e auditoria transacionais do quiosque |
| `../../supabase/migrations/20270115000000_transactional_access_admin.sql` | Controle transacional de perfis e desativação de membros |
| `verify.sql` | Verificação estrutural e teste transacional de isolamento entre organizações |
| `verify-kiosk-device-security.sql` | Verificação das permissões dos quiosques dentro da transação de teste |
| `verify-rep-config-cas.sql` | Verificação de permissões e concorrência das configurações |
| `verify-kiosk-disconnect.sql` | Verificação de autenticação, isolamento e auditoria da desconexão |
| `verify-access-admin.sql` | Verificação de autorização, isolamento e auditoria do controle de acesso |
| `test-access-admin-postgres.mjs` | Testes concorrentes com PostgreSQL 17 descartável e sem rede |

Com as migrações incluídas, a instalação final contém 50 tabelas e 71 funções públicas, 148 índices, 68 triggers e 84 políticas públicas.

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

A instalação usa uma única transação e `ON_ERROR_STOP`: qualquer erro interrompe e desfaz a instalação. A migração de domínios também deve ser aplicada em uma única transação; ela bloqueia alterações em organizações durante a verificação e falha se houver nomes inválidos, reservados ou compartilhados. Esses registros precisam ser conciliados explicitamente antes de uma aplicação futura.

Em seguida, execute:

```bash
psql "$DATABASE_URL" -X -v ON_ERROR_STOP=1 \
  -f database/postgresql/verify.sql
```

O teste cria somente registros sintéticos dentro de uma transação e termina com `ROLLBACK`. Ele confere quantidades de objetos, RLS, permissões críticas, leitura e escrita entre organizações, integridade e idempotência de marcações, consumo biométrico e sinalização de horário fora da janela. A validação de referência foi executada com PostgreSQL 17.12.

Para verificar também as alterações concorrentes de proprietários, use Docker e execute `node database/postgresql/test-access-admin-postgres.mjs`. O teste cria e remove seu próprio servidor isolado, sem utilizar dados existentes.

A função transacional de controle de acesso exige o isolamento `READ COMMITTED`. Em uma atualização do sistema existente, aplique a migração correspondente antes de atualizar o backend que chama essa função.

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
