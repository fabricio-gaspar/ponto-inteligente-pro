import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { cn } from '@/lib/utils';
import {
  Building2, Users, Clock, LayoutDashboard, Settings, ChevronDown, ChevronRight,
  MonitorSmartphone, Calendar, BarChart3, HelpCircle, LogOut, UserX,
} from 'lucide-react';
import {
  Collapsible, CollapsibleContent, CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { useSystemConfig } from '@/hooks/useSystemConfig';
import { useAuth } from '@/contexts/AuthContext';
import { useNavigate } from 'react-router-dom';

interface MenuItem {
  title: string;
  icon: React.ElementType;
  href?: string;
  children?: { title: string; href: string }[];
}

const menuItems: MenuItem[] = [
  { title: 'Página Inicial', icon: LayoutDashboard, href: '/dashboard' },
  { title: 'Quiosque', icon: MonitorSmartphone, href: '/kiosk' },
  {
    title: 'Cadastros', icon: Building2,
    children: [
      { title: 'Empresas', href: '/cadastros/empresas' },
      { title: 'Funcionários', href: '/cadastros/funcionarios' },
      { title: 'Func. Demitidos', href: '/cadastros/funcionarios-demitidos' },
      { title: 'Horários', href: '/cadastros/horarios' },
      { title: 'Departamentos', href: '/cadastros/departamentos' },
      { title: 'Funções', href: '/cadastros/funcoes' },
      { title: 'Feriados', href: '/cadastros/feriados' },
    ]
  },
  {
    title: 'Movimentações', icon: Clock,
    children: [
      { title: 'Justificativas', href: '/movimentacoes/justificativas' },
      { title: 'Abonos', href: '/movimentacoes/abonos' },
      { title: 'Escala Mensal', href: '/movimentacoes/escala-mensal' },
    ]
  },
  { title: 'Cartão Ponto', icon: Calendar, href: '/cartao-ponto' },
  {
    title: 'Relatórios', icon: BarChart3,
    children: [
      { title: 'Espelho de Ponto', href: '/relatorios/espelho' },
      { title: 'Resumo Mensal', href: '/relatorios/resumo' },
      { title: 'Horas Extras', href: '/relatorios/extras' },
      { title: 'Auditoria IA', href: '/relatorios/auditoria' },
      { title: 'Resumo Escritório', href: '/relatorios/resumo-escritorio' },
    ]
  },
  {
    title: 'Configurações', icon: Settings,
    children: [
      { title: 'Geral', href: '/config/geral' },
      { title: 'Aparência', href: '/config/aparencia' },
      { title: 'Cálculo de Extras', href: '/config/extras' },
      { title: 'REP-P', href: '/config/rep' },
      { title: 'Controle de Acesso', href: '/config/usuarios' },
      { title: 'Backup e Dados', href: '/config/backup' },
      { title: 'Integrações', href: '/config/integracoes' },
    ]
  },
];

interface AppSidebarProps {
  collapsed?: boolean;
  onToggle?: () => void;
}

export function AppSidebar({ collapsed = false }: AppSidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const [openMenus, setOpenMenus] = React.useState<string[]>(['Cadastros']);
  const { config } = useSystemConfig();
  const { signOut } = useAuth();

  const isActive = (href: string) => location.pathname === href;
  const isParentActive = (children?: { href: string }[]) =>
    children?.some(child => location.pathname.startsWith(child.href));

  const toggleMenu = (title: string) => {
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
      "flex flex-col h-screen bg-sidebar text-sidebar-foreground border-r border-sidebar-border transition-all duration-300",
      collapsed ? "w-16" : "w-64"
    )}>
      {/* Logo */}
      <div className="flex items-center h-12 px-4 border-b border-sidebar-border">
        <Link to="/" className="flex items-center gap-3">
          {config.logo ? (
            <img src={config.logo} alt="Logo" className="w-8 h-8 rounded object-contain" />
          ) : (
            <div className="w-8 h-8 rounded bg-primary flex items-center justify-center">
              <Clock className="w-5 h-5 text-primary-foreground" />
            </div>
          )}
          {!collapsed && (
            <div className="flex flex-col">
              <span className="font-semibold text-foreground text-[13px]">{config.systemTitle}</span>
              <span className="text-[9px] text-muted-foreground uppercase tracking-wider">REP-P Digital</span>
            </div>
          )}
        </Link>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto py-2 scrollbar-thin">
        <ul>
          {menuItems.map((item) => (
            <li key={item.title}>
              {item.children ? (
                <Collapsible open={openMenus.includes(item.title)} onOpenChange={() => toggleMenu(item.title)}>
                  <CollapsibleTrigger className={cn(
                    "flex items-center w-full gap-3 px-4 py-[7px] text-[13px] font-normal transition-colors border-b border-sidebar-border",
                    "hover:bg-sidebar-accent",
                    isParentActive(item.children) && "text-primary font-medium"
                  )}>
                    <item.icon className="w-4 h-4 flex-shrink-0 text-muted-foreground" />
                    {!collapsed && (
                      <>
                        <span className="flex-1 text-left text-sidebar-foreground">{item.title}</span>
                        <ChevronDown className={cn(
                          "w-4 h-4 text-muted-foreground transition-transform",
                          openMenus.includes(item.title) && "rotate-180"
                        )} />
                      </>
                    )}
                  </CollapsibleTrigger>
                  {!collapsed && (
                    <CollapsibleContent className="border-b border-sidebar-border bg-sidebar-accent/40">
                      {item.children.map((child) => (
                        <Link
                          key={child.href}
                          to={child.href}
                          className={cn(
                            "flex items-center gap-2 pl-10 pr-4 py-[6px] text-[13px] transition-colors",
                            "hover:bg-sidebar-accent",
                            isActive(child.href)
                              ? "text-foreground font-semibold"
                              : "text-sidebar-foreground"
                          )}
                        >
                          <ChevronRight className="w-3 h-3 flex-shrink-0" />
                          <span>{child.title}</span>
                        </Link>
                      ))}
                    </CollapsibleContent>
                  )}
                </Collapsible>
              ) : (
                <Link
                  to={item.href || '/'}
                  className={cn(
                    "flex items-center gap-3 px-4 py-[7px] text-[13px] font-normal transition-colors border-b border-sidebar-border",
                    "hover:bg-sidebar-accent",
                    isActive(item.href || '')
                      ? "text-primary font-medium bg-sidebar-accent"
                      : "text-sidebar-foreground"
                  )}
                >
                  <item.icon className="w-4 h-4 flex-shrink-0 text-muted-foreground" />
                  {!collapsed && <span>{item.title}</span>}
                  {!collapsed && isActive(item.href || '') && (
                    <span className="ml-auto w-2 h-2 rounded-full bg-primary" />
                  )}
                </Link>
              )}
            </li>
          ))}
        </ul>
      </nav>

      {/* Footer */}
      <div className="border-t border-sidebar-border p-2">
        <Link to="/ajuda" className="flex items-center gap-3 px-4 py-[7px] text-[13px] text-sidebar-foreground hover:bg-sidebar-accent transition-colors">
          <HelpCircle className="w-4 h-4 text-muted-foreground" />
          {!collapsed && <span>Ajuda</span>}
        </Link>
        <button onClick={handleSignOut} className="flex items-center gap-3 px-4 py-[7px] text-[13px] w-full hover:bg-sidebar-accent transition-colors text-destructive">
          <LogOut className="w-4 h-4" />
          {!collapsed && <span>Sair</span>}
        </button>
        {!collapsed && (
          <p className="text-[10px] text-muted-foreground/60 px-4 pt-1">v2.0 • Lovable Cloud</p>
        )}
      </div>
    </aside>
  );
}

export default AppSidebar;
