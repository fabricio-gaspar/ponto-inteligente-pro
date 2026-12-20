import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { terminalApiUrl } from './tenantHostname';

// The terminal never loads the administrative user's persisted session.
export const terminalClient = createClient<Database>(
  terminalApiUrl(window.location.hostname, window.location.origin, import.meta.env.VITE_SUPABASE_URL),
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } },
);
export interface BiometricScope {
  organizationId: string;
  client: typeof terminalClient;
}
