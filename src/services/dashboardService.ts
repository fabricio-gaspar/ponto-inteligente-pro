import { supabase } from '@/integrations/supabase/client';
import { readAllPages } from './paginatedRead';
import { requireActiveOrganizationId } from './organizationScope';

// Only the fields used by the dashboard are requested.
export async function loadCompanyDashboard(start: string, end: string) {
  const organizationId = requireActiveOrganizationId();
  const [employees, punches, occurrences] = await Promise.all([
    readAllPages((from, to) => supabase.from('employees').select('id, nome, ativo')
      .eq('organization_id', organizationId).order('id').range(from, to)),
    readAllPages((from, to) => supabase.from('punches').select('id, employee_id, timestamp, type')
      .eq('organization_id', organizationId).eq('status', 'ATIVO')
      .gte('timestamp', `${start}T00:00:00Z`).lte('timestamp', `${end}T23:59:59.999Z`)
      .order('timestamp').order('id').range(from, to)),
    readAllPages((from, to) => supabase.from('attendance_occurrences').select('id, employee_id, reason, created_at')
      .eq('organization_id', organizationId).eq('status', 'pending')
      .order('created_at', { ascending: false }).order('id').range(from, to)),
  ]);
  return { organizationId, employees, punches, occurrences };
}

export type CompanyDashboard = Awaited<ReturnType<typeof loadCompanyDashboard>>;
