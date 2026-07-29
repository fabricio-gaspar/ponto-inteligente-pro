import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';
import { requireActiveOrganizationId } from '@/services/organizationScope';

export type AttendanceOccurrenceType =
  | 'justification'
  | 'absence_credit'
  | 'leave'
  | 'vacation'
  | 'manual_adjustment'
  | 'punch_correction';

export type AttendanceOccurrenceStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'cancelled';

export interface AttendanceOccurrence {
  id: string;
  organization_id: string;
  employee_id: string;
  occurrence_type: AttendanceOccurrenceType;
  starts_on: string;
  ends_on: string;
  minutes_credit: number;
  reason: string;
  status: AttendanceOccurrenceStatus;
  evidence: Json;
  requested_by: string | null;
  decided_by: string | null;
  decided_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SaveAttendanceOccurrence {
  employeeId: string;
  occurrenceType: AttendanceOccurrenceType;
  startsOn: string;
  endsOn: string;
  minutesCredit?: number;
  reason: string;
  status?: AttendanceOccurrenceStatus;
  evidence?: Json;
}

async function currentUserId(): Promise<string> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error('Sessão expirada.');
  return data.user.id;
}

export async function listAttendanceOccurrences(filters: {
  employeeId?: string;
  startsOn?: string;
  endsOn?: string;
  types?: AttendanceOccurrenceType[];
  status?: AttendanceOccurrenceStatus;
} = {}): Promise<AttendanceOccurrence[]> {
  const organizationId = requireActiveOrganizationId();
  let query = supabase
    .from('attendance_occurrences')
    .select('*')
    .eq('organization_id', organizationId)
    .order('created_at', { ascending: false });
  if (filters.employeeId) query = query.eq('employee_id', filters.employeeId);
  if (filters.types?.length) query = query.in('occurrence_type', filters.types);
  if (filters.status) query = query.eq('status', filters.status);
  if (filters.startsOn) query = query.gte('ends_on', filters.startsOn);
  if (filters.endsOn) query = query.lte('starts_on', filters.endsOn);
  const { data, error } = await query;
  if (error) throw error;
  return (data || []) as AttendanceOccurrence[];
}

export async function createAttendanceOccurrence(
  input: SaveAttendanceOccurrence,
): Promise<AttendanceOccurrence> {
  const organizationId = requireActiveOrganizationId();
  const userId = await currentUserId();
  const status = input.status || 'pending';
  const decided = status === 'approved' || status === 'rejected';
  const { data, error } = await supabase
    .from('attendance_occurrences')
    .insert({
      organization_id: organizationId,
      employee_id: input.employeeId,
      occurrence_type: input.occurrenceType,
      starts_on: input.startsOn,
      ends_on: input.endsOn,
      minutes_credit: input.minutesCredit || 0,
      reason: input.reason.trim(),
      status,
      evidence: input.evidence || {},
      requested_by: userId,
      decided_by: decided ? userId : null,
      decided_at: decided ? new Date().toISOString() : null,
    })
    .select('*')
    .single();
  if (error) throw error;
  await supabase.rpc('record_audit_event', {
    p_organization_id: organizationId,
    p_action: 'attendance_occurrence.created',
    p_entity_type: 'attendance_occurrence',
    p_entity_id: data.id,
    p_details: {
      occurrenceType: input.occurrenceType,
      employeeId: input.employeeId,
      startsOn: input.startsOn,
      endsOn: input.endsOn,
      status,
    },
  });
  return data as AttendanceOccurrence;
}

export async function updateAttendanceOccurrence(
  id: string,
  input: SaveAttendanceOccurrence,
): Promise<AttendanceOccurrence> {
  const organizationId = requireActiveOrganizationId();
  const { data: existing, error: existingError } = await supabase
    .from('attendance_occurrences')
    .select('status')
    .eq('id', id)
    .eq('organization_id', organizationId)
    .single();
  if (existingError) throw existingError;
  if (existing.status === 'cancelled') {
    throw new Error('Uma ocorrência cancelada não pode ser editada.');
  }
  const { data, error } = await supabase
    .from('attendance_occurrences')
    .update({
      employee_id: input.employeeId,
      occurrence_type: input.occurrenceType,
      starts_on: input.startsOn,
      ends_on: input.endsOn,
      minutes_credit: input.minutesCredit || 0,
      reason: input.reason.trim(),
      evidence: input.evidence || {},
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('organization_id', organizationId)
    .select('*')
    .single();
  if (error) throw error;
  await supabase.rpc('record_audit_event', {
    p_organization_id: organizationId,
    p_action: 'attendance_occurrence.updated',
    p_entity_type: 'attendance_occurrence',
    p_entity_id: id,
    p_details: { employeeId: input.employeeId },
  });
  return data as AttendanceOccurrence;
}

export async function decideAttendanceOccurrence(
  id: string,
  decision: 'approved' | 'rejected',
): Promise<void> {
  const organizationId = requireActiveOrganizationId();
  const userId = await currentUserId();
  const { error } = await supabase
    .from('attendance_occurrences')
    .update({
      status: decision,
      decided_by: userId,
      decided_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('organization_id', organizationId)
    .eq('status', 'pending');
  if (error) throw error;
  await supabase.rpc('record_audit_event', {
    p_organization_id: organizationId,
    p_action: `attendance_occurrence.${decision}`,
    p_entity_type: 'attendance_occurrence',
    p_entity_id: id,
    p_details: {},
  });
}

export async function cancelAttendanceOccurrence(id: string, reason: string): Promise<void> {
  const organizationId = requireActiveOrganizationId();
  if (reason.trim().length < 10) {
    throw new Error('Informe o motivo do cancelamento com pelo menos 10 caracteres.');
  }
  const { data: current, error: currentError } = await supabase
    .from('attendance_occurrences')
    .select('evidence')
    .eq('id', id)
    .eq('organization_id', organizationId)
    .single();
  if (currentError) throw currentError;
  const evidence = {
    ...((current.evidence && typeof current.evidence === 'object'
      && !Array.isArray(current.evidence)) ? current.evidence : {}),
    cancellationReason: reason.trim(),
    cancelledAt: new Date().toISOString(),
  };
  const { error } = await supabase
    .from('attendance_occurrences')
    .update({
      status: 'cancelled',
      evidence,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('organization_id', organizationId);
  if (error) throw error;
  await supabase.rpc('record_audit_event', {
    p_organization_id: organizationId,
    p_action: 'attendance_occurrence.cancelled',
    p_entity_type: 'attendance_occurrence',
    p_entity_id: id,
    p_details: { reason: reason.trim() },
  });
}

