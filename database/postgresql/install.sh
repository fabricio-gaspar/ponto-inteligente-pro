#!/usr/bin/env bash
set -euo pipefail

if ! test -n "${DATABASE_URL:-}"; then
  printf 'Defina DATABASE_URL com a conexão de um banco PostgreSQL vazio.\n' >&2
  exit 1
fi

if ! command -v psql >/dev/null 2>&1; then
  printf 'O cliente psql é obrigatório.\n' >&2
  exit 1
fi

existing_tables="$(psql "$DATABASE_URL" -X -q -t -A -c "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p');")"
if [ "$existing_tables" != "0" ]; then
  printf 'Instalação recusada: o banco já contém %s tabelas no schema public. Use um banco vazio.\n' "$existing_tables" >&2
  exit 1
fi

script_dir="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
psql "$DATABASE_URL" \
  -X -q -v ON_ERROR_STOP=1 --single-transaction \
  -f "$script_dir/001-compatibility.sql" \
  -f "$script_dir/002-tables.sql" \
  -f "$script_dir/003-functions.sql" \
  -f "$script_dir/004-security.sql" \
  -f "$script_dir/../../supabase/migrations/20261128160537_fiscal_punch_evidence.sql" \
  -f "$script_dir/../../supabase/migrations/20261128163826_aej_dsr_banco_horas.sql" \
  -f "$script_dir/../../supabase/migrations/20261217140000_kiosk_terminal_pairing.sql" \
  -f "$script_dir/../../supabase/migrations/20261218100000_employee_employment_history.sql" \
  -f "$script_dir/../../supabase/migrations/20261219000000_closure_consistency.sql" \
  -f "$script_dir/../../supabase/migrations/20261221000000_tenant_kiosk_pairing.sql" \
  -f "$script_dir/../../supabase/migrations/20261224000000_attendance_credit_policy.sql" \
  -f "$script_dir/../../supabase/migrations/20261225000000_holiday_automation.sql" \
  -f "$script_dir/../../supabase/migrations/20261226000000_sao_roque_2027_holidays.sql" \
  -f "$script_dir/../../supabase/migrations/20261227000000_hour_bank_balance.sql" \
  -f "$script_dir/../../supabase/migrations/20261228000000_secure_portal_login_reservations.sql" \
  -f "$script_dir/../../supabase/migrations/20261228010000_limit_employee_document_uploads.sql" \
  -f "$script_dir/../../supabase/migrations/20261230000000_transactional_biometric_consent.sql" \
  -f "$script_dir/../../supabase/migrations/20261231000000_biometric_request.sql" \
  -f "$script_dir/../../supabase/migrations/20270101000000_biometric_administrative_authorization.sql" \
  -f "$script_dir/../../supabase/migrations/20270101010000_biometric_legacy_active_consent.sql" \
  -f "$script_dir/../../supabase/migrations/20270106000000_kiosk_public_domain_pairing.sql" \
  -f "$script_dir/../../supabase/migrations/20270111000000_overtime_rule_versions.sql" \
  -f "$script_dir/../../supabase/migrations/20270112000000_numeric_kiosk_pairing.sql" \
  -f "$script_dir/../../supabase/migrations/20270113000000_company_rep_config_cas.sql" \
  -f "$script_dir/../../supabase/migrations/20270114000000_disconnect_kiosk_device.sql" \
  -f "$script_dir/../../supabase/migrations/20270115000000_transactional_access_admin.sql"

printf 'Estrutura instalada. Execute verify.sql para validar a instalação.\n'
