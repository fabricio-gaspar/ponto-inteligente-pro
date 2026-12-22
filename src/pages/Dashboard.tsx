import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { MonitorSmartphone, Users, Clock, Calendar, BarChart3, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { loadCompanyDashboard, type CompanyDashboard } from '@/services/dashboardService';
import { getSyncStatus } from '@/services/offlineStorage';
import { useOrganization } from '@/contexts/OrganizationContext';
import { kioskNavigationTarget } from '@/services/tenantLinks';
import { dashboardDates, activeAttendancePercentage } from '@/lib/dashboardMetrics';
import { zonedCalendarDate } from '@/services/workdayService';
import {
  DashboardIndicators,
  AuditoriaIACard,
  AlertasCriticos,
  TendenciaBatidas,
} from '@/components/dashboard';

const Dashboard = () => {
  const [loadState, setLoadState] = useState<'loading'|'ready'|'error'>('loading');
  const [reload, setReload] = useState(0);
  const [clock, setClock] = useState(() => new Date());
  const [data, setData] = useState<CompanyDashboard | null>(null);
  const [syncPending, setSyncPending] = useState<number | null>(null);
  const [syncOnline, setSyncOnline] = useState(true);
  const [lastSync, setLastSync] = useState<string | null>(null);
  const { activeOrganization, activeOrganizationId, activeRole } = useOrganization();
  const timezone = activeOrganization?.timezone || 'America/Sao_Paulo';
  const today = dashboardDates(clock, timezone).today;
  const canManage = activeRole === 'owner' || activeRole === 'admin' || activeRole === 'manager' || activeRole === 'platform_admin';
  const canConfigure = activeRole === 'owner' || activeRole === 'admin' || activeRole === 'platform_admin';
  const canOperate = canManage || activeRole === 'operator';

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!activeOrganizationId) return;
    let current = true;
    setLoadState('loading');
    const load = async () => {
      try {
        const { queryStart, queryEnd } = dashboardDates(new Date(), timezone);
        const result = await loadCompanyDashboard(queryStart, queryEnd);
        if (!current) return;
        setData(result);
        setLoadState('ready');
      } catch {
        if (current) setLoadState('error');
      }
      try {
        const status = await getSyncStatus();
        if (current) { setSyncPending(status.pending); setSyncOnline(status.isOnline); setLastSync(status.lastSync || null); }
      } catch {
        if (current) { setSyncPending(null); setSyncOnline(navigator.onLine); setLastSync(null); }
      }
    };
    void load();
    return () => { current = false; };
  }, [activeOrganizationId, timezone, reload, today]);

  const dates = dashboardDates(new Date(), timezone);
  const currentData = data?.organizationId === activeOrganizationId ? data : null;
  const employees = useMemo(() => currentData?.employees ?? [], [currentData]);
  const punches = useMemo(() => currentData?.punches ?? [], [currentData]);
  const pendingOccurrences = useMemo(() => currentData?.occurrences ?? [], [currentData]);
  const dateKey = (timestamp: string) => zonedCalendarDate(timestamp, timezone);
  const todayKey = dates.today;
  const todayPunches = punches.filter((punch) => dateKey(punch.timestamp) === todayKey);

  const employeeNames = useMemo(
    () => new Map(employees.map((employee) => [employee.id, employee.nome])),
    [employees],
  );
  const alertas = pendingOccurrences.map((occurrence) => ({
    id: occurrence.id,
    tipo: 'PENDENCIA' as const,
    funcionario: employeeNames.get(occurrence.employee_id) || 'Funcionário',
    descricao: occurrence.reason,
    data: new Date(occurrence.created_at).toLocaleDateString('pt-BR', { timeZone: timezone }),
  }));

  const tendenciaData = dates.days.map((key) => ({
    dia: `${key.slice(8, 10)}/${key.slice(5, 7)}`,
    batidas: punches.filter((punch) => dateKey(punch.timestamp) === key).length,
  }));
  const activeEmployees = employees.filter((employee) => employee.ativo);
  const attendancePercentage = activeAttendancePercentage(
    activeEmployees.map((employee) => employee.id),
    todayPunches.map((punch) => punch.employee_id),
  );

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="workspace-page-heading">
          <div>
            <h1>Visão geral da jornada</h1>
            <p>Acompanhe os registros e as pendências da empresa.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setReload(value => value + 1)} className="gap-2">
              <RefreshCw className="h-4 w-4" />Atualizar
            </Button>
            {canConfigure && <Button asChild size="lg" className="gap-2">
              <Link to="/config/rep"><MonitorSmartphone className="h-5 w-5" />Configurar quiosque</Link>
            </Button>}
          </div>
        </div>


        {loadState === 'loading' && <p role="status" className="rounded-lg border bg-card p-4">Carregando indicadores da empresa…</p>}
        {loadState === 'error' && <div role="alert" className="rounded-lg border p-4">Não foi possível carregar os indicadores. <Button variant="outline" onClick={()=>setReload(v=>v+1)}>Tentar novamente</Button></div>}
        {loadState === 'ready' && currentData && <>
        <DashboardIndicators
          employeeCount={activeEmployees.length}
          todayPunchesCount={todayPunches.length}
          pendingCount={alertas.length}
          attendancePercentage={attendancePercentage}
        />

        <AuditoriaIACard
          employeeName="Todos os Funcionários"
          punches={todayPunches}
          anomalies={alertas.map((a) => `${a.funcionario}: ${a.descricao}`)}
        />

        <div className="grid gap-4 lg:grid-cols-3">
          <TendenciaBatidas data={tendenciaData} />
          <AlertasCriticos alertas={alertas} />
          
          {/* Sync Status Card */}
          <Card className="shadow-sm hover:shadow-md transition-shadow">
            <CardContent className="pt-6 space-y-3">
              <div className="flex items-center gap-2">
                <RefreshCw className="w-5 h-5 text-muted-foreground" />
                <h3 className="font-semibold">Sincronização deste navegador</h3>
              </div>
              <div className="flex items-center gap-2">
                {syncOnline ? <Wifi className="w-4 h-4 text-primary" /> : <WifiOff className="w-4 h-4 text-destructive" />}
                <span className="text-sm">{syncOnline ? 'Online' : 'Offline'}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">Pendentes:</span>
                <Badge variant={syncPending !== null && syncPending > 0 ? 'destructive' : 'secondary'}>{syncPending === null ? 'indisponível' : syncPending}</Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Última sincronização neste navegador: {syncPending === null ? 'indisponível' : lastSync ? new Date(lastSync).toLocaleString('pt-BR') : 'Nunca'}
              </p>
            </CardContent>
          </Card>
        </div>

        </>}
        {/* Atalhos rápidos */}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {[
            { title: 'Quiosque Facial', desc: 'Registro de ponto com biometria', icon: MonitorSmartphone, href: kioskNavigationTarget(activeOrganization?.slug, activeOrganization?.domain_slug) },
            { title: 'Funcionários', desc: 'Gerenciar cadastros', icon: Users, href: '/cadastros/funcionarios' },
            { title: 'Cartão Ponto', desc: 'Espelho de marcações', icon: Calendar, href: '/cartao-ponto' },
            { title: 'Relatórios', desc: 'Análises e exportações', icon: BarChart3, href: '/relatorios/espelho' },
          ].filter(item => item.href === '/cadastros/funcionarios' ? canManage
            : item.title === 'Quiosque Facial' ? canOperate : true).map((item) => (
            <Link key={item.href} to={item.href}>
              <Card className="hover:border-primary/50 transition-all cursor-pointer h-full shadow-sm hover:shadow-md">
                <CardContent className="pt-6">
                  <item.icon className="h-8 w-8 text-primary mb-3" />
                  <h3 className="font-semibold">{item.title}</h3>
                  <p className="text-sm text-muted-foreground">{item.desc}</p>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      </div>
    </AppLayout>
  );
};

export default Dashboard;
