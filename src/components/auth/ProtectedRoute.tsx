import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useOrganization } from '@/contexts/OrganizationContext';
import { resolvePontoHost } from '@/services/tenantHostname';

interface ProtectedRouteProps {
  children: React.ReactNode;
  requiredRole?: 'admin' | 'gestor' | 'operador';
}

export function ProtectedRoute({ children, requiredRole }: ProtectedRouteProps) {
  if (resolvePontoHost(window.location.hostname).kind === 'master') {
    return <Navigate to="/master" replace />;
  }
  return <OrganizationProtectedRoute requiredRole={requiredRole}>{children}</OrganizationProtectedRoute>;
}

function OrganizationProtectedRoute({ children, requiredRole }: ProtectedRouteProps) {
  const { user, role, loading } = useAuth();
  const {
    activeOrganization,
    activeRole,
    loading: organizationLoading,
    error: organizationError,
  } = useOrganization();

  if (loading || organizationLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-muted-foreground">Carregando...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/auth" replace />;
  }

  if (!activeOrganization) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-6">
        <div className="max-w-lg rounded-xl border bg-card p-6 text-center shadow-sm">
          <h1 className="text-lg font-semibold">Acesso a uma empresa necessário</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {organizationError
              ? `Não foi possível carregar o vínculo: ${organizationError}`
              : 'Sua conta ainda não foi vinculada a uma organização ativa. Solicite um convite ao administrador da empresa.'}
          </p>
        </div>
      </div>
    );
  }

  if (requiredRole) {
    const roleHierarchy: Record<string, number> = { admin: 3, gestor: 2, operador: 1 };
    const organizationRoleHierarchy: Record<string, number> = {
      platform_admin: 3,
      owner: 3,
      admin: 3,
      manager: 2,
      operator: 1,
      auditor: 0,
    };
    const userLevel = activeRole
      ? organizationRoleHierarchy[activeRole] || 0
      : roleHierarchy[role || 'operador'] || 0;
    const requiredLevel = roleHierarchy[requiredRole] || 0;
    if (userLevel < requiredLevel) {
      return <Navigate to="/dashboard" replace />;
    }
  }

  return <>{children}</>;
}
