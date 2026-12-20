import { CommercialGate } from "@/components/auth/CommercialGate";
import React, { lazy, Suspense } from "react";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HashRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "@/contexts/AuthContext";
import { OrganizationProvider } from "@/contexts/OrganizationContext";
import { PortalProvider } from "@/contexts/PortalContext";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { TerminalRouteGate } from "@/components/auth/TerminalRouteGate";
import { domainLanding } from "@/services/domainRouting";
import { TenantEntry } from "@/components/auth/TenantEntry";
import { MasterHostGate } from "@/components/auth/MasterHostGate";

const SiteHome = lazy(() => import("./pages/SiteHome"));
const Auth = lazy(() => import("./pages/Auth"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Master = lazy(() => import("./pages/master/Master"));
const MasterLogin = lazy(() => import("./pages/master/MasterLogin"));
const MinhaAssinatura = lazy(() => import("./pages/config/MinhaAssinatura"));
const Kiosk = lazy(() => import("./pages/Kiosk"));
const Terminal = lazy(() => import("./pages/Terminal"));
const PortalLogin = lazy(() => import("./pages/portal/PortalLogin"));
const Portal = lazy(() => import("./pages/Portal"));
const PortalDashboard = lazy(() => import("./pages/portal/PortalDashboard"));
const PortalDados = lazy(() => import("./pages/portal/PortalDados"));
const PortalCartaoPonto = lazy(() => import("./pages/portal/PortalCartaoPonto"));
const PortalDocumentos = lazy(() => import("./pages/portal/PortalDocumentos"));
const PortalConsentimento = lazy(() => import("./pages/portal/PortalConsentimento"));
const PortalFerias = lazy(() => import("./pages/portal/PortalFerias"));
const PortalAfastamentos = lazy(() => import("./pages/portal/PortalAfastamentos"));
const NotFound = lazy(() => import("./pages/NotFound"));
const Empresas = lazy(() => import("./pages/cadastros/Empresas"));
const EmpresaForm = lazy(() => import("./pages/cadastros/EmpresaForm"));
const Funcionarios = lazy(() => import("./pages/cadastros/Funcionarios"));
const FuncionarioForm = lazy(() => import("./pages/cadastros/FuncionarioForm"));
const FuncionariosDemitidos = lazy(() => import("./pages/cadastros/FuncionariosDemitidos"));
const Horarios = lazy(() => import("./pages/cadastros/Horarios"));
const HorarioForm = lazy(() => import("./pages/cadastros/HorarioForm"));
const Departamentos = lazy(() => import("./pages/cadastros/Departamentos"));
const Funcoes = lazy(() => import("./pages/cadastros/Funcoes"));
const Feriados = lazy(() => import("./pages/cadastros/Feriados"));
const EstruturaOperacional = lazy(() => import("./pages/cadastros/EstruturaOperacional"));
const Batidas = lazy(() => import("./pages/movimentacoes/Batidas"));
const Justificativas = lazy(() => import("./pages/movimentacoes/Justificativas"));
const Abonos = lazy(() => import("./pages/movimentacoes/Abonos"));
const EscalaMensal = lazy(() => import("./pages/movimentacoes/EscalaMensal"));
const PlanejamentoJornada = lazy(() => import("./pages/movimentacoes/PlanejamentoJornada"));
const CartaoPonto = lazy(() => import("./pages/CartaoPonto"));
const Espelho = lazy(() => import("./pages/relatorios/Espelho"));
const Resumo = lazy(() => import("./pages/relatorios/Resumo"));
const Extras = lazy(() => import("./pages/relatorios/Extras"));
const Auditoria = lazy(() => import("./pages/relatorios/Auditoria"));
const ResumoEscritorio = lazy(() => import("./pages/relatorios/ResumoEscritorio"));
const ExtrasConfig = lazy(() => import("./pages/config/ExtrasConfig"));
const RepConfig = lazy(() => import("./pages/config/RepConfig"));
const Integracoes = lazy(() => import("./pages/config/Integracoes"));
const GeralConfig = lazy(() => import("./pages/config/GeralConfig"));
const AparenciaConfig = lazy(() => import("./pages/config/AparenciaConfig"));
const UsuariosConfig = lazy(() => import("./pages/config/UsuariosConfig"));
const BackupConfig = lazy(() => import("./pages/config/BackupConfig"));
const BiometriaConfig = lazy(() => import("./pages/config/BiometriaConfig"));
const Ajuda = lazy(() => import("./pages/Ajuda"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
    mutations: { retry: 0 },
  },
});

const PageLoader = () => (
  <div className="min-h-screen flex items-center justify-center bg-background">
    <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
  </div>
);

const P = ({ children }: { children: React.ReactNode }) => (
  <ProtectedRoute>{children}</ProtectedRoute>
);
const Admin = ({ children }: { children: React.ReactNode }) => (
  <ProtectedRoute requiredRole="admin">{children}</ProtectedRoute>
);
const Manager = ({ children }: { children: React.ReactNode }) => (
  <ProtectedRoute requiredRole="gestor">{children}</ProtectedRoute>
);
const Operator = ({ children }: { children: React.ReactNode }) => (
  <ProtectedRoute requiredRole="operador">{children}</ProtectedRoute>
);

function DomainHome() {
  const destination = domainLanding(window.location.hostname);
  if (!destination) return <SiteHome />;
  if (destination === '/dashboard') return <P><Dashboard /></P>;
  return <Navigate to={destination} replace />;
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Sonner />
      <HashRouter>
        <TerminalRouteGate>
        <AuthProvider>
          <OrganizationProvider>
          <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/terminal" element={<Terminal />} />
            <Route path="/quiosque/:slug" element={<Terminal />} />
            <Route path="/empresa/:slug" element={<TenantEntry />} />
            <Route path="/auth" element={<Auth />} />
            <Route path="/auth/reset-password" element={<ResetPassword />} />
            <Route path="/master/login" element={<MasterHostGate><MasterLogin /></MasterHostGate>} />
            <Route path="/master/*" element={<MasterHostGate><Master /></MasterHostGate>} />
            <Route path="/kiosk" element={<Operator><CommercialGate feature="kiosk"><Kiosk /></CommercialGate></Operator>} />
            <Route path="/" element={<DomainHome />} />
            <Route path="/dashboard" element={<P><Dashboard /></P>} />
            <Route path="/cadastros/empresas" element={<Manager><Empresas /></Manager>} />
            <Route path="/cadastros/empresas/nova" element={<Manager><EmpresaForm /></Manager>} />
            <Route path="/cadastros/empresas/:id" element={<Manager><EmpresaForm /></Manager>} />
            <Route path="/cadastros/funcionarios" element={<Manager><Funcionarios /></Manager>} />
            <Route path="/cadastros/funcionarios/novo" element={<Manager><FuncionarioForm /></Manager>} />
            <Route path="/cadastros/funcionarios/:id" element={<Manager><FuncionarioForm /></Manager>} />
            <Route path="/cadastros/funcionarios-demitidos" element={<Manager><FuncionariosDemitidos /></Manager>} />
            <Route path="/cadastros/horarios" element={<Manager><Horarios /></Manager>} />
            <Route path="/cadastros/horarios/novo" element={<Manager><HorarioForm /></Manager>} />
            <Route path="/cadastros/horarios/:id" element={<Manager><HorarioForm /></Manager>} />
            <Route path="/cadastros/departamentos" element={<Manager><Departamentos /></Manager>} />
            <Route path="/cadastros/funcoes" element={<Manager><Funcoes /></Manager>} />
            <Route path="/cadastros/feriados" element={<Manager><Feriados /></Manager>} />
            <Route path="/cadastros/estrutura-operacional" element={<Manager><EstruturaOperacional /></Manager>} />
            <Route path="/movimentacoes/batidas" element={<Manager><Batidas /></Manager>} />
            <Route path="/movimentacoes/justificativas" element={<Manager><Justificativas /></Manager>} />
            <Route path="/movimentacoes/abonos" element={<Manager><Abonos /></Manager>} />
            <Route path="/movimentacoes/escala-mensal" element={<Manager><EscalaMensal /></Manager>} />
            <Route path="/movimentacoes/planejamento-jornada" element={<Manager><PlanejamentoJornada /></Manager>} />
            <Route path="/cartao-ponto" element={<Manager><CartaoPonto /></Manager>} />
            <Route path="/relatorios/espelho" element={<P><Espelho /></P>} />
            <Route path="/relatorios/resumo" element={<P><Resumo /></P>} />
            <Route path="/relatorios/extras" element={<P><Extras /></P>} />
            <Route path="/relatorios/auditoria" element={<P><Auditoria /></P>} />
            <Route path="/relatorios/resumo-escritorio" element={<P><ResumoEscritorio /></P>} />
            <Route path="/config/extras" element={<Admin><ExtrasConfig /></Admin>} />
            <Route path="/config/rep" element={<Admin><RepConfig /></Admin>} />
            <Route path="/config/integracoes" element={<Admin><Integracoes /></Admin>} />
            <Route path="/config/geral" element={<Admin><GeralConfig /></Admin>} />
            <Route path="/config/aparencia" element={<Admin><AparenciaConfig /></Admin>} />
            <Route path="/config/usuarios" element={<Admin><UsuariosConfig /></Admin>} />
            <Route path="/config/minha-assinatura" element={<Admin><MinhaAssinatura /></Admin>} />
            <Route path="/config/backup" element={<Admin><BackupConfig /></Admin>} />
            <Route path="/config/biometria" element={<Admin><BiometriaConfig /></Admin>} />
            <Route path="/ajuda" element={<P><Ajuda /></P>} />

            {/* Portal do Funcionário */}
            <Route path="/portal" element={<PortalProvider><PortalLogin /></PortalProvider>} />
            <Route path="/portal" element={<PortalProvider><Portal /></PortalProvider>}>
              <Route path="dashboard" element={<PortalDashboard />} />
              <Route path="dados" element={<PortalDados />} />
              <Route path="cartao-ponto" element={<PortalCartaoPonto />} />
              <Route path="documentos" element={<PortalDocumentos />} />
              <Route path="ferias" element={<PortalFerias />} />
              <Route path="consentimento" element={<PortalConsentimento />} />
              <Route path="afastamentos" element={<PortalAfastamentos />} />
            </Route>

            <Route path="*" element={<NotFound />} />
          </Routes>
          </Suspense>
          </OrganizationProvider>
        </AuthProvider>
        </TerminalRouteGate>
      </HashRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
