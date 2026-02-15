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
      <div className="flex items-center h-14 px-4 border-b border-sidebar-border">
        <Link to="/" className="flex items-center gap-3">
          {config.logo ? (
            <img src={config.logo} alt="Logo" className="w-8 h-8 rounded object-contain" />
          ) : (
            <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center">
              <Clock className="w-5 h-5 text-primary-foreground" />
            </div>
          )}
          {!collapsed && (
            <div className="flex flex-col">
              <span className="font-semibold text-white text-[13px]">{config.systemTitle}</span>
              <span className="text-[9px] text-white/50 uppercase tracking-wider">REP-P Digital</span>
            </div>
          )}
        </Link>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto py-3 scrollbar-thin">
        <ul className="space-y-0.5 px-2">
          {menuItems.map((item) => (
            <li key={item.title}>
              {item.children ? (
                <Collapsible open={openMenus.includes(item.title)} onOpenChange={() => toggleMenu(item.title)}>
                  <CollapsibleTrigger className={cn(
                    "flex items-center w-full gap-3 px-3 py-2 text-[13px] font-normal rounded-md transition-colors",
                    "hover:bg-white/5",
                    isParentActive(item.children)
                      ? "text-primary font-medium"
                      : "text-white/70"
                  )}>
                    <item.icon className="w-4 h-4 flex-shrink-0" />
                    {!collapsed && (
                      <>
                        <span className="flex-1 text-left">{item.title}</span>
                        <ChevronDown className={cn(
                          "w-4 h-4 text-white/40 transition-transform duration-200",
                          openMenus.includes(item.title) && "rotate-180"
                        )} />
                      </>
                    )}
                  </CollapsibleTrigger>
                  {!collapsed && (
                    <CollapsibleContent className="mt-0.5 ml-3 pl-3 border-l border-white/10">
                      {item.children.map((child) => (
                        <Link
                          key={child.href}
                          to={child.href}
                          className={cn(
                            "flex items-center gap-2 px-3 py-1.5 text-[13px] rounded-md transition-colors",
                            "hover:bg-white/5",
                            isActive(child.href)
                              ? "text-primary font-medium bg-primary/10"
                              : "text-white/60"
                          )}
                        >
                          <ChevronRight className={cn(
                            "w-3 h-3 flex-shrink-0",
                            isActive(child.href) ? "text-primary" : "text-white/30"
                          )} />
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
                    "relative flex items-center gap-3 px-3 py-2 text-[13px] font-normal rounded-md transition-colors",
                    "hover:bg-white/5",
                    isActive(item.href || '')
                      ? "text-primary font-medium bg-primary/10"
                      : "text-white/70"
                  )}
                >
                  {isActive(item.href || '') && (
                    <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-r-full bg-primary" />
                  )}
                  <item.icon className="w-4 h-4 flex-shrink-0" />
                  {!collapsed && <span>{item.title}</span>}
                </Link>
              )}
            </li>
          ))}
        </ul>
      </nav>

      {/* Footer */}
      <div className="border-t border-sidebar-border p-2">
        <Link to="/ajuda" className="flex items-center gap-3 px-3 py-2 text-[13px] text-white/60 hover:bg-white/5 rounded-md transition-colors">
          <HelpCircle className="w-4 h-4" />
          {!collapsed && <span>Ajuda</span>}
        </Link>
        <button onClick={handleSignOut} className="flex items-center gap-3 px-3 py-2 text-[13px] w-full hover:bg-white/5 rounded-md transition-colors text-red-400">
          <LogOut className="w-4 h-4" />
          {!collapsed && <span>Sair</span>}
        </button>
        {!collapsed && (
          <p className="text-[10px] text-white/30 px-3 pt-1">v2.0 • Lovable Cloud</p>
        )}
      </div>
    </aside>
  );
}

export default AppSidebar;
