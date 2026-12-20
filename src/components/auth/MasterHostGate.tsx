import React, { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { masterRedirectUrl } from '@/services/domainRouting';

/** Keep bookmarked master paths working while the panel lives on its own origin. */
export function MasterHostGate({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const destination = masterRedirectUrl(window.location.hostname, location.pathname, location.search);
  useEffect(() => { if (destination) window.location.replace(destination); }, [destination]);
  if (destination) return <main className="grid min-h-screen place-items-center p-6"><p>Redirecionando para o painel central...</p></main>;
  return <>{children}</>;
}
