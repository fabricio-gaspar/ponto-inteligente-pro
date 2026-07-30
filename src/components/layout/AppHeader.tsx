import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Menu, Wifi, WifiOff, User, ChevronDown, LogOut, Settings, Building2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import { useOrganization } from '@/contexts/OrganizationContext';
import { useSystemConfig } from '@/hooks/useSystemConfig';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';

interface AppHeaderProps {
  onMenuToggle?: () => void;
  showMenuButton?: boolean;
}

export function AppHeader({ onMenuToggle, showMenuButton = true }: AppHeaderProps) {
  const [currentTime, setCurrentTime] = useState(new Date());
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const { profile, role, signOut } = useAuth();
  const {
    organizations,
    activeOrganizationId,
    activeOrganization,
    activeRole,
    switchOrganization,
  } = useOrganization();
  const { config } = useSystemConfig();
  const navigate = useNavigate();

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const formatDate = (date: Date) =>
    date.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });

  const formatTime = (date: Date) =>
    date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  const roleLabels: Record<string, string> = {
    admin: 'Administrador',
    gestor: 'Gestor',
    operador: 'Operador',
    owner: 'Proprietário',
    manager: 'Gestor',
    operator: 'Operador',
    auditor: 'Auditor',
    platform_admin: 'Administrador da plataforma',
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/auth', { replace: true });
  };

  return (
    <header className="h-12 bg-card border-b border-border flex items-center justify-between px-4 sticky top-0 z-40">
      <div className="flex items-center gap-3">
        {showMenuButton && (
          <Button variant="ghost" size="icon" onClick={onMenuToggle} className="lg:hidden">
            <Menu className="h-5 w-5" />
          </Button>
        )}
        <div className="hidden sm:flex flex-col">
          <span className="text-sm font-semibold text-foreground leading-tight">{config.systemTitle}</span>
          <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Gestão de jornada</span>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <div className="font-mono text-xl font-semibold text-primary tracking-wider">
          {formatTime(currentTime)}
        </div>
      </div>

      <div className="flex items-center gap-3">
        {organizations.length > 0 && activeOrganizationId && (
          <Select value={activeOrganizationId} onValueChange={switchOrganization}>
            <SelectTrigger
              aria-label="Empresa ativa"
              className="hidden lg:flex h-8 w-[220px] bg-background"
            >
              <Building2 className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
              <SelectValue placeholder="Selecione a empresa" />
            </SelectTrigger>
            <SelectContent>
              {organizations.map((organization) => (
                <SelectItem key={organization.id} value={organization.id}>
                  {organization.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        <div className={cn(
          "flex items-center gap-1.5 px-2 py-1 rounded-full text-xs font-medium",
          isOnline ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"
        )}>
          {isOnline ? <><Wifi className="h-3.5 w-3.5" /><span className="hidden sm:inline">Online</span></> : <><WifiOff className="h-3.5 w-3.5" /><span className="hidden sm:inline">Offline</span></>}
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="flex items-center gap-2 px-2">
              <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
                <User className="h-4 w-4 text-primary" />
              </div>
              <div className="hidden md:flex flex-col items-start">
                <span className="text-sm font-medium">{profile?.nome || 'Usuário'}</span>
                <span className="text-xs text-muted-foreground">
                  {roleLabels[activeRole || role || ''] || ''}
                </span>
              </div>
              <ChevronDown className="h-4 w-4 text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel className="font-normal">
              <div className="flex flex-col space-y-1">
                <p className="text-sm font-medium">{profile?.nome || 'Usuário'}</p>
                <p className="text-xs text-muted-foreground">{profile?.email}</p>
                {activeOrganization && (
                  <p className="text-xs text-muted-foreground">{activeOrganization.nome}</p>
                )}
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => navigate('/config/geral')}>
              <Settings className="w-4 h-4 mr-2" />Configurações
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-destructive" onClick={handleSignOut}>
              <LogOut className="w-4 h-4 mr-2" />Sair
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}

export default AppHeader;
