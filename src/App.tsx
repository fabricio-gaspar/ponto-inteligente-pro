import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HashRouter, Routes, Route } from "react-router-dom";
import Dashboard from "./pages/Dashboard";
import Kiosk from "./pages/Kiosk";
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
import Ajuda from "./pages/Ajuda";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <HashRouter>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/kiosk" element={<Kiosk />} />
          <Route path="/cadastros/empresas" element={<Empresas />} />
          <Route path="/cadastros/empresas/nova" element={<EmpresaForm />} />
          <Route path="/cadastros/empresas/:id" element={<EmpresaForm />} />
          <Route path="/cadastros/funcionarios" element={<Funcionarios />} />
          <Route path="/cadastros/funcionarios/novo" element={<FuncionarioForm />} />
          <Route path="/cadastros/funcionarios/:id" element={<FuncionarioForm />} />
          <Route path="/cadastros/funcionarios-demitidos" element={<FuncionariosDemitidos />} />
          <Route path="/cadastros/horarios" element={<Horarios />} />
          <Route path="/cadastros/horarios/novo" element={<HorarioForm />} />
          <Route path="/cadastros/horarios/:id" element={<HorarioForm />} />
          <Route path="/cadastros/departamentos" element={<Departamentos />} />
          <Route path="/cadastros/funcoes" element={<Funcoes />} />
          <Route path="/cadastros/feriados" element={<Feriados />} />
          <Route path="/movimentacoes/batidas" element={<Batidas />} />
          <Route path="/movimentacoes/justificativas" element={<Justificativas />} />
          <Route path="/movimentacoes/abonos" element={<Abonos />} />
          <Route path="/movimentacoes/escala-mensal" element={<EscalaMensal />} />
          <Route path="/cartao-ponto" element={<CartaoPonto />} />
          <Route path="/relatorios/espelho" element={<Espelho />} />
          <Route path="/relatorios/resumo" element={<Resumo />} />
          <Route path="/relatorios/extras" element={<Extras />} />
          <Route path="/relatorios/auditoria" element={<Auditoria />} />
          <Route path="/relatorios/resumo-escritorio" element={<ResumoEscritorio />} />
          <Route path="/config/extras" element={<ExtrasConfig />} />
          <Route path="/config/rep" element={<RepConfig />} />
          <Route path="/config/integracoes" element={<Integracoes />} />
          <Route path="/config/geral" element={<GeralConfig />} />
          <Route path="/config/aparencia" element={<AparenciaConfig />} />
          <Route path="/config/usuarios" element={<UsuariosConfig />} />
          <Route path="/config/backup" element={<BackupConfig />} />
          <Route path="/ajuda" element={<Ajuda />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </HashRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
