import { supabase } from '@/integrations/supabase/client';
import { kioskDeviceHeaders } from './kioskDeviceService';
import { requireActiveOrganizationId } from './organizationScope';
import type { Employee } from '@/types';
export async function loadKioskDirectory(registration?: string): Promise<Employee[]> {
  const { data, error } = await supabase.functions.invoke<{ employees: Employee[] }>('kiosk-directory', {
    headers: kioskDeviceHeaders(), body: { organizationId: requireActiveOrganizationId(), registration },
  });
  if (error || !data) throw new Error('Não foi possível consultar o diretório autorizado do quiosque.');
  return data.employees;
}
