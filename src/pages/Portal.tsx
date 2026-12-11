import React from 'react';
import { Outlet, NavLink, useNavigate, Navigate } from 'react-router-dom';
import { usePortal } from '@/contexts/PortalContext';
import {
  LayoutDashboard,
  User,
  CalendarDays,
  FileText,
  Palmtree,
  LogOut,
  Menu,
  X,
  Briefcase,
} from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';

const navItems = [
  { to: '/portal/dashboard', icon: LayoutDashboard, label: 'Início' },
  { to: '/portal/dados', icon: User, label: 'Meus Dados' },
  { to: '/portal/cartao-ponto', icon: CalendarDays, label: 'Cartão Ponto' },
  { to: '/portal/documentos', icon: FileText, label: 'Documentos' },
  { to: '/portal/consentimento', icon: User, label: 'Consentimento biométrico' },
  { to: '/portal/ferias', icon: Palmtree, label: 'Férias' },
  { to: '/portal/afastamentos', icon: Briefcase, label: 'Afastamentos' },
];

export default function Portal() {
  const { employee, isAuthenticated, logout } = usePortal();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = React.useState(false);

  if (!isAuthenticated || !employee) {
    return <Navigate to="/portal" replace />;
  }

  const handleLogout = () => {
    void logout().catch(() => {});
    navigate('/portal');
  };

  const initials = employee.nome
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0])
    .join('')
    .toUpperCase();

  return (
    <div className="min-h-screen bg-[hsl(220,25%,10%)] text-white flex">
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/60 z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-50 w-64 bg-[hsl(220,25%,13%)] border-r border-[hsl(215,20%,20%)] flex flex-col transition-transform lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Employee header */}
        <div className="p-5 border-b border-[hsl(215,20%,20%)]">
          <div className="flex items-center gap-3">
            <Avatar className="h-11 w-11 ring-2 ring-[hsl(200,98%,39%,0.4)]">
              <AvatarImage src={employee.foto_base64 || undefined} />
              <AvatarFallback className="bg-[hsl(200,98%,39%)] text-white text-sm font-bold">
                {initials}
              </AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold truncate">{employee.nome}</p>
              <p className="text-xs text-[hsl(215,20%,55%)] truncate">{employee.empresa_nome}</p>
            </div>
          </div>
        </div>

        {/* Nav */}
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
                  isActive
                    ? 'bg-[hsl(200,98%,39%,0.15)] text-[hsl(198,93%,65%)]'
                    : 'text-[hsl(215,20%,60%)] hover:text-white hover:bg-[hsl(215,20%,18%)]'
                }`
              }
            >
              <item.icon className="w-5 h-5 shrink-0" />
              {item.label}
            </NavLink>
          ))}
        </nav>

        {/* Logout */}
        <div className="p-3 border-t border-[hsl(215,20%,20%)]">
          <button
            onClick={handleLogout}
            className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-[hsl(0,72%,60%)] hover:bg-[hsl(0,72%,50%,0.1)] w-full transition-colors"
          >
            <LogOut className="w-5 h-5" />
            Sair
          </button>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col min-h-screen">
        {/* Top bar - mobile */}
        <header className="lg:hidden flex items-center gap-3 px-4 py-3 border-b border-[hsl(215,20%,20%)] bg-[hsl(220,25%,13%)]">
          <Button
            variant="ghost"
            size="icon"
            className="text-white hover:bg-[hsl(215,20%,20%)]"
            onClick={() => setSidebarOpen(!sidebarOpen)}
          >
            {sidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </Button>
          <span className="font-semibold text-sm">Portal do Funcionário</span>
        </header>

        {/* Content */}
        <main className="flex-1 p-4 lg:p-8 overflow-y-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
