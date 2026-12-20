import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { safeBrandImage } from '@/services/brandImage';
import { resolvePontoHost } from '@/services/tenantHostname';
import { validTenantSlug } from '@/services/tenantLinks';

type Branding = { name: string; slug: string; logo: string | null };
type BrandingState = { slug: string | null; branding: Branding | null; unavailable: boolean };

/** The optional slug selects an organization in a shared-domain route. */
export function useTenantBranding(selectedSlug?: string | null) {
  const host = resolvePontoHost(window.location.hostname);
  const candidate = selectedSlug === undefined ? (host.kind === 'organization' ? host.slug : null) : selectedSlug;
  const slug = validTenantSlug(candidate || undefined) ? candidate : null;
  const [state, setState] = useState<BrandingState>({ slug: null, branding: null, unavailable: false });
  const matching = state.slug === slug;

  useEffect(() => {
    if (!slug) return;
    let cancelled = false;
    void supabase.functions.invoke('organization-branding', { body: { slug } })
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error || (data?.domainSlug !== slug && data?.slug !== slug) || typeof data?.name !== 'string' || !data.name.trim()) {
          setState({ slug, branding: null, unavailable: true });
          return;
        }
        setState({ slug, branding: { name: data.name.trim(), slug: data.slug, logo: safeBrandImage(data.logo) }, unavailable: false });
      }).catch(() => { if (!cancelled) setState({ slug, branding: null, unavailable: true }); });
    return () => { cancelled = true; };
  }, [slug]);

  const branding = matching ? state.branding : null;
  const unavailable = matching && state.unavailable;
  return { branding, unavailable, pending: Boolean(slug && !branding && !unavailable) };
}
