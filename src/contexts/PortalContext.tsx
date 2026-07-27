import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { getCommercialPlanState, getFeatureAccessMessage, isFeatureEnabled } from '@/lib/commercial';

export interface PortalEmployee {
  id: string;
  nome: string;
  cpf: string;
  matricula: string;
  numero_identificador: string;
  foto_base64?: string;
  empresa_id: string;
  empresa_nome: string;
  funcao?: string;
  departamento?: string;
  portal_nivel: string;
}

interface PortalContextType {
  employee: PortalEmployee | null;
  isAuthenticated: boolean;
  login: (identificador: string, senha?: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => void;
  portalFetch: (action: string, data?: Record<string, unknown>) => Promise<unknown>;
}

const PortalContext = createContext<PortalContextType | null>(null);

export function usePortal() {
  const ctx = useContext(PortalContext);
  if (!ctx) throw new Error('usePortal must be used within PortalProvider');
  return ctx;
}

const PORTAL_KEY = 'portal_employee';
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;

export function PortalProvider({ children }: { children: React.ReactNode }) {
  const [employee, setEmployee] = useState<PortalEmployee | null>(() => {
    try {
      const stored = sessionStorage.getItem(PORTAL_KEY);
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (employee) {
      sessionStorage.setItem(PORTAL_KEY, JSON.stringify(employee));
    } else {
      sessionStorage.removeItem(PORTAL_KEY);
    }
  }, [employee]);

  const portalFetch = useCallback(async (action: string, data: Record<string, unknown> = {}) => {
    const planState = getCommercialPlanState();
    if (action !== 'login' && !isFeatureEnabled(planState, 'portal')) {
      throw new Error(getFeatureAccessMessage('portal'));
    }
    if (action === 'cartao-ponto' || action === 'assinaturas' || action === 'afastamentos' || action === 'documentos' || action === 'confirmar-recebimento') {
      const employeeId = typeof data.employee_id === 'string' ? data.employee_id : '';
      if (!employeeId) {
        throw new Error('Identificação do funcionário obrigatória.');
      }
    }

    const res = await fetch(`${SUPABASE_URL}/functions/v1/employee-portal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, ...data }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Erro de rede' }));
      throw new Error(err.error || 'Erro ao comunicar com o servidor');
    }
    return res.json();
  }, []);

  const login = useCallback(async (identificador: string, senha?: string) => {
    const planState = getCommercialPlanState();
    if (!isFeatureEnabled(planState, 'portal')) {
      return { success: false, error: getFeatureAccessMessage('portal') };
    }

    try {
      const result = await portalFetch('login', { identificador, senha: senha || identificador });
      if (result.success && result.employee) {
        setEmployee(result.employee);
        return { success: true };
      }
      return { success: false, error: result.error || 'Erro desconhecido' };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Erro desconhecido';
      return { success: false, error: message };
    }
  }, [portalFetch]);

  const logout = useCallback(() => {
    setEmployee(null);
    sessionStorage.removeItem(PORTAL_KEY);
  }, []);

  return (
    <PortalContext.Provider value={{ employee, isAuthenticated: !!employee, login, logout, portalFetch }}>
      {children}
    </PortalContext.Provider>
  );
}
