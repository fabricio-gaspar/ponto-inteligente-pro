import React, { useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { cn } from '@/lib/utils';
import {
  Building2, Users, Clock, LayoutDashboard, Settings, ChevronRight,
  MonitorSmartphone, Calendar, ClipboardCheck, BarChart3, HelpCircle, LogOut, UserCircle,
} from 'lucide-react';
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
  { title: 'Visão geral', items: [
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
    { title: 'Planejamento e escalas', icon: Calendar, access: 'manager', children: [
      { title: 'Planejamento de jornada', href: '/movimentacoes/planejamento-jornada' },
      { title: 'Escala mensal', href: '/movimentacoes/escala-mensal' },
    ] },
    { title: 'Ponto e ajustes', icon: ClipboardCheck, access: 'manager', children: [
      { title: 'Batidas', href: '/movimentacoes/batidas' },
      { title: 'Justificativas', href: '/movimentacoes/justificativas' },
      { title: 'Abonos', href: '/movimentacoes/abonos' },
      { title: 'Cartão de ponto', href: '/cartao-ponto' },
    ] },
  ] },
  { title: 'Análise', items: [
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
      { title: 'Jornada e dispositivos', href: '/config/rep' },
      { title: 'Biometria facial', href: '/config/biometria' },
      { title: 'Cálculo de extras', href: '/config/extras' },
      { title: 'Controle de acesso', href: '/config/usuarios' },
      { title: 'Integrações', href: '/config/integracoes' },
      { title: 'Backup e dados', href: '/config/backup' },
      { title: 'Minha assinatura', href: '/config/minha-assinatura' },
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

export function AppSidebar({ brandName, brandLogo }: AppSidebarProps) {
  const location = useLocation();
  const navigationRef = React.useRef<HTMLElement>(null);
  const navigate = useNavigate();
  const { activeRole, activeOrganization } = useOrganization();
  const kioskTarget = kioskNavigationTarget(activeOrganization?.slug, activeOrganization?.domain_slug);
  const visibleSections = useMemo(
    () => menuSections.flatMap((section) => {
      const items = section.items.filter((item) =>
        (ACCESS_LEVEL[activeRole || 'auditor'] ?? 0) >= REQUIRED_LEVEL[item.access]);
      const direct = items.filter((item) => item.href);
      const groups = items.filter((item) => item.children).map((item) => ({
        title: item.title,
        items: item.children!.map((child) => ({ ...child, icon: item.icon })),
      }));
      return [...(direct.length ? [{ title: section.title, items: direct }] : []), ...groups];
    }),
    [activeRole],
  );
  const { config } = useSystemConfig();
  const { signOut } = useAuth();

  const isActive = (href: string) => matchesRoute(location.pathname, href);
  React.useEffect(() => {
    navigationRef.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [location.pathname, activeRole]);
  const handleSignOut = async () => {
    await signOut();
    navigate('/auth', { replace: true });
  };

  return (
    <aside className="manager-sidebar flex h-dvh w-64 flex-col border-r border-sidebar-border bg-sidebar">
      {/* Logo */}
      <div className="flex items-center h-16 px-4 border-b border-sidebar-border">
        <Link to="/" aria-label="Ir para a página inicial" className="flex items-center gap-3 min-w-0">
          {(brandLogo || config.logo) ? (
            <img src={brandLogo || config.logo || undefined} alt={`Logotipo de ${brandName || config.systemTitle}`} className="h-9 w-auto max-w-[70px] rounded object-contain" />
          ) : (
            <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center flex-shrink-0">
              <Clock className="w-5 h-5 text-primary-foreground" />
            </div>
          )}
          <div className="flex flex-col min-w-0">
            <span className="font-semibold text-sidebar-foreground text-[13px] truncate">{brandName || config.systemTitle}</span>
            <span className="text-[10px] text-sidebar-foreground/60">Gestão de jornada</span>
          </div>
        </Link>
      </div>

      {/* Navigation */}
      <nav ref={navigationRef} aria-label="Navegação da empresa" className="flex-1 space-y-4 overflow-y-auto px-2 py-4 scrollbar-thin">
        {visibleSections.map((section) => (
          <section key={section.title} aria-label={section.title}>
            <h2 className="mb-1 px-3 text-[11px] font-semibold leading-4 text-sidebar-foreground/70">{section.title}</h2>
            <ul className="space-y-0.5">
              {section.items.map((item) => {
                const href = item.href!;
                return (
                  <li key={href}>
                    <Link
                      to={href === '/terminal' ? kioskTarget : href}
                      aria-current={isActive(href) ? 'page' : undefined}
                      className={cn(
                        "flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] font-medium transition-colors motion-reduce:transition-none",
                        "hover:bg-sidebar-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-foreground",
                        isActive(href) ? "bg-sidebar-accent font-semibold text-sidebar-primary" : "text-sidebar-foreground/80"
                      )}
                    >
                      <item.icon aria-hidden="true" className="h-[19px] w-[19px] flex-shrink-0" />
                      <span className="min-w-0 flex-1">{item.title}</span>
                      <ChevronRight aria-hidden="true" className="h-3.5 w-3.5 flex-shrink-0 text-sidebar-foreground/50" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </nav>

      {/* Footer */}
      <div className="border-t border-sidebar-border p-2">
        <Link to="/ajuda" className="flex items-center gap-3 px-3 py-2 text-[13px] text-sidebar-foreground/60 hover:bg-sidebar-accent rounded-md transition-colors">
          <HelpCircle className="w-[18px] h-[18px]" />
          <span>Ajuda</span>
        </Link>
        <button onClick={handleSignOut} className="flex items-center gap-3 px-3 py-2 text-[13px] w-full hover:bg-sidebar-accent rounded-md transition-colors text-red-300">
          <LogOut className="w-[18px] h-[18px]" />
          <span>Sair</span>
        </button>
        <p className="text-[10px] text-sidebar-foreground/60 px-3 pt-1">v1.0.0 • Edição Comercial</p>
      </div>
    </aside>
  );
}

export default AppSidebar;
