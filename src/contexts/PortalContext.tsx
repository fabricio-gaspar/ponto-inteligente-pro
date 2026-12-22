import { shouldClearPortalSession } from '../../supabase/functions/_shared/employee-confirmation';
import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { browserApiUrl } from '@/services/tenantHostname';
export interface PortalEmployee {
  id: string;
  nome: string;
  cpf?: string;
  matricula: string;
  numero_identificador: string;
  foto_base64?: string;
  empresa_id: string;
  empresa_nome: string;
  funcao?: string;
  departamento?: string;
  portal_nivel: string;
  must_change_password?: boolean;
}

interface PortalContextType {
  employee: PortalEmployee | null;
  isAuthenticated: boolean;
  login: (organizationSlug: string, identificador: string, senha: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  portalFetch: <T = unknown>(
    action: string,
    data?: Record<string, unknown>,
  ) => Promise<T>;
  markPasswordChanged: () => void;
  downloadDocument: (id: string, filename: string) => Promise<void>;
}

const PortalContext = createContext<PortalContextType | null>(null);

export function usePortal() {
  const ctx = useContext(PortalContext);
  if (!ctx) throw new Error('usePortal must be used within PortalProvider');
  return ctx;
}

const PORTAL_KEY = 'portal_session';
const SUPABASE_URL = browserApiUrl(import.meta.env.VITE_SUPABASE_URL);

export function PortalProvider({ children }: { children: React.ReactNode }) {
  const [portalSession, setPortalSession] = useState<{
    employee: PortalEmployee;
    token: string;
    expiresAt: string;
  } | null>(() => {
    try {
      const stored = sessionStorage.getItem(PORTAL_KEY);
      if (!stored) return null;
      const parsed = JSON.parse(stored);
      return parsed?.token && new Date(parsed.expiresAt).getTime() > Date.now()
        ? parsed
        : null;
    } catch {
      return null;
    }
  });
  const employee = portalSession?.employee || null;

  useEffect(() => {
    if (portalSession) {
      sessionStorage.setItem(PORTAL_KEY, JSON.stringify(portalSession));
    } else {
      sessionStorage.removeItem(PORTAL_KEY);
    }
  }, [portalSession]);

  const portalFetch = useCallback(async <T,>(
    action: string,
    data: Record<string, unknown> = {},
  ): Promise<T> => {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/employee-portal`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(portalSession?.token
          ? { 'x-portal-token': portalSession.token }
          : {}),
      },
      body: JSON.stringify({ action, ...data }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Erro de rede', code: '' }));
      if (shouldClearPortalSession(res.status, err.code, action)) { setPortalSession(null); sessionStorage.removeItem(PORTAL_KEY); }
      throw new Error(err.error || 'Erro ao comunicar com o servidor');
    }
    if (action !== "login" && sessionStorage.getItem(PORTAL_KEY) === null) throw new Error("Sessão encerrada.");
    return res.json() as Promise<T>;
  }, [portalSession?.token]);

  const login = useCallback(async (
    organizationSlug: string,
    identificador: string,
    senha: string,
  ) => {
    try {
      const result = await portalFetch<{
        success: boolean;
        error?: string;
        employee?: PortalEmployee;
        token?: string;
        expiresAt?: string;
      }>('login', {
        organizationSlug,
        identificador,
        senha,
      });
      if (result.success && result.employee && result.token && result.expiresAt) {
        setPortalSession({
          employee: result.employee,
          token: result.token,
          expiresAt: result.expiresAt,
        });
        return { success: true };
      }
      return { success: false, error: result.error || 'Erro desconhecido' };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Erro desconhecido';
      return { success: false, error: message };
    }
  }, [portalFetch]);

  const logout = useCallback(async () => {
    setPortalSession(null);
    sessionStorage.removeItem(PORTAL_KEY);
    try {
      if (portalSession?.token) await portalFetch('logout');
    } finally {
      setPortalSession(null);
    }
    sessionStorage.removeItem(PORTAL_KEY);
  }, [portalFetch, portalSession?.token]);

  const downloadDocument = useCallback(async (id: string, filename: string) => {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/employee-portal`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-portal-token': portalSession?.token || '' },
      body: JSON.stringify({ action: 'baixar-documento', doc_id: id }),
    });
    if (!res.ok) { if ([401,403].includes(res.status)) { setPortalSession(null); sessionStorage.removeItem(PORTAL_KEY); } throw new Error((await res.json()).error || 'Arquivo não disponível.'); }
    if (!sessionStorage.getItem(PORTAL_KEY)) throw new Error('Sessão encerrada.');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }, [portalSession?.token]);

  useEffect(() => {
    if (!portalSession) return;
    const verify = () => { void portalFetch('me').catch(() => {}); };
    const expires = setTimeout(() => { setPortalSession(null); sessionStorage.removeItem(PORTAL_KEY); }, Math.max(0, Date.parse(portalSession.expiresAt) - Date.now()));
    window.addEventListener('focus', verify);
    const timer = setInterval(verify, 15000);
    verify();
    return () => { clearTimeout(expires); clearInterval(timer); window.removeEventListener('focus', verify); };
  }, [portalSession, portalFetch]);

  const markPasswordChanged = useCallback(() => {
    setPortalSession((current) => current
      ? {
        ...current,
        employee: { ...current.employee, must_change_password: false },
      }
      : current);
  }, []);

  return (
    <PortalContext.Provider value={{
      employee,
      isAuthenticated: !!employee,
      login,
      logout,
      portalFetch,
      markPasswordChanged,
      downloadDocument,
    }}>
      {children}
    </PortalContext.Provider>
  );
}
