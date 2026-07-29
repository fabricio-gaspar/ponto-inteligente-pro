import React, { useState, useEffect } from 'react';
import { Clock, X, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { getAllTodayPunches, getAllCachedEmployees } from '@/services/offlineStorage';
import { requireActiveOrganizationId } from '@/services/organizationScope';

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
        const organizationId = requireActiveOrganizationId();
        let punchData: { timestamp: string; type: string; employee_id: string }[] = [];
        const nameMap: Record<string, string> = {};

        if (navigator.onLine) {
          // Try online first
          try {
            const today = new Date().toISOString().split('T')[0];
            const { data } = await supabase
              .from('punches')
              .select('timestamp, type, employee_id')
              .eq('organization_id', organizationId)
              .gte('timestamp', `${today}T00:00:00`)
              .lte('timestamp', `${today}T23:59:59`)
              .order('timestamp', { ascending: true });

            if (data && data.length > 0) {
              punchData = data;
              const employeeIds = [...new Set(data.map(p => p.employee_id))];
              const { data: employees } = await supabase
                .from('employees')
                .select('id, nome')
                .eq('organization_id', organizationId)
                .in('id', employeeIds);
              (employees || []).forEach(e => { nameMap[e.id] = e.nome; });
            }
          } catch {
            // Fall through to offline
          }
        }

        // Offline fallback or merge with local unsynced
        if (punchData.length === 0 || !navigator.onLine) {
          try {
            const localPunches = await getAllTodayPunches();
            const localEmployees = await getAllCachedEmployees();
            localEmployees.forEach(e => { nameMap[e.id] = e.nome; });

            if (punchData.length === 0) {
              punchData = localPunches.map(p => ({
                timestamp: p.timestamp,
                type: p.type,
                employee_id: p.employee_id,
              }));
            } else {
              // Merge unsynced local punches
              const hashSet = new Set(punchData.map(p => `${p.employee_id}|${p.timestamp}`));
              for (const lp of localPunches) {
                const key = `${lp.employee_id}|${lp.timestamp}`;
                if (!hashSet.has(key)) {
                  punchData.push({ timestamp: lp.timestamp, type: lp.type, employee_id: lp.employee_id });
                }
              }
            }
          } catch (err) {
            console.error('[KioskHistory] Offline fallback failed:', err);
          }
        }

        if (punchData.length === 0) { setGroups([]); setLoading(false); return; }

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
      <div className="bg-card p-4 sm:p-6 rounded-xl w-[95vw] max-w-[480px] max-h-[80vh] sm:max-h-[70vh] flex flex-col space-y-4" style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom, 0px))' }} onClick={e => e.stopPropagation()}>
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
