import React, { useEffect } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useOrganization } from '@/contexts/OrganizationContext';
import { useTenantBranding } from '@/hooks/useTenantBranding';
import { resolvePontoHost } from '@/services/tenantHostname';
import { validTenantSlug } from '@/services/tenantLinks';

/** Select only among organizations already authorized for the signed-in user. */
export function TenantEntry() {
  const { slug } = useParams();
  const { user, loading: authLoading } = useAuth();
  const { organizations, activeOrganizationId, switchOrganization, loading, error } = useOrganization();
  const host = resolvePontoHost(window.location.hostname);
  const { branding, pending } = useTenantBranding();
  const hostMismatch = host.kind === 'organization' && host.slug !== slug;
  const selected = validTenantSlug(slug) ? organizations.find(org => org.slug === (branding?.slug || slug)) : undefined;

  useEffect(() => {
    if (!hostMismatch && user && selected && activeOrganizationId !== selected.id) switchOrganization(selected.id);
  }, [hostMismatch, user, selected, activeOrganizationId, switchOrganization]);

  if (pending || authLoading || (user && loading)) return <main className="grid min-h-screen place-items-center" role="status">Preparando acesso...</main>;
  if (hostMismatch || !validTenantSlug(slug)) return <main className="grid min-h-screen place-items-center p-6"><p role="alert">Endereço de empresa inválido.</p></main>;
  if (!user) return <Navigate to={`/auth?empresa=${encodeURIComponent(slug)}`} replace />;
  if (!selected) return <main className="grid min-h-screen place-items-center bg-background p-6"><section className="max-w-md rounded-xl border bg-card p-8 text-center"><h1 className="text-xl font-semibold">Acesso indisponível</h1><p className="mt-3 text-sm text-muted-foreground">{error ? 'Não foi possível verificar seu acesso. Tente novamente.' : 'Sua conta não possui acesso a esta empresa. Consulte o administrador.'}</p><Link className="mt-5 inline-block underline" to="/dashboard">Voltar ao painel</Link></section></main>;
  if (activeOrganizationId !== selected.id) return <main className="grid min-h-screen place-items-center" role="status">Abrindo empresa...</main>;
  return <Navigate to="/dashboard" replace />;
}
