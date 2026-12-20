import React, { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { isTerminalMode } from '@/services/terminalMode';
import { resolvePontoHost } from '@/services/tenantHostname';

/** A paired device has no administrative navigation in its normal UI. */
export function TerminalRouteGate({children}:{children:React.ReactNode}) {
  const location=useLocation();const [terminal,setTerminal]=useState(isTerminalMode);
  useEffect(()=>{const update=()=>setTerminal(isTerminalMode());window.addEventListener('ponto:terminal-mode-changed',update);window.addEventListener('storage',update);return()=>{window.removeEventListener('ponto:terminal-mode-changed',update);window.removeEventListener('storage',update);};},[]);
  const isKioskPath = location.pathname === '/terminal' || /^\/quiosque\/[a-z0-9-]+$/.test(location.pathname);
  const siteHome = resolvePontoHost(window.location.hostname).kind === 'site' && location.pathname === '/';
  if(terminal&&!isKioskPath&&!siteHome)return <Navigate to="/terminal" replace/>;
  return <>{children}</>;
}
