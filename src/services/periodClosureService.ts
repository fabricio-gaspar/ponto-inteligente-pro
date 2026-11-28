import { supabase } from '@/integrations/supabase/client';
import { getEmployees } from '@/services/databaseService';
import { generateTimecard } from '@/services/timecardService';
import { requireActiveOrganizationId } from '@/services/organizationScope';

export interface PeriodClosureStatus {
  id: string;
  status: 'closed' | 'reopened';
  starts_on: string;
  ends_on: string;
  snapshot_hash: string;
  closed_at: string;
  reopened_at: string | null;
  reopen_reason: string | null;
}

function monthBounds(year: number, month: number) {
  const startsOn = `${year}-${String(month).padStart(2, '0')}-01`;
  const endsOn = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  return { startsOn, endsOn };
}

export async function getPeriodClosureStatus(
  companyId: string,
  year: number,
  month: number,
): Promise<PeriodClosureStatus[]> {
  const organizationId = requireActiveOrganizationId();
  const { startsOn, endsOn } = monthBounds(year, month);
  const { data, error } = await supabase.functions.invoke<PeriodClosureStatus[]>(
    'close-period',
    {
      body: {
        action: 'status',
        organizationId,
        companyId,
        startsOn,
        endsOn,
      },
    },
  );
  if (error) throw error;
  return data || [];
}

export async function closeCompanyPeriod(
  companyId: string,
  year: number,
  month: number,
): Promise<{ closure: PeriodClosureStatus; snapshotHash: string }> {
  const organizationId = requireActiveOrganizationId();
  const { startsOn, endsOn } = monthBounds(year, month);
  const employees = (await getEmployees())
    .filter((employee) => employee.empresa_id === companyId
      && (!employee.data_admissao || employee.data_admissao <= endsOn)
      && (employee.ativo || (employee.data_demissao && employee.data_demissao >= startsOn))
      && (!employee.data_demissao || employee.data_demissao >= startsOn));
  const cards = await Promise.all(employees.map(async (employee) => {
    const timecard = await generateTimecard(employee.id, year, month);
    if (!timecard) throw new Error(`Cartão indisponível para ${employee.nome}.`);
    return {
      employeeId: employee.id,
      scheduleId: timecard.schedule?.id,
      rows: timecard.rows,
      summary: timecard.summary,
    };
  }));
  const { data, error } = await supabase.functions.invoke<{
    closure: PeriodClosureStatus;
    snapshotHash: string;
  }>('close-period', {
    body: {
      action: 'close',
      organizationId,
      companyId,
      startsOn,
      endsOn,
      timecards: cards,
    },
  });
  if (error || !data?.closure) {
    const detail = await error?.context?.json?.().catch(() => null);
    throw new Error(detail?.error || error?.message || 'O servidor não concluiu o fechamento.');
  }
  return data;
}

export async function reopenCompanyPeriod(
  closureId: string,
  reason: string,
): Promise<PeriodClosureStatus> {
  const organizationId = requireActiveOrganizationId();
  const { data, error } = await supabase.functions.invoke<{
    closure: PeriodClosureStatus;
  }>('close-period', {
    body: {
      action: 'reopen',
      organizationId,
      closureId,
      reason,
    },
  });
  if (error || !data?.closure) {
    throw new Error(error?.message || 'O servidor não reabriu o período.');
  }
  return data.closure;
}

