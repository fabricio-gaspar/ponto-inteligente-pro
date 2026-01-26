import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { MonitorSmartphone, Users, Clock, Calendar, BarChart3 } from 'lucide-react';
import { seedDemoData, getEmployees, getPunches } from '@/services/databaseService';
import { Punch } from '@/types';
import {
  DashboardIndicators,
  AuditoriaIACard,
  AlertasCriticos,
  TendenciaBatidas,
} from '@/components/dashboard';

const Dashboard = () => {
  const [employees, setEmployees] = useState<ReturnType<typeof getEmployees>>([]);
  const [punches, setPunches] = useState<Punch[]>([]);

  useEffect(() => {
    seedDemoData();
    setEmployees(getEmployees());
    setPunches(getPunches());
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
        {/* Top Bar */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-black uppercase tracking-tight">Dashboard</h1>
            <p className="text-muted-foreground">Bem-vindo ao PontoWeb Pro</p>
          </div>
          <Link to="/kiosk">
            <Button size="lg" className="gap-2 bg-foreground text-background hover:bg-foreground/90">
              <MonitorSmartphone className="h-5 w-5" />
              Abrir Quiosque
            </Button>
          </Link>
        </div>

        {/* Grid 4 Indicadores */}
        <DashboardIndicators
          employeeCount={employees.filter((e) => e.ativo).length}
          todayPunchesCount={todayPunches.length}
          pendingCount={alertas.length}
          onTimePercentage={92}
        />

        {/* Bloco Auditoria IA */}
        <AuditoriaIACard
          employeeName="Todos os Funcionários"
          punches={todayPunches}
          anomalies={alertas.map((a) => `${a.funcionario}: ${a.descricao}`)}
        />

        {/* Grid 2 colunas: Gráfico + Alertas */}
        <div className="grid gap-4 lg:grid-cols-2">
          <TendenciaBatidas data={tendenciaData} />
          <AlertasCriticos alertas={alertas} />
        </div>

        {/* Atalhos rápidos */}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {[
            {
              title: 'Quiosque Facial',
              desc: 'Registro de ponto com biometria',
              icon: MonitorSmartphone,
              href: '/kiosk',
            },
            {
              title: 'Funcionários',
              desc: 'Gerenciar cadastros',
              icon: Users,
              href: '/cadastros/funcionarios',
            },
            {
              title: 'Cartão Ponto',
              desc: 'Espelho de marcações',
              icon: Calendar,
              href: '/cartao-ponto',
            },
            {
              title: 'Relatórios',
              desc: 'Análises e exportações',
              icon: BarChart3,
              href: '/relatorios/espelho',
            },
          ].map((item) => (
            <Link key={item.href} to={item.href}>
              <Card className="hover:border-primary/50 transition-colors cursor-pointer h-full">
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
