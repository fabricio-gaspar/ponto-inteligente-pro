import { supabase } from '@/integrations/supabase/client';
import type {
  EmployeeScheduleAssignment,
  EmployeeScheduleDayOverride,
} from '@/types';
import { requireActiveOrganizationId } from '@/services/organizationScope';

interface AssignmentInput {
  employeeId: string;
  scheduleId: string;
  validFrom: string;
  validTo?: string | null;
  reason: string;
}

interface DayOverrideInput {
  employeeId: string;
  workDate: string;
  scheduleId?: string | null;
  isDayOff?: boolean;
  reason: string;
}

async function currentUserId(): Promise<string> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error('Sessão expirada.');
  return data.user.id;
}

export async function listEmployeeScheduleAssignments(
  employeeId: string,
  startsOn?: string,
  endsOn?: string,
  includeCancelled = true,
): Promise<EmployeeScheduleAssignment[]> {
  const organizationId = requireActiveOrganizationId();
  let query = supabase
    .from('employee_schedule_assignments' as never)
    .select('*, schedule:schedules(id, numero, descricao, tipo)')
    .eq('organization_id', organizationId)
    .eq('employee_id', employeeId)
    .order('valid_from', { ascending: false });
  if (!includeCancelled) query = query.eq('status', 'active');
  if (startsOn) query = query.or(`valid_to.is.null,valid_to.gte.${startsOn}`);
  if (endsOn) query = query.lte('valid_from', endsOn);
  const { data, error } = await query;
  if (error) throw error;
  return (data || []) as unknown as EmployeeScheduleAssignment[];
}

export async function listEmployeeScheduleDayOverrides(
  employeeId: string,
  startsOn?: string,
  endsOn?: string,
  includeCancelled = true,
): Promise<EmployeeScheduleDayOverride[]> {
  const organizationId = requireActiveOrganizationId();
  let query = supabase
    .from('employee_schedule_day_overrides' as never)
    .select('*, schedule:schedules(id, numero, descricao, tipo)')
    .eq('organization_id', organizationId)
    .eq('employee_id', employeeId)
    .order('work_date', { ascending: false });
  if (!includeCancelled) query = query.eq('status', 'active');
  if (startsOn) query = query.gte('work_date', startsOn);
  if (endsOn) query = query.lte('work_date', endsOn);
  const { data, error } = await query;
  if (error) throw error;
  return (data || []) as unknown as EmployeeScheduleDayOverride[];
}

export async function createEmployeeScheduleAssignment(
  input: AssignmentInput,
): Promise<EmployeeScheduleAssignment> {
  if (input.reason.trim().length < 3) {
    throw new Error('Informe o motivo da alteração de horário.');
  }
  if (input.validTo && input.validTo < input.validFrom) {
    throw new Error('A data final não pode ser anterior à data inicial.');
  }
  const organizationId = requireActiveOrganizationId();
  await currentUserId();
  const { data, error } = await supabase.rpc(
    'assign_employee_schedule' as never,
    {
      p_organization_id: organizationId,
      p_employee_id: input.employeeId,
      p_schedule_id: input.scheduleId,
      p_valid_from: input.validFrom,
      p_valid_to: input.validTo || null,
      p_reason: input.reason.trim(),
    } as never,
  );
  if (error) throw error;
  const result = data as unknown as EmployeeScheduleAssignment;
  await supabase.rpc('record_audit_event', {
    p_organization_id: organizationId,
    p_action: 'employee_schedule.assignment_created',
    p_entity_type: 'employee_schedule_assignment',
    p_entity_id: result.id,
    p_details: {
      employeeId: input.employeeId,
      scheduleId: input.scheduleId,
      validFrom: input.validFrom,
      validTo: input.validTo || null,
      reason: input.reason.trim(),
    },
  });
  return result;
}

export async function cancelEmployeeScheduleAssignment(
  id: string,
  reason: string,
): Promise<void> {
  if (reason.trim().length < 10) {
    throw new Error('Informe um motivo de cancelamento com ao menos 10 caracteres.');
  }
  const organizationId = requireActiveOrganizationId();
  const { error } = await supabase
    .from('employee_schedule_assignments' as never)
    .update({
      status: 'cancelled',
      cancelled_at: new Date().toISOString(),
      cancellation_reason: reason.trim(),
      updated_at: new Date().toISOString(),
    } as never)
    .eq('organization_id', organizationId)
    .eq('id', id)
    .eq('status', 'active');
  if (error) throw error;
  await supabase.rpc('record_audit_event', {
    p_organization_id: organizationId,
    p_action: 'employee_schedule.assignment_cancelled',
    p_entity_type: 'employee_schedule_assignment',
    p_entity_id: id,
    p_details: { reason: reason.trim() },
  });
}

export async function saveEmployeeScheduleDayOverride(
  input: DayOverrideInput,
): Promise<EmployeeScheduleDayOverride> {
  if (!input.isDayOff && !input.scheduleId) {
    throw new Error('Selecione um horário ou marque o dia como folga.');
  }
  if (input.reason.trim().length < 3) {
    throw new Error('Informe o motivo da exceção diária.');
  }
  const organizationId = requireActiveOrganizationId();
  const userId = await currentUserId();
  const { data, error } = await supabase
    .from('employee_schedule_day_overrides' as never)
    .upsert({
      organization_id: organizationId,
      employee_id: input.employeeId,
      work_date: input.workDate,
      schedule_id: input.isDayOff ? null : input.scheduleId,
      is_day_off: !!input.isDayOff,
      reason: input.reason.trim(),
      status: 'active',
      cancelled_at: null,
      cancellation_reason: null,
      created_by: userId,
      updated_at: new Date().toISOString(),
    } as never, { onConflict: 'organization_id,employee_id,work_date' })
    .select('*')
    .single();
  if (error) throw error;
  const result = data as unknown as EmployeeScheduleDayOverride;
  await supabase.rpc('record_audit_event', {
    p_organization_id: organizationId,
    p_action: 'employee_schedule.day_override_saved',
    p_entity_type: 'employee_schedule_day_override',
    p_entity_id: result.id,
    p_details: {
      employeeId: input.employeeId,
      workDate: input.workDate,
      scheduleId: input.isDayOff ? null : input.scheduleId,
      isDayOff: !!input.isDayOff,
      reason: input.reason.trim(),
    },
  });
  return result;
}

export async function cancelEmployeeScheduleDayOverride(
  id: string,
  reason: string,
): Promise<void> {
  if (reason.trim().length < 10) {
    throw new Error('Informe um motivo de cancelamento com ao menos 10 caracteres.');
  }
  const organizationId = requireActiveOrganizationId();
  const { error } = await supabase
    .from('employee_schedule_day_overrides' as never)
    .update({
      status: 'cancelled',
      cancelled_at: new Date().toISOString(),
      cancellation_reason: reason.trim(),
      updated_at: new Date().toISOString(),
    } as never)
    .eq('organization_id', organizationId)
    .eq('id', id)
    .eq('status', 'active');
  if (error) throw error;
  await supabase.rpc('record_audit_event', {
    p_organization_id: organizationId,
    p_action: 'employee_schedule.day_override_cancelled',
    p_entity_type: 'employee_schedule_day_override',
    p_entity_id: id,
    p_details: { reason: reason.trim() },
  });
}
