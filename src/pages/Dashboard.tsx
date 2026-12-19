import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { LayoutDashboard } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { MonitorSmartphone, Users, Clock, Calendar, BarChart3, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { Separator } from '@/components/ui/separator';
import { format, subDays } from 'date-fns';
import { getEmployeesLight, getPunchesBetween } from '@/services/databaseService';
import { Employee, Punch } from '@/types';
import { getSyncStatus } from '@/services/offlineStorage';
import {
  listAttendanceOccurrences,
  type AttendanceOccurrence,
} from '@/services/attendanceOccurrenceService';
import { useOrganization } from '@/contexts/OrganizationContext';
import {
  DashboardIndicators,
  AuditoriaIACard,
  AlertasCriticos,
  TendenciaBatidas,
} from '@/components/dashboard';

const Dashboard = () => {
  const [loadState, setLoadState] = useState<'loading'|'ready'|'error'>('loading');
  const [reload, setReload] = useState(0);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [punches, setPunches] = useState<Punch[]>([]);
  const [syncPending, setSyncPending] = useState(0);
  const [syncOnline, setSyncOnline] = useState(true);
  const [lastSync, setLastSync] = useState<string | null>(null);
  const [pendingOccurrences, setPendingOccurrences] = useState<AttendanceOccurrence[]>([]);
  const { activeOrganization, activeOrganizationId } = useOrganization();

  useEffect(() => {
    if (!activeOrganizationId) return;
    let current = true;
    setLoadState('loading');
    const load = async () => {
      try {
        const today = new Date();
        const [emps, pnch, occurrences] = await Promise.all([
          getEmployeesLight(),
          getPunchesBetween(format(subDays(today, 6), 'yyyy-MM-dd'), format(today, 'yyyy-MM-dd')),
          listAttendanceOccurrences({ status: 'pending' }),
        ]);
        if (!current) return;
        setEmployees(emps as Employee[]); setPunches(pnch); setPendingOccurrences(occurrences);
        setLoadState('ready');
      } catch {
        if (current) setLoadState('error');
      }
      try {
        const status = await getSyncStatus();
        if (current) { setSyncPending(status.pending); setSyncOnline(status.isOnline); setLastSync(status.lastSync || null); }
      } catch {
        if (current) { setSyncOnline(navigator.onLine); setLastSync(null); }
      }
    };
    void load();
    return () => { current = false; };
  }, [activeOrganizationId, reload]);

  const timezone = activeOrganization?.timezone || 'America/Sao_Paulo';
  const dateKey = (timestamp: string) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(timestamp));
  const todayKey = dateKey(new Date().toISOString());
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
    data: new Date(occurrence.created_at).toLocaleDateString('pt-BR'),
  }));

  const tendenciaData = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() - 6 + index);
    const key = dateKey(date.toISOString());
    return {
      dia: new Intl.DateTimeFormat('pt-BR', {
        timeZone: timezone,
        day: '2-digit',
        month: '2-digit',
      }).format(date),
      batidas: punches.filter((punch) => dateKey(punch.timestamp) === key).length,
    };
  });
  const activeEmployees = employees.filter((employee) => employee.ativo);
  const employeesWithPunch = new Set(todayPunches.map((punch) => punch.employee_id));
  const attendancePercentage = activeEmployees.length > 0
    ? Math.round((employeesWithPunch.size / activeEmployees.length) * 100)
    : 0;

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
              <LayoutDashboard className="w-6 h-6" />Dashboard
            </h1>
            <p className="text-muted-foreground">Bem-vindo ao PontoWeb Pro</p>
          </div>
          <Link to="/terminal">
            <Button size="lg" className="gap-2">
              <MonitorSmartphone className="h-5 w-5" />
              <span className="hidden sm:inline">Abrir Quiosque</span>
            </Button>
          </Link>
        </div>

        <Separator />

        {loadState === 'loading' && <p role="status" className="rounded-lg border bg-card p-4">Carregando indicadores da empresa…</p>}
        {loadState === 'error' && <div role="alert" className="rounded-lg border p-4">Não foi possível carregar os indicadores. <Button variant="outline" onClick={()=>setReload(v=>v+1)}>Tentar novamente</Button></div>}
        {loadState === 'ready' && <>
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
                <Badge variant={syncPending > 0 ? 'destructive' : 'secondary'}>{syncPending}</Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Última sincronização neste navegador: {lastSync ? new Date(lastSync).toLocaleString('pt-BR') : 'Nunca'}
              </p>
            </CardContent>
          </Card>
        </div>

        </>}
        {/* Atalhos rápidos */}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {[
            { title: 'Quiosque Facial', desc: 'Registro de ponto com biometria', icon: MonitorSmartphone, href: '/terminal' },
            { title: 'Funcionários', desc: 'Gerenciar cadastros', icon: Users, href: '/cadastros/funcionarios' },
            { title: 'Cartão Ponto', desc: 'Espelho de marcações', icon: Calendar, href: '/cartao-ponto' },
            { title: 'Relatórios', desc: 'Análises e exportações', icon: BarChart3, href: '/relatorios/espelho' },
          ].map((item) => (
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
