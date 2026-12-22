import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { workspaceLocation } from './AppSidebar';
import { Menu, Wifi, WifiOff, User, ChevronDown, ChevronRight, LogOut, Settings, Building2, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import { useOrganization } from '@/contexts/OrganizationContext';
import { useSystemConfig } from '@/hooks/useSystemConfig';
import { OrganizationIdentifier } from './OrganizationIdentifier';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';

interface AppHeaderProps {
  onMenuToggle?: () => void;
  showMenuButton?: boolean;
  brandName?: string;
}

export function AppHeader({ onMenuToggle, showMenuButton = true, brandName }: AppHeaderProps) {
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
  const location = useLocation();
  const currentPage = workspaceLocation(location.pathname);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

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
    <header className="workspace-header">
      <div className="workspace-header__context">
        {showMenuButton && (
          <Button id="workspace-menu-button" aria-label="Abrir menu" variant="ghost" size="icon"
            onClick={onMenuToggle} className="shrink-0 lg:hidden">
            <Menu className="h-5 w-5" />
          </Button>
        )}
        <div className="workspace-header__location">
          <div className="workspace-header__crumb">
            <span>{brandName || activeOrganization?.nome || config.systemTitle}</span>
            {currentPage.section && <><ChevronRight aria-hidden="true" size={13}/><span>{currentPage.section}</span></>}
          </div>
          <strong>{currentPage.page}</strong>
        </div>
      </div>
      <div className="workspace-header__actions">
        {activeOrganizationId && <OrganizationIdentifier key={activeOrganizationId} id={activeOrganizationId} />}
        {organizations.length > 0 && activeOrganizationId && (
          <Select value={activeOrganizationId} onValueChange={switchOrganization}>
            <SelectTrigger
              aria-label="Empresa ativa"
              className="hidden xl:flex h-10 w-[210px] bg-background"
            >
              <Building2 className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
              <SelectValue placeholder="Selecione a empresa" />
            </SelectTrigger>
            <SelectContent>
              {organizations.map((organization) => (
                <SelectItem key={organization.id} value={organization.id}>
                  {organization.id === activeOrganizationId ? (brandName || organization.nome) : organization.nome}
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
            <Button variant="ghost" aria-label="Menu da conta" className="flex items-center gap-2 px-2">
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
            {organizations.length > 1 && (
              <div className="xl:hidden">
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Empresas disponíveis</DropdownMenuLabel>
                {organizations.map(organization => (
                  <DropdownMenuItem key={organization.id} onClick={() => switchOrganization(organization.id)}>
                    <span className="flex-1 truncate">{organization.nome}</span>
                    {organization.id === activeOrganizationId && <Check className="ml-2 h-4 w-4" />}
                  </DropdownMenuItem>
                ))}
              </div>
            )}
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
