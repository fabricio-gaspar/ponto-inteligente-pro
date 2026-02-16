import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { LayoutDashboard } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { MonitorSmartphone, Users, Clock, Calendar, BarChart3, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { Separator } from '@/components/ui/separator';
import { getEmployees, getPunches } from '@/services/databaseService';
import { Employee, Punch, TimecardEdits, PersistedDayJustificativa } from '@/types';
import { getSyncStatus } from '@/services/offlineStorage';
import { supabase } from '@/integrations/supabase/client';
import {
  DashboardIndicators,
  AuditoriaIACard,
  AlertasCriticos,
  TendenciaBatidas,
  FeriasCard,
} from '@/components/dashboard';

const Dashboard = () => {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [punches, setPunches] = useState<Punch[]>([]);
  const [timecardEdits, setTimecardEdits] = useState<TimecardEdits[]>([]);
  const [syncPending, setSyncPending] = useState(0);
  const [syncOnline, setSyncOnline] = useState(true);
  const [lastSync, setLastSync] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      const [emps, pnch] = await Promise.all([getEmployees(), getPunches()]);
      setEmployees(emps);
      setPunches(pnch);

      // Fetch timecard_edits for vacation data
      const now = new Date();
      const currentMonth = now.getMonth() + 1;
      const currentYear = now.getFullYear();
      const nextMonth = currentMonth === 12 ? 1 : currentMonth + 1;
      const nextYear = currentMonth === 12 ? currentYear + 1 : currentYear;

      const { data: edits } = await supabase
        .from('timecard_edits')
        .select('*')
        .or(
          `and(year.eq.${currentYear},month.eq.${currentMonth}),and(year.eq.${nextYear},month.eq.${nextMonth})`
        );

      if (edits) {
        setTimecardEdits(
          edits.map((e) => ({
            employee_id: e.employee_id,
            year: e.year,
            month: e.month,
            manualEdits: e.manual_edits as any,
            flagOverrides: e.flag_overrides as any,
            justificativas: e.justificativas as any,
            updatedAt: e.updated_at,
          }))
        );
      }

      try {
        const status = await getSyncStatus();
        setSyncPending(status.pending);
        setSyncOnline(status.isOnline);
        setLastSync(status.lastSync || null);
      } catch {}
    };
    load();
  }, []);

  const today = new Date().toISOString().split('T')[0];
  const todayPunches = punches.filter((p) => p.timestamp.startsWith(today));

  // Mock alertas para demo
  const alertas = [
    {
      id: '1',
      tipo: 'ATRASO' as const,
      funcionario: 'João Silva',
      descricao: 'Atraso de 15 minutos na entrada',
      data: 'Hoje, 08:15',
    },
    {
      id: '2',
      tipo: 'FALTA' as const,
      funcionario: 'Maria Santos',
      descricao: 'Ausência não justificada',
      data: 'Ontem',
    },
  ];

  // Mock tendência
  const tendenciaData = Array.from({ length: 7 }, (_, i) => {
    const date = new Date();
    date.setDate(date.getDate() - 6 + i);
    return {
      dia: `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}`,
      batidas: Math.floor(Math.random() * 20) + todayPunches.length,
    };
  });

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
              <LayoutDashboard className="w-6 h-6" />Dashboard
            </h1>
            <p className="text-muted-foreground">Bem-vindo ao PontoWeb Pro</p>
          </div>
          <Link to="/kiosk">
            <Button size="lg" className="gap-2">
              <MonitorSmartphone className="h-5 w-5" />
              Abrir Quiosque
            </Button>
          </Link>
        </div>

        <Separator />

        <DashboardIndicators
          employeeCount={employees.filter((e) => e.ativo).length}
          todayPunchesCount={todayPunches.length}
          pendingCount={alertas.length}
          onTimePercentage={92}
        />

        <AuditoriaIACard
          employeeName="Todos os Funcionários"
          punches={todayPunches}
          anomalies={alertas.map((a) => `${a.funcionario}: ${a.descricao}`)}
        />

        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-4">
          <TendenciaBatidas data={tendenciaData} />
          <AlertasCriticos alertas={alertas} />
          <FeriasCard employees={employees} timecardEdits={timecardEdits} />
          
          {/* Sync Status Card */}
          <Card className="shadow-sm hover:shadow-md transition-shadow">
            <CardContent className="pt-6 space-y-3">
              <div className="flex items-center gap-2">
                <RefreshCw className="w-5 h-5 text-muted-foreground" />
                <h3 className="font-semibold">Sincronização</h3>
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
                Última sync: {lastSync ? new Date(lastSync).toLocaleString('pt-BR') : 'Nunca'}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Atalhos rápidos */}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {[
            { title: 'Quiosque Facial', desc: 'Registro de ponto com biometria', icon: MonitorSmartphone, href: '/kiosk' },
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
