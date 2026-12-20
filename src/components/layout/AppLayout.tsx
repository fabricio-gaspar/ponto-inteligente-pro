import React, { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { AppSidebar } from './AppSidebar';
import { AppHeader } from './AppHeader';
import { PanelLeftClose, PanelLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useApplyAppearance } from '@/hooks/useAppearanceConfig';
import { useSystemConfig } from '@/hooks/useSystemConfig';
import { useTenantBranding } from '@/hooks/useTenantBranding';
import { useOrganization } from '@/contexts/OrganizationContext';
import { companyDisplayName } from '@/services/displayBrand';
import { Sheet, SheetContent, SheetTitle, SheetDescription } from '@/components/ui/sheet';

interface AppLayoutProps {
  children: React.ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
  useApplyAppearance();
  const { activeOrganization } = useOrganization();
  const { config } = useSystemConfig();
  const { branding } = useTenantBranding(activeOrganization?.slug ?? null);
  const brandName = companyDisplayName(config.systemTitle, branding?.name, activeOrganization?.nome);
  const brandLogo = config.logo || branding?.logo || null;
  useEffect(() => { document.title = `${brandName} | WF Ponto`; }, [brandName]);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  return (
    <div className="manager-shell flex h-dvh w-full overflow-hidden bg-background">
      {/* Sidebar - Desktop */}
      <div className={cn(
        "hidden shrink-0 lg:block transition-all duration-300",
        sidebarCollapsed ? "w-16" : "w-64"
      )}>
        <AppSidebar collapsed={sidebarCollapsed} onToggle={() => setSidebarCollapsed(false)} brandName={brandName} brandLogo={brandLogo} />
      </div>

      <Sheet open={mobileSidebarOpen} onOpenChange={setMobileSidebarOpen}>
        <SheetContent side="left" className="manager-mobile-sheet w-72 max-w-[90vw] p-0"
          onCloseAutoFocus={event => {
            event.preventDefault();
            document.getElementById('workspace-menu-button')?.focus();
          }}>
          <SheetTitle className="sr-only">Menu da empresa</SheetTitle>
          <SheetDescription className="sr-only">Navegue pelas áreas de gestão da empresa.</SheetDescription>
          <div onClick={event => {
            if ((event.target as HTMLElement).closest('a')) setMobileSidebarOpen(false);
          }}>
            <AppSidebar brandName={brandName} brandLogo={brandLogo} />
          </div>
        </SheetContent>
      </Sheet>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <AppHeader brandName={brandName}
          onMenuToggle={() => setMobileSidebarOpen(!mobileSidebarOpen)}
        />
        
        {/* Toggle sidebar button - Desktop */}
        <Button
          variant="ghost"
          size="icon"
          aria-label={sidebarCollapsed ? 'Expandir menu' : 'Recolher menu'}
          aria-expanded={!sidebarCollapsed}
          onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
          className="hidden lg:flex absolute left-[var(--sidebar-width)] top-20 z-30 h-6 w-6 rounded-full border bg-background shadow-sm"
          style={{ 
            '--sidebar-width': sidebarCollapsed ? '52px' : '252px' 
          } as React.CSSProperties}
        >
          {sidebarCollapsed ? (
            <PanelLeft className="h-3 w-3" />
          ) : (
            <PanelLeftClose className="h-3 w-3" />
          )}
        </Button>

        {/* Page Content */}
        <main className="manager-content flex-1 overflow-auto p-4 lg:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}

export default AppLayout;
