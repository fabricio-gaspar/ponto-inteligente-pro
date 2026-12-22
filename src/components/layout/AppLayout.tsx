import React, { useEffect, useState } from 'react';
import { AppSidebar } from './AppSidebar';
import { AppHeader } from './AppHeader';
import { useApplyAppearance } from '@/hooks/useAppearanceConfig';
import { useSystemConfig } from '@/hooks/useSystemConfig';
import { useTenantBranding } from '@/hooks/useTenantBranding';
import { useOrganization } from '@/contexts/OrganizationContext';
import { companyDisplayName } from '@/services/displayBrand';
import { Sheet, SheetContent, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { useLocation } from 'react-router-dom';
import { CompanySettingsNavigation } from './CompanySettingsNavigation';
import { isCompanySettingsPath } from './settingsDestinations';

interface AppLayoutProps {
  children: React.ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
  const { pathname } = useLocation();
  useApplyAppearance();
  const { activeOrganization } = useOrganization();
  const { config } = useSystemConfig();
  const { branding } = useTenantBranding(activeOrganization?.slug ?? null);
  const brandName = companyDisplayName(config.systemTitle, branding?.name, activeOrganization?.nome);
  const brandLogo = config.logo || branding?.logo || null;
  useEffect(() => { document.title = `${brandName} | WF Ponto`; }, [brandName]);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  return (
    <div className="manager-shell flex h-dvh w-full overflow-hidden bg-background">
      {/* The desktop menu remains visible; smaller screens use the accessible drawer below. */}
      <div className="hidden w-64 shrink-0 lg:block">
        <AppSidebar brandName={brandName} brandLogo={brandLogo} />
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
        
        {/* Page Content */}
        <main className="manager-content flex-1 overflow-auto p-4 lg:p-6">
          {isCompanySettingsPath(pathname) && <CompanySettingsNavigation />}
          {children}
        </main>
      </div>
    </div>
  );
}

export default AppLayout;
