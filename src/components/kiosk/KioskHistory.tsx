import React, { useState, useEffect } from 'react';
import { Clock, X, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';

const PUNCH_LABELS: Record<string, string> = {
  ENTRADA: 'Entrada',
  INICIO_INTERVALO: 'Início Intervalo',
  FIM_INTERVALO: 'Fim Intervalo',
  SAIDA: 'Saída',
};

interface GroupedPunches {
  employeeName: string;
  punches: { time: string; type: string }[];
}

interface KioskHistoryProps {
  open: boolean;
  onClose: () => void;
}

export function KioskHistory({ open, onClose }: KioskHistoryProps) {
  const [groups, setGroups] = useState<GroupedPunches[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) { setGroups([]); return; }

    const fetchAllPunches = async () => {
      setLoading(true);
      try {
        const today = new Date().toISOString().split('T')[0];
        const { data: punchData } = await supabase
          .from('punches')
          .select('timestamp, type, employee_id')
          .gte('timestamp', `${today}T00:00:00`)
          .lte('timestamp', `${today}T23:59:59`)
          .order('timestamp', { ascending: true });

        if (!punchData || punchData.length === 0) { setGroups([]); setLoading(false); return; }

        // Get unique employee IDs
        const employeeIds = [...new Set(punchData.map(p => p.employee_id))];
        const { data: employees } = await supabase
          .from('employees')
          .select('id, nome')
          .in('id', employeeIds);

        const nameMap: Record<string, string> = {};
        (employees || []).forEach(e => { nameMap[e.id] = e.nome; });

        // Group by employee
        const grouped: Record<string, { time: string; type: string }[]> = {};
        for (const p of punchData) {
          if (!grouped[p.employee_id]) grouped[p.employee_id] = [];
          grouped[p.employee_id].push({
            time: p.timestamp.split('T')[1]?.substring(0, 8) || '',
            type: p.type,
          });
        }

        const result: GroupedPunches[] = Object.entries(grouped).map(([id, punches]) => ({
          employeeName: nameMap[id] || 'Desconhecido',
          punches,
        }));
        result.sort((a, b) => a.employeeName.localeCompare(b.employeeName));
        setGroups(result);
      } catch {
        setGroups([]);
      }
      setLoading(false);
    };

    fetchAllPunches();
  }, [open]);

  // Auto-close after 15s
  useEffect(() => {
    if (!open || groups.length === 0) return;
    const timer = setTimeout(() => onClose(), 15000);
    return () => clearTimeout(timer);
  }, [open, groups, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-card p-6 rounded-xl w-[480px] max-h-[70vh] flex flex-col space-y-4" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold flex items-center gap-2">
            <Clock className="w-5 h-5 text-primary" /> Histórico do Dia
          </h3>
          <button onClick={onClose} className="p-1 rounded hover:bg-muted"><X className="w-4 h-4" /></button>
        </div>

        {loading ? (
          <p className="text-sm text-muted-foreground text-center py-4">Carregando...</p>
        ) : groups.length === 0 ? (
          <div className="text-center py-6">
            <Users className="w-10 h-10 mx-auto text-muted-foreground/40 mb-2" />
            <p className="text-sm text-muted-foreground">Nenhum registro hoje</p>
          </div>
        ) : (
          <div className="overflow-y-auto space-y-4 flex-1 pr-1">
            {groups.map((g, gi) => (
              <div key={gi} className="space-y-1.5">
                <p className="font-medium text-sm text-foreground">{g.employeeName}</p>
                <div className="flex flex-wrap gap-2">
                  {g.punches.map((p, pi) => (
                    <div key={pi} className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-muted/50 text-xs">
                      <span className="font-mono font-medium">{p.time}</span>
                      <span className="text-muted-foreground">{PUNCH_LABELS[p.type] || p.type}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-border">
          <p className="text-xs text-muted-foreground">Fecha automaticamente em 15s</p>
          <Button variant="outline" size="sm" onClick={onClose}>Fechar</Button>
        </div>
      </div>
    </div>
  );
}
