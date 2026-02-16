import React, { useEffect, useState } from 'react';
import { usePortal } from '@/contexts/PortalContext';
import { CalendarDays, Loader2, ChevronDown } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

interface PunchData {
  id: string;
  timestamp: string;
  type: string;
}

export default function PortalCartaoPonto() {
  const { employee, portalFetch } = usePortal();
  const [assinaturas, setAssinaturas] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedPeriod, setSelectedPeriod] = useState<string>('');
  const [punches, setPunches] = useState<PunchData[]>([]);
  const [loadingPunches, setLoadingPunches] = useState(false);

  useEffect(() => {
    if (!employee) return;
    portalFetch('assinaturas', { employee_id: employee.id })
      .then((data) => {
        setAssinaturas(data || []);
        if (data && data.length > 0) {
          setSelectedPeriod(`${data[0].ano}-${data[0].mes}`);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [employee]);

  useEffect(() => {
    if (!selectedPeriod || !employee) return;
    const [ano, mes] = selectedPeriod.split('-').map(Number);
    setLoadingPunches(true);
    portalFetch('cartao-ponto', { employee_id: employee.id, ano, mes })
      .then((data) => setPunches(data?.punches || []))
      .catch(() => {})
      .finally(() => setLoadingPunches(false));
  }, [selectedPeriod, employee]);

  const meses = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

  // Build daily rows from punches
  const buildDailyRows = () => {
    if (!selectedPeriod) return [];
    const [ano, mes] = selectedPeriod.split('-').map(Number);
    const daysInMonth = new Date(ano, mes, 0).getDate();
    const weekdayNames = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    const rows = [];

    for (let day = 1; day <= daysInMonth; day++) {
      const date = new Date(ano, mes - 1, day);
      const dateStr = `${ano}-${String(mes).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const dayPunches = punches
        .filter((p) => p.timestamp.startsWith(dateStr))
        .sort((a, b) => a.timestamp.localeCompare(b.timestamp));

      const times = dayPunches.map((p) => {
        const d = new Date(p.timestamp);
        return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      });

      rows.push({
        day: String(day).padStart(2, '0'),
        weekday: weekdayNames[date.getDay()],
        isSunday: date.getDay() === 0,
        isSaturday: date.getDay() === 6,
        e1: times[0] || '',
        s1: times[1] || '',
        e2: times[2] || '',
        s2: times[3] || '',
        e3: times[4] || '',
        s3: times[5] || '',
      });
    }
    return rows;
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-8 h-8 animate-spin text-[hsl(200,98%,39%)]" />
      </div>
    );
  }

  const rows = buildDailyRows();

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <h1 className="text-xl font-bold flex items-center gap-2">
          <CalendarDays className="w-5 h-5 text-[hsl(200,98%,39%)]" />
          Cartão Ponto
        </h1>

        {assinaturas.length > 0 && (
          <Select value={selectedPeriod} onValueChange={setSelectedPeriod}>
            <SelectTrigger className="w-[200px] bg-[hsl(220,25%,15%)] border-[hsl(215,20%,25%)] text-white">
              <SelectValue placeholder="Selecione o período" />
            </SelectTrigger>
            <SelectContent className="bg-[hsl(220,25%,18%)] border-[hsl(215,20%,25%)] text-white">
              {assinaturas.map((a) => (
                <SelectItem key={`${a.ano}-${a.mes}`} value={`${a.ano}-${a.mes}`}>
                  {meses[a.mes - 1]} / {a.ano}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {assinaturas.length === 0 ? (
        <div className="text-center py-20 text-[hsl(215,20%,50%)]">
          <CalendarDays className="w-12 h-12 mx-auto mb-3 opacity-40" />
          <p>Nenhum período fechado encontrado.</p>
          <p className="text-xs mt-1">O cartão ponto estará disponível após o fechamento do mês.</p>
        </div>
      ) : (
        <div className="bg-[hsl(220,25%,15%)] border border-[hsl(215,20%,22%)] rounded-2xl overflow-hidden">
          {loadingPunches ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="w-6 h-6 animate-spin text-[hsl(200,98%,39%)]" />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[hsl(220,25%,12%)] text-[hsl(215,20%,55%)] text-xs uppercase">
                    <th className="px-3 py-2.5 text-center w-12">Dia</th>
                    <th className="px-3 py-2.5 text-center w-12">DS</th>
                    <th className="px-3 py-2.5 text-center">Ent. 1</th>
                    <th className="px-3 py-2.5 text-center">Saí. 1</th>
                    <th className="px-3 py-2.5 text-center">Ent. 2</th>
                    <th className="px-3 py-2.5 text-center">Saí. 2</th>
                    <th className="px-3 py-2.5 text-center">Ent. 3</th>
                    <th className="px-3 py-2.5 text-center">Saí. 3</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr
                      key={row.day}
                      className={`border-t border-[hsl(215,20%,18%)] ${
                        row.isSunday
                          ? 'bg-[hsl(0,72%,50%,0.06)]'
                          : row.isSaturday
                          ? 'bg-[hsl(38,90%,50%,0.06)]'
                          : ''
                      }`}
                    >
                      <td className="px-3 py-2 text-center font-medium">{row.day}</td>
                      <td className={`px-3 py-2 text-center text-xs ${row.isSunday ? 'text-[hsl(0,72%,60%)]' : row.isSaturday ? 'text-[hsl(38,90%,60%)]' : 'text-[hsl(215,20%,50%)]'}`}>
                        {row.weekday}
                      </td>
                      <td className="px-3 py-2 text-center font-mono text-xs">{row.e1}</td>
                      <td className="px-3 py-2 text-center font-mono text-xs">{row.s1}</td>
                      <td className="px-3 py-2 text-center font-mono text-xs">{row.e2}</td>
                      <td className="px-3 py-2 text-center font-mono text-xs">{row.s2}</td>
                      <td className="px-3 py-2 text-center font-mono text-xs">{row.e3}</td>
                      <td className="px-3 py-2 text-center font-mono text-xs">{row.s3}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
