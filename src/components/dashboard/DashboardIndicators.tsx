import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Users, Clock, AlertTriangle, CheckCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

interface IndicatorData {
  title: string;
  value: number | string;
  icon: React.ElementType;
  color: string;
  bgColor: string;
}

interface DashboardIndicatorsProps {
  employeeCount: number;
  todayPunchesCount: number;
  pendingCount: number;
  attendancePercentage: number;
}

export function DashboardIndicators({
  employeeCount,
  todayPunchesCount,
  pendingCount,
  attendancePercentage,
}: DashboardIndicatorsProps) {
  const indicators: IndicatorData[] = [
    {
      title: 'FUNCIONÁRIOS ATIVOS',
      value: employeeCount,
      icon: Users,
      color: 'text-primary',
      bgColor: 'bg-primary/10',
    },
    {
      title: 'BATIDAS HOJE',
      value: todayPunchesCount,
      icon: Clock,
      color: 'text-success',
      bgColor: 'bg-success/10',
    },
    {
      title: 'PENDÊNCIAS',
      value: pendingCount,
      icon: AlertTriangle,
      color: 'text-warning',
      bgColor: 'bg-warning/10',
    },
    {
      title: 'COBERTURA HOJE',
      value: `${attendancePercentage}%`,
      icon: CheckCircle,
      color: 'text-success',
      bgColor: 'bg-success/10',
    },
  ];

  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      {indicators.map((indicator) => (
        <Card key={indicator.title} className="relative overflow-hidden">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-[11px] font-bold text-muted-foreground uppercase tracking-wide">
              {indicator.title}
            </CardTitle>
            <div className={cn('p-2 rounded-lg', indicator.bgColor)}>
              <indicator.icon className={cn('h-5 w-5', indicator.color)} />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-[36px] font-black leading-none tracking-tight">
              {indicator.value}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export default DashboardIndicators;
