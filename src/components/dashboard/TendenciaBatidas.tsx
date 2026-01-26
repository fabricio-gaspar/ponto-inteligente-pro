import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { BarChart3, TrendingUp } from 'lucide-react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';

interface TendenciaData {
  dia: string;
  batidas: number;
}

interface TendenciaBatidasProps {
  data: TendenciaData[];
}

export function TendenciaBatidas({ data }: TendenciaBatidasProps) {
  // Gerar dados demo se não houver dados
  const chartData = data.length > 0 
    ? data 
    : Array.from({ length: 7 }, (_, i) => ({
        dia: `${String(new Date().getDate() - 6 + i).padStart(2, '0')}/${String(new Date().getMonth() + 1).padStart(2, '0')}`,
        batidas: Math.floor(Math.random() * 30) + 20,
      }));

  return (
    <Card className="h-full">
      <CardHeader className="pb-3">
        <CardTitle className="text-base font-semibold flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-primary" />
          Tendência de Batidas
          <span className="ml-auto text-xs font-normal text-muted-foreground">
            Últimos 7 dias
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="h-[240px]">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData}>
              <defs>
                <linearGradient id="colorBatidas" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="hsl(199, 98%, 46%)" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="hsl(199, 98%, 46%)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
              <XAxis
                dataKey="dia"
                tick={{ fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                className="fill-muted-foreground"
              />
              <YAxis
                tick={{ fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                className="fill-muted-foreground"
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: 'hsl(var(--card))',
                  border: '1px solid hsl(var(--border))',
                  borderRadius: '8px',
                  fontSize: '12px',
                }}
                labelStyle={{ fontWeight: 600 }}
              />
              <Area
                type="monotone"
                dataKey="batidas"
                stroke="hsl(199, 98%, 46%)"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#colorBatidas)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}

export default TendenciaBatidas;
