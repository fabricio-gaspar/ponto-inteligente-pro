import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { resolvePontoHost } from '@/services/tenantHostname';
import {
  getActiveOrganizationId,
  setActiveOrganizationId,
} from '@/services/organizationScope';

export type OrganizationRole =
  | 'owner'
  | 'admin'
  | 'manager'
  | 'operator'
  | 'auditor'
  | 'platform_admin';

export interface Organization {
  id: string;
  nome: string;
  slug: string;
  domain_slug?: string | null;
  status: string;
  timezone: string;
}

interface OrganizationContextValue {
  organizations: Organization[];
  activeOrganization: Organization | null;
  activeOrganizationId: string | null;
  activeRole: OrganizationRole | null;
  isPlatformAdmin: boolean;
  canManage: boolean;
  loading: boolean;
  error: string | null;
  switchOrganization: (organizationId: string) => void;
  reloadOrganizations: () => Promise<void>;
}

const OrganizationContext = createContext<OrganizationContextValue>({
  organizations: [],
  activeOrganization: null,
  activeOrganizationId: null,
  activeRole: null,
  isPlatformAdmin: false,
  canManage: false,
  loading: true,
  error: null,
  switchOrganization: () => undefined,
  reloadOrganizations: async () => undefined,
});

export function useOrganization(): OrganizationContextValue {
  return useContext(OrganizationContext);
}

export function OrganizationProvider({ children }: { children: React.ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [roles, setRoles] = useState<Record<string, OrganizationRole>>({});
  const [activeOrganizationId, setActiveId] = useState<string | null>(null);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reloadOrganizations = useCallback(async () => {
    if (!user) {
      setOrganizations([]);
      setRoles({});
      setActiveId(null);
      setIsPlatformAdmin(false);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const [{ data: platformFlag, error: platformError }, membershipResult] =
        await Promise.all([
          supabase.rpc('is_platform_administrator'),
          supabase
            .from('organization_memberships')
            .select('organization_id, role, ativo')
            .eq('user_id', user.id)
            .eq('ativo', true),
        ]);
      if (platformError) throw platformError;
      if (membershipResult.error) throw membershipResult.error;

      const platformAdmin = platformFlag === true;
      const membershipRoles = Object.fromEntries(
        (membershipResult.data || []).map((membership) => [
          membership.organization_id,
          membership.role as OrganizationRole,
        ]),
      );
      const allowedIds = Object.keys(membershipRoles);
      if (!platformAdmin && allowedIds.length === 0) {
        setOrganizations([]);
        setRoles({});
        setActiveId(null);
        setIsPlatformAdmin(false);
        return;
      }

      // Os registros legados usam "ATIVA"; os novos usam "active".
      const ACTIVE_STATUSES = ['active', 'ACTIVE', 'ativa', 'ATIVA'];
      let query = supabase
        .from('organizations')
        .select('id, nome, slug, domain_slug, status, timezone')
        .in('status', ACTIVE_STATUSES)
        .order('nome');
      if (!platformAdmin) query = query.in('id', allowedIds);
      const host = resolvePontoHost(window.location.hostname);
      if (host.kind === 'organization') query = query.or(`slug.eq.${host.slug},domain_slug.eq.${host.slug}`);

      const { data, error: organizationsError } = await query;
      if (organizationsError) throw organizationsError;
      // domain_slug was added after the generated database types.
      const available = (data || []) as unknown as Organization[];
      const persisted = getActiveOrganizationId(user.id);
      const nextActive = available.some(({ id }) => id === persisted)
        ? persisted
        : available[0]?.id || null;

      setOrganizations(available);
      setRoles(membershipRoles);
      setIsPlatformAdmin(platformAdmin);
      setActiveId(nextActive);
      setActiveOrganizationId(nextActive, user.id);
    } catch (cause) {
      setError(cause instanceof Error
        ? cause.message
        : 'Não foi possível carregar as organizações.');
      setOrganizations([]);
      setRoles({});
      setActiveId(null);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!authLoading) void reloadOrganizations();
  }, [authLoading, reloadOrganizations]);

  const switchOrganization = useCallback((organizationId: string) => {
    if (!organizations.some(({ id }) => id === organizationId)) {
      throw new Error('Organização indisponível para este usuário.');
    }
    setActiveId(organizationId);
    setActiveOrganizationId(organizationId, user?.id);
  }, [organizations, user?.id]);

  const value = useMemo<OrganizationContextValue>(() => {
    const activeOrganization = organizations.find(
      ({ id }) => id === activeOrganizationId,
    ) || null;
    const activeRole = isPlatformAdmin
      ? 'platform_admin'
      : activeOrganizationId
        ? roles[activeOrganizationId] || null
        : null;

    return {
      organizations,
      activeOrganization,
      activeOrganizationId,
      activeRole,
      isPlatformAdmin,
      canManage: ['platform_admin', 'owner', 'admin', 'manager'].includes(
        activeRole || '',
      ),
      loading,
      error,
      switchOrganization,
      reloadOrganizations,
    };
  }, [
    activeOrganizationId,
    error,
    isPlatformAdmin,
    loading,
    organizations,
    reloadOrganizations,
    roles,
    switchOrganization,
  ]);

  return (
    <OrganizationContext.Provider value={value}>
      {children}
    </OrganizationContext.Provider>
  );
}
