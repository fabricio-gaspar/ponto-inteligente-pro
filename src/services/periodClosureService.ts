import { supabase } from '@/integrations/supabase/client';
import { requireActiveOrganizationId } from '@/services/organizationScope';
import { monthBounds } from './periodBounds';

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

