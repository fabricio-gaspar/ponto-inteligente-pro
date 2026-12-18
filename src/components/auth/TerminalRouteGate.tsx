import React, { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { isTerminalMode } from '@/services/terminalMode';

/** A paired device has no administrative navigation in its normal UI. */
export function TerminalRouteGate({children}:{children:React.ReactNode}) {
  const location=useLocation();const [terminal,setTerminal]=useState(isTerminalMode);
  useEffect(()=>{const update=()=>setTerminal(isTerminalMode());window.addEventListener('ponto:terminal-mode-changed',update);window.addEventListener('storage',update);return()=>{window.removeEventListener('ponto:terminal-mode-changed',update);window.removeEventListener('storage',update);};},[]);
  const isKioskPath = location.pathname === '/terminal' || /^\/quiosque\/[a-z0-9-]+$/.test(location.pathname);
  if(terminal&&!isKioskPath)return <Navigate to="/terminal" replace/>;
  return <>{children}</>;
}
