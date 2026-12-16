import { supabase } from '@/integrations/supabase/client';
import type { Punch, PunchType } from '@/types';
import { requireActiveOrganizationId } from '@/services/organizationScope';
import { savePunch as saveOfflinePunch } from '@/services/offlineStorage';
import { kioskDeviceHeaders } from '@/services/kioskDeviceService';

export interface SecurePunchInput {
  employeeId: string;
  type: PunchType;
  capturedAt?: string;
  latitude?: number;
  longitude?: number;
  source?: 'web' | 'kiosk' | 'offline';
  biometricSessionId?: string;
  idempotencyKey?: string;
}

interface RecordPunchResponse {
  punch: {
    punchId: string;
    organizationId: string;
    companyId: string;
    employeeId: string;
    timestamp: string;
    receivedAt: string;
    type: PunchType;
    nsr: number;
    hash: string;
  };
  receipt: {
    number: string;
    payloadHash: string;
    signature: string;
  };
}

export interface SecurePunchResult {
  punch: Punch & { nsr: number; received_at: string };
  receipt: RecordPunchResponse['receipt'];
}

export async function recordSecurePunch(
  input: SecurePunchInput,
): Promise<SecurePunchResult> {
  const organizationId = requireActiveOrganizationId();
  const idempotencyKey = input.idempotencyKey || crypto.randomUUID();
  const capturedAt = input.capturedAt || new Date().toISOString();
  const { data, error } = await supabase.functions.invoke<RecordPunchResponse>(
    'record-punch',
    {
      headers: kioskDeviceHeaders(),
      body: {
        organizationId,
        employeeId: input.employeeId,
        type: input.type,
        capturedAt,
        source: input.source || 'web',
        latitude: input.latitude,
        longitude: input.longitude,
        idempotencyKey,
        biometricSessionId: input.biometricSessionId,
      },
    },
  );
  if (error || !data?.punch) {
    let message = error?.message || 'O servidor não confirmou a batida.';
    try {
      const response = (error as { context?: Response } | null)?.context;
      const details = await response?.clone().json() as { error?: unknown } | undefined;
      if (typeof details?.error === 'string' && details.error.trim()) message = details.error;
    } catch {
      // Keep the generic error when the server response is unavailable.
    }
    throw new Error(message);
  }

  return {
    punch: {
      id: data.punch.punchId,
      organization_id: data.punch.organizationId,
      empresa_id: data.punch.companyId,
      employee_id: data.punch.employeeId,
      timestamp: data.punch.timestamp,
      type: data.punch.type,
      hash: data.punch.hash,
      synced: true,
      created_at: data.punch.receivedAt,
      received_at: data.punch.receivedAt,
      idempotency_key: idempotencyKey,
      source: input.source || 'web',
      lat: input.latitude,
      lng: input.longitude,
      nsr: data.punch.nsr,
    },
    receipt: data.receipt,
  };
}

export async function queueOfflinePunch(
  input: SecurePunchInput,
): Promise<Punch> {
  const capturedAt = input.capturedAt || new Date().toISOString();
  const idempotencyKey = input.idempotencyKey || crypto.randomUUID();
  const organizationId = requireActiveOrganizationId();
  const punch: Punch = {
    id: idempotencyKey,
    organization_id: organizationId,
    employee_id: input.employeeId,
    timestamp: capturedAt,
    type: input.type,
    hash: `pending:${idempotencyKey}`,
    synced: false,
    created_at: capturedAt,
    idempotency_key: idempotencyKey,
    source: 'offline',
    lat: input.latitude,
    lng: input.longitude,
  };
  await saveOfflinePunch(punch);
  return punch;
}

export async function cancelSecurePunch(
  punchId: string,
  reason: string,
): Promise<Punch> {
  const organizationId = requireActiveOrganizationId();
  const { data, error } = await supabase.functions.invoke<{ punch: Punch }>(
    'record-punch',
    {
      headers: kioskDeviceHeaders(),
      body: {
        action: 'cancel',
        organizationId,
        punchId,
        reason,
      },
    },
  );
  if (error || !data?.punch) {
    throw new Error(error?.message || 'O servidor não confirmou o cancelamento.');
  }
  return data.punch;
}
