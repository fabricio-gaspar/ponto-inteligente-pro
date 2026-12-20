import React, { useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { cn } from '@/lib/utils';
import {
  Building2, Users, Clock, LayoutDashboard, Settings, ChevronDown, ChevronRight,
  MonitorSmartphone, Calendar, BarChart3, HelpCircle, LogOut, UserCircle,
} from 'lucide-react';
import {
  Collapsible, CollapsibleContent, CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { useSystemConfig } from '@/hooks/useSystemConfig';
import { useAuth } from '@/contexts/AuthContext';
import { useOrganization, type OrganizationRole } from '@/contexts/OrganizationContext';
import { useNavigate } from 'react-router-dom';
import { kioskNavigationTarget } from '@/services/tenantLinks';

interface MenuItem {
  title: string;
  icon: React.ElementType;
  href?: string;
  children?: { title: string; href: string }[];
  access: 'authenticated' | 'operator' | 'manager' | 'admin';
}

interface MenuSection { title: string; items: MenuItem[] }

// The order follows setup, daily work, review and administration. Routes and
// access levels remain those enforced by the corresponding protected pages.
const menuSections: MenuSection[] = [
  { title: '', items: [
    { title: 'Página inicial', icon: LayoutDashboard, href: '/dashboard', access: 'authenticated' },
  ] },
  { title: 'Cadastro inicial', items: [
    { title: 'Empresa e estrutura', icon: Building2, access: 'manager', children: [
      { title: 'Empresas', href: '/cadastros/empresas' },
      { title: 'Estrutura operacional', href: '/cadastros/estrutura-operacional' },
      { title: 'Departamentos', href: '/cadastros/departamentos' },
      { title: 'Funções', href: '/cadastros/funcoes' },
      { title: 'Feriados', href: '/cadastros/feriados' },
    ] },
    { title: 'Pessoas e horários', icon: Users, access: 'manager', children: [
      { title: 'Horários', href: '/cadastros/horarios' },
      { title: 'Funcionários', href: '/cadastros/funcionarios' },
      { title: 'Funcionários desligados', href: '/cadastros/funcionarios-demitidos' },
    ] },
  ] },
  { title: 'Gestão da jornada', items: [
    { title: 'Ponto e jornada', icon: Calendar, access: 'manager', children: [
      { title: 'Planejamento de jornada', href: '/movimentacoes/planejamento-jornada' },
      { title: 'Escala mensal', href: '/movimentacoes/escala-mensal' },
      { title: 'Batidas', href: '/movimentacoes/batidas' },
      { title: 'Cartão de ponto', href: '/cartao-ponto' },
      { title: 'Justificativas', href: '/movimentacoes/justificativas' },
      { title: 'Abonos', href: '/movimentacoes/abonos' },
    ] },
    { title: 'Relatórios', icon: BarChart3, access: 'authenticated', children: [
      { title: 'Espelho de ponto', href: '/relatorios/espelho' },
      { title: 'Resumo mensal', href: '/relatorios/resumo' },
      { title: 'Horas extras', href: '/relatorios/extras' },
      { title: 'Auditoria de jornada', href: '/relatorios/auditoria' },
      { title: 'Resumo para escritório', href: '/relatorios/resumo-escritorio' },
    ] },
  ] },
  { title: 'Acessos', items: [
    { title: 'Quiosque', icon: MonitorSmartphone, href: '/terminal', access: 'operator' },
    { title: 'Portal do funcionário', icon: UserCircle, href: '/portal', access: 'authenticated' },
  ] },
  { title: 'Administração', items: [
    { title: 'Configurações', icon: Settings, access: 'admin', children: [
      { title: 'Geral', href: '/config/geral' },
      { title: 'Aparência', href: '/config/aparencia' },
      { title: 'Cálculo de extras', href: '/config/extras' },
      { title: 'Jornada e dispositivos', href: '/config/rep' },
      { title: 'Controle de acesso', href: '/config/usuarios' },
      { title: 'Minha assinatura', href: '/config/minha-assinatura' },
      { title: 'Backup e dados', href: '/config/backup' },
      { title: 'Integrações', href: '/config/integracoes' },
      { title: 'Biometria facial', href: '/config/biometria' },
    ] },
  ] },
];

const matchesRoute = (path: string, href: string) => path === href || path.startsWith(`${href}/`);

export function workspaceLocation(path: string): { section: string; page: string } {
  const entries = menuSections.flatMap(section => section.items.flatMap(item =>
    item.children
      ? item.children.map(child => ({ section: item.title, page: child.title, href: child.href }))
      : item.href ? [{ section: section.title, page: item.title, href: item.href }] : []
  ));
  const match = entries.filter(item => matchesRoute(path, item.href))
    .sort((a, b) => b.href.length - a.href.length)[0];
  return match ? { section: match.section, page: match.page } : { section: 'Gestão', page: 'Área de trabalho' };
}


interface AppSidebarProps {
  collapsed?: boolean;
  onToggle?: () => void;
  brandName?: string;
  brandLogo?: string | null;
}

const ACCESS_LEVEL: Record<OrganizationRole, number> = {
  auditor: 0,
  operator: 1,
  manager: 2,
  admin: 3,
  owner: 3,
  platform_admin: 3,
};

const REQUIRED_LEVEL = {
  authenticated: 0,
  operator: 1,
  manager: 2,
  admin: 3,
};

export function AppSidebar({ collapsed = false, onToggle, brandName, brandLogo }: AppSidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { activeRole, activeOrganization } = useOrganization();
  const kioskTarget = kioskNavigationTarget(activeOrganization?.slug, activeOrganization?.domain_slug);
  const visibleSections = useMemo(
    () => menuSections.map((section) => ({
      ...section,
      items: section.items.filter((item) =>
        (ACCESS_LEVEL[activeRole || 'auditor'] ?? 0) >= REQUIRED_LEVEL[item.access]),
    })).filter((section) => section.items.length > 0),
    [activeRole],
  );

  // Initialize open menus based on active route, and keep them open until manually closed
  const [openMenus, setOpenMenus] = React.useState<string[]>(() => {
    const initial: string[] = [];
    visibleSections.flatMap((section) => section.items).forEach((item) => {
      if (item.children?.some((child) => matchesRoute(location.pathname, child.href))) initial.push(item.title);
    });
    return initial;
  });

  // When route changes, ensure the parent group of the active route is open
  React.useEffect(() => {
    visibleSections.flatMap((section) => section.items).forEach((item) => {
      if (item.children?.some((child) => matchesRoute(location.pathname, child.href))) {
        setOpenMenus((prev) => (prev.includes(item.title) ? prev : [...prev, item.title]));
      }
    });
  }, [location.pathname, visibleSections]);
  const { config } = useSystemConfig();
  const { signOut } = useAuth();

  const isActive = (href: string) => matchesRoute(location.pathname, href);
  const isParentActive = (children?: { href: string }[]) =>
    children?.some(child => matchesRoute(location.pathname, child.href));

  const toggleMenu = (title: string) => {
    if (collapsed && onToggle) {
      setOpenMenus(prev => prev.includes(title) ? prev : [...prev, title]);
      onToggle();
      return;
    }
    setOpenMenus(prev =>
      prev.includes(title) ? prev.filter(m => m !== title) : [...prev, title]
    );
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/auth', { replace: true });
  };

  return (
    <aside className={cn(
      "manager-sidebar flex flex-col h-dvh bg-sidebar border-r border-sidebar-border transition-all duration-300",
      collapsed ? "w-16" : "w-64"
    )}>
      {/* Logo */}
      <div className="flex items-center h-16 px-4 border-b border-sidebar-border">
        <Link to="/" aria-label="Ir para a página inicial" className="flex items-center gap-3 min-w-0">
          {(brandLogo || config.logo) && !collapsed ? (
            <img src={brandLogo || config.logo || undefined} alt={`Logotipo de ${brandName || config.systemTitle}`} className="h-9 w-auto max-w-[70px] rounded object-contain" />
          ) : (
            <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center flex-shrink-0">
              <Clock className="w-5 h-5 text-primary-foreground" />
            </div>
          )}
          {!collapsed && <div className="flex flex-col min-w-0">
            <span className="font-semibold text-sidebar-foreground text-[13px] truncate">{brandName || config.systemTitle}</span>
            <span className="text-[10px] text-sidebar-foreground/60">Gestão de jornada</span>
          </div>}
        </Link>
      </div>

      {/* Navigation */}
      <nav aria-label="Navegação da empresa" className="flex-1 overflow-y-auto py-2 scrollbar-thin">
        {visibleSections.map((section) => (
        <div key={section.title || 'inicio'} className={cn(section.title && 'mt-3')}>
          {section.title && (collapsed
            ? <div className="mx-3 mb-2 border-t border-sidebar-border" aria-hidden="true" />
            : <p className="px-5 pb-1 text-[10px] font-semibold text-sidebar-foreground/50">{section.title}</p>)}
        <ul className="space-y-px px-2">
          {section.items.map((item) => (
            <li key={item.title}>
              {item.children ? (
                <Collapsible open={openMenus.includes(item.title)} onOpenChange={() => toggleMenu(item.title)}>
                  <CollapsibleTrigger aria-label={collapsed ? item.title : undefined} title={collapsed ? item.title : undefined} className={cn(
                    "flex items-center w-full gap-3 px-3 py-2.5 text-[13px] font-normal rounded-md transition-colors",
                    "hover:bg-sidebar-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isParentActive(item.children)
                      ? "text-sidebar-primary font-medium"
                      : "text-sidebar-foreground/70"
                  )}>
                    <item.icon className="w-[18px] h-[18px] flex-shrink-0 text-sidebar-foreground/50" />
                    {!collapsed && (
                      <>
                        <span className="flex-1 text-left">{item.title}</span>
                        <ChevronDown className={cn(
                          "w-4 h-4 text-sidebar-foreground/40 transition-transform duration-200",
                          openMenus.includes(item.title) && "rotate-180"
                        )} />
                      </>
                    )}
                  </CollapsibleTrigger>
                  {!collapsed && (
                    <CollapsibleContent className="mt-0.5">
                      {item.children.map((child) => (
                        <Link
                          key={child.href}
                          to={child.href}
                          aria-current={isActive(child.href) ? 'page' : undefined}
                          className={cn(
                            "flex items-center gap-2 pl-10 pr-3 py-2 text-[13px] rounded-md transition-colors",
                            "hover:bg-sidebar-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            isActive(child.href)
                              ? "text-sidebar-primary font-medium bg-sidebar-accent"
                              : "text-sidebar-foreground/60"
                          )}
                        >
                          <ChevronRight className={cn(
                            "w-3 h-3 flex-shrink-0",
                            isActive(child.href) ? "text-sidebar-primary" : "text-sidebar-foreground/30"
                          )} />
                          <span>{child.title}</span>
                        </Link>
                      ))}
                    </CollapsibleContent>
                  )}
                </Collapsible>
              ) : (
                <Link
                  to={item.href === '/terminal' ? kioskTarget : item.href || '/'}
                  aria-label={collapsed ? item.title : undefined}
                  aria-current={isActive(item.href || '') ? 'page' : undefined}
                  title={collapsed ? item.title : undefined}
                  className={cn(
                    "relative flex items-center gap-3 px-3 py-2.5 text-[13px] font-normal rounded-md transition-colors",
                    "hover:bg-sidebar-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isActive(item.href || '')
                      ? "text-sidebar-primary font-medium bg-sidebar-accent"
                      : "text-sidebar-foreground/70"
                  )}
                >
                  <item.icon className={cn(
                    "w-[18px] h-[18px] flex-shrink-0",
                    isActive(item.href || '') ? "text-sidebar-primary" : "text-sidebar-foreground/50"
                  )} />
                  {!collapsed && <span>{item.title}</span>}
                </Link>
              )}
            </li>
          ))}
        </ul>
        </div>
        ))}
      </nav>

      {/* Footer */}
      <div className="border-t border-sidebar-border p-2">
        <Link to="/ajuda" aria-label={collapsed ? 'Ajuda' : undefined} title={collapsed ? 'Ajuda' : undefined} className="flex items-center gap-3 px-3 py-2 text-[13px] text-sidebar-foreground/60 hover:bg-sidebar-accent rounded-md transition-colors">
          <HelpCircle className="w-[18px] h-[18px]" />
          {!collapsed && <span>Ajuda</span>}
        </Link>
        <button onClick={handleSignOut} aria-label={collapsed ? 'Sair' : undefined} title={collapsed ? 'Sair' : undefined} className="flex items-center gap-3 px-3 py-2 text-[13px] w-full hover:bg-sidebar-accent rounded-md transition-colors text-red-300">
          <LogOut className="w-[18px] h-[18px]" />
          {!collapsed && <span>Sair</span>}
        </button>
        {!collapsed && (
          <p className="text-[10px] text-sidebar-foreground/60 px-3 pt-1">v1.0.0 • Edição Comercial</p>
        )}
      </div>
    </aside>
  );
}

export default AppSidebar;
