import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HashRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "@/contexts/AuthContext";
import { PortalProvider } from "@/contexts/PortalContext";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import Auth from "./pages/Auth";
import ResetPassword from "./pages/ResetPassword";
import Dashboard from "./pages/Dashboard";
import Kiosk from "./pages/Kiosk";
import PortalLogin from "./pages/portal/PortalLogin";
import Portal from "./pages/Portal";
import PortalDashboard from "./pages/portal/PortalDashboard";
import PortalDados from "./pages/portal/PortalDados";
import PortalCartaoPonto from "./pages/portal/PortalCartaoPonto";
import PortalDocumentos from "./pages/portal/PortalDocumentos";
import PortalFerias from "./pages/portal/PortalFerias";
import PortalAfastamentos from "./pages/portal/PortalAfastamentos";
import NotFound from "./pages/NotFound";
import Empresas from "./pages/cadastros/Empresas";
import EmpresaForm from "./pages/cadastros/EmpresaForm";
import Funcionarios from "./pages/cadastros/Funcionarios";
import FuncionarioForm from "./pages/cadastros/FuncionarioForm";
import FuncionariosDemitidos from "./pages/cadastros/FuncionariosDemitidos";
import Horarios from "./pages/cadastros/Horarios";
import HorarioForm from "./pages/cadastros/HorarioForm";
import Departamentos from "./pages/cadastros/Departamentos";
import Funcoes from "./pages/cadastros/Funcoes";
import Feriados from "./pages/cadastros/Feriados";
import Batidas from "./pages/movimentacoes/Batidas";
import Justificativas from "./pages/movimentacoes/Justificativas";
import Abonos from "./pages/movimentacoes/Abonos";
import EscalaMensal from "./pages/movimentacoes/EscalaMensal";
import CartaoPonto from "./pages/CartaoPonto";
import Espelho from "./pages/relatorios/Espelho";
import Resumo from "./pages/relatorios/Resumo";
import Extras from "./pages/relatorios/Extras";
import Auditoria from "./pages/relatorios/Auditoria";
import ResumoEscritorio from "./pages/relatorios/ResumoEscritorio";
import ExtrasConfig from "./pages/config/ExtrasConfig";
import RepConfig from "./pages/config/RepConfig";
import Integracoes from "./pages/config/Integracoes";
import GeralConfig from "./pages/config/GeralConfig";
import AparenciaConfig from "./pages/config/AparenciaConfig";
import UsuariosConfig from "./pages/config/UsuariosConfig";
import BackupConfig from "./pages/config/BackupConfig";
import BiometriaConfig from "./pages/config/BiometriaConfig";
import Ajuda from "./pages/Ajuda";

const queryClient = new QueryClient();

const P = ({ children }: { children: React.ReactNode }) => (
  <ProtectedRoute>{children}</ProtectedRoute>
);
const Admin = ({ children }: { children: React.ReactNode }) => (
  <ProtectedRoute requiredRole="admin">{children}</ProtectedRoute>
);

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <HashRouter>
        <AuthProvider>
          <Routes>
            <Route path="/auth" element={<Auth />} />
            <Route path="/auth/reset-password" element={<ResetPassword />} />
            <Route path="/kiosk" element={<P><Kiosk /></P>} />
            <Route path="/" element={<P><Dashboard /></P>} />
            <Route path="/dashboard" element={<P><Dashboard /></P>} />
            <Route path="/cadastros/empresas" element={<P><Empresas /></P>} />
            <Route path="/cadastros/empresas/nova" element={<P><EmpresaForm /></P>} />
            <Route path="/cadastros/empresas/:id" element={<P><EmpresaForm /></P>} />
            <Route path="/cadastros/funcionarios" element={<P><Funcionarios /></P>} />
            <Route path="/cadastros/funcionarios/novo" element={<P><FuncionarioForm /></P>} />
            <Route path="/cadastros/funcionarios/:id" element={<P><FuncionarioForm /></P>} />
            <Route path="/cadastros/funcionarios-demitidos" element={<P><FuncionariosDemitidos /></P>} />
            <Route path="/cadastros/horarios" element={<P><Horarios /></P>} />
            <Route path="/cadastros/horarios/novo" element={<P><HorarioForm /></P>} />
            <Route path="/cadastros/horarios/:id" element={<P><HorarioForm /></P>} />
            <Route path="/cadastros/departamentos" element={<P><Departamentos /></P>} />
            <Route path="/cadastros/funcoes" element={<P><Funcoes /></P>} />
            <Route path="/cadastros/feriados" element={<P><Feriados /></P>} />
            <Route path="/movimentacoes/batidas" element={<P><Batidas /></P>} />
            <Route path="/movimentacoes/justificativas" element={<P><Justificativas /></P>} />
            <Route path="/movimentacoes/abonos" element={<P><Abonos /></P>} />
            <Route path="/movimentacoes/escala-mensal" element={<P><EscalaMensal /></P>} />
            <Route path="/cartao-ponto" element={<P><CartaoPonto /></P>} />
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
              <Route path="afastamentos" element={<PortalAfastamentos />} />
            </Route>

            <Route path="*" element={<NotFound />} />
          </Routes>
        </AuthProvider>
      </HashRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
