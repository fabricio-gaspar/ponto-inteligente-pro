import React, { useState } from 'react';
import { cn } from '@/lib/utils';
import { AppSidebar } from './AppSidebar';
import { AppHeader } from './AppHeader';
import { PanelLeftClose, PanelLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useApplyAppearance } from '@/hooks/useAppearanceConfig';

interface AppLayoutProps {
  children: React.ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
  useApplyAppearance();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  return (
    <div className="manager-shell flex h-screen w-full overflow-hidden bg-background">
      {/* Sidebar - Desktop */}
      <div className={cn(
        "hidden lg:block transition-all duration-300",
        sidebarCollapsed ? "w-16" : "w-64"
      )}>
        <AppSidebar collapsed={sidebarCollapsed} onToggle={() => setSidebarCollapsed(false)} />
      </div>

      {/* Mobile Sidebar Overlay */}
      {mobileSidebarOpen && (
        <div 
          className="fixed inset-0 bg-black/50 z-40 lg:hidden"
          onClick={() => setMobileSidebarOpen(false)}
        />
      )}

      {/* Mobile Sidebar */}
      <div className={cn(
        "fixed inset-y-0 left-0 z-50 w-64 transform transition-transform duration-300 lg:hidden",
        mobileSidebarOpen ? "translate-x-0" : "-translate-x-full"
      )}>
        <AppSidebar />
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <AppHeader 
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
