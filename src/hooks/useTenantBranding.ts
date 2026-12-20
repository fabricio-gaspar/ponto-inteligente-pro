import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { resolvePontoHost } from '@/services/tenantHostname';

type Branding = { name: string; logo: string | null };

export function useTenantBranding() {
  const host = resolvePontoHost(window.location.hostname);
  const slug = host.kind === 'organization' ? host.slug : null;
  const [branding, setBranding] = useState<Branding | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    if (!slug) return;
    let cancelled = false;
    void supabase.functions.invoke('organization-branding', { body: { slug } })
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error || data?.slug !== slug || typeof data?.name !== 'string') {
          setUnavailable(true);
          return;
        }
        setBranding({ name: data.name, logo: typeof data.logo === 'string' ? data.logo : null });
      }).catch(() => { if (!cancelled) setUnavailable(true); });
    return () => { cancelled = true; };
  }, [slug]);

  return { branding, unavailable, pending: !!slug && !branding && !unavailable };
}
