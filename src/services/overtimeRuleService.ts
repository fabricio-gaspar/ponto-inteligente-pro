import { supabase } from '@/integrations/supabase/client';
import { requireActiveOrganizationId } from './organizationScope';
import { readAllPages } from './paginatedRead';
import {
  validateOvertimeRuleVersions,
  type OvertimePercent,
  type OvertimeRuleVersion,
} from '../../supabase/functions/_shared/overtime-rules.ts';

const FIELDS = 'id, organization_id, revision, effective_from, weekday_percent, saturday_percent, sunday_percent, holiday_percent, day_off_percent';

export type OvertimePercentages = Pick<OvertimeRuleVersion,
  'weekday_percent' | 'saturday_percent' | 'sunday_percent' | 'holiday_percent' | 'day_off_percent'>;

export async function listOvertimeRuleVersions(organizationId: string, endsOn?: string): Promise<OvertimeRuleVersion[]> {
  const rows = await readAllPages<unknown>((from, to) => {
    let query = supabase.from('overtime_rule_versions' as never).select(FIELDS)
      .eq('organization_id', organizationId).order('revision', { ascending: true });
    if (endsOn) query = query.lte('effective_from', endsOn);
    return query.range(from, to) as unknown as PromiseLike<{ data: unknown[] | null; error: unknown }>;
  });
  return validateOvertimeRuleVersions(rows, organizationId);
}

export async function getOvertimeReferenceDate(organizationId: string): Promise<{ asOfDate: string; timezone: string }> {
  const { data, error } = await supabase.functions.invoke<{ asOfDate: string; timezone: string }>('close-period', {
    body: { action: 'reference-date', organizationId },
  });
  if (error || !data?.asOfDate || !data.timezone) throw new Error('Não foi possível obter a data da organização.');
  return data;
}

export async function scheduleOvertimeRule(
  organizationId: string,
  effectiveFrom: string,
  percentages: Record<keyof OvertimePercentages, OvertimePercent>,
  expectedRevision: number,
): Promise<void> {
  if (requireActiveOrganizationId() !== organizationId) throw new Error('A organização ativa mudou. Atualize a página.');
  const { error } = await supabase.rpc('schedule_overtime_rule_version' as never, {
    p_organization_id: organizationId,
    p_effective_from: effectiveFrom,
    p_weekday_percent: percentages.weekday_percent,
    p_saturday_percent: percentages.saturday_percent,
    p_sunday_percent: percentages.sunday_percent,
    p_holiday_percent: percentages.holiday_percent,
    p_day_off_percent: percentages.day_off_percent,
    p_expected_revision: expectedRevision,
  } as never);
  if (error) {
    if (error.code === '40001') throw new Error('As regras foram alteradas por outra pessoa. Atualize a página e confira os valores.');
    if (error.code === '42501') throw new Error('Você não tem permissão para configurar horas extras nesta organização.');
    if (error.code === '22023' || error.code === '22007') throw new Error(error.message);
    throw new Error('Não foi possível salvar a regra de horas extras.');
  }
}
