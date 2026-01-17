import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { MonitorSmartphone, Users, Clock, Calendar, BarChart3, Settings } from 'lucide-react';
import { seedDemoData, getEmployees, getPunches } from '@/services/databaseService';

const Dashboard = () => {
  useEffect(() => {
    seedDemoData();
  }, []);

  const employees = getEmployees();
  const punches = getPunches();
  const today = new Date().toISOString().split('T')[0];
  const todayPunches = punches.filter(p => p.timestamp.startsWith(today));

  const stats = [
    { title: 'Funcionários', value: employees.length, icon: Users, color: 'text-primary' },
    { title: 'Batidas Hoje', value: todayPunches.length, icon: Clock, color: 'text-success' },
    { title: 'Pendentes', value: 0, icon: Calendar, color: 'text-warning' },
  ];

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">Dashboard</h1>
            <p className="text-muted-foreground">Bem-vindo ao PontoWeb Pro</p>
          </div>
          <Link to="/kiosk">
            <Button size="lg" className="gap-2">
              <MonitorSmartphone className="h-5 w-5" />
              Abrir Quiosque
            </Button>
          </Link>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {stats.map((stat) => (
            <Card key={stat.title}>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">{stat.title}</CardTitle>
                <stat.icon className={`h-5 w-5 ${stat.color}`} />
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">{stat.value}</div>
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {[
            { title: 'Quiosque Facial', desc: 'Registro de ponto com biometria', icon: MonitorSmartphone, href: '/kiosk' },
            { title: 'Funcionários', desc: 'Gerenciar cadastros', icon: Users, href: '/cadastros/funcionarios' },
            { title: 'Cartão Ponto', desc: 'Espelho de marcações', icon: Calendar, href: '/cartao-ponto' },
            { title: 'Relatórios', desc: 'Análises e exportações', icon: BarChart3, href: '/relatorios/espelho' },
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
