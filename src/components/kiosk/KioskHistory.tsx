import React, { useState, useEffect } from 'react';
import { Clock, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Employee, Punch } from '@/types';
import { supabase } from '@/integrations/supabase/client';

const PUNCH_LABELS: Record<string, string> = {
  ENTRADA: 'Entrada',
  INICIO_INTERVALO: 'Início Intervalo',
  FIM_INTERVALO: 'Fim Intervalo',
  SAIDA: 'Saída',
};

interface KioskHistoryProps {
  open: boolean;
  onClose: () => void;
}

export function KioskHistory({ open, onClose }: KioskHistoryProps) {
  const [matricula, setMatricula] = useState('');
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [punches, setPunches] = useState<Punch[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Auto-close after 10s when showing results
  useEffect(() => {
    if (!open || !employee) return;
    const timer = setTimeout(() => onClose(), 10000);
    return () => clearTimeout(timer);
  }, [open, employee, onClose]);

  // Reset on close
  useEffect(() => {
    if (!open) {
      setMatricula('');
      setEmployee(null);
      setPunches([]);
      setError('');
    }
  }, [open]);

  const handleSearch = async () => {
    if (!matricula.trim()) return;
    setLoading(true);
    setError('');
    try {
      const { data: emp } = await supabase
        .from('employees').select('*').eq('matricula', matricula.trim()).eq('ativo', true).maybeSingle();
      if (!emp) { setError('Funcionário não encontrado'); setLoading(false); return; }
      setEmployee(emp as unknown as Employee);

      const today = new Date().toISOString().split('T')[0];
      const { data: punchData } = await supabase
        .from('punches').select('*').eq('employee_id', emp.id)
        .gte('timestamp', `${today}T00:00:00`).lte('timestamp', `${today}T23:59:59`)
        .order('timestamp', { ascending: true });
      setPunches((punchData || []) as unknown as Punch[]);
    } catch {
      setError('Erro ao buscar dados');
    }
    setLoading(false);
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-card p-6 rounded-xl w-96 space-y-4" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold flex items-center gap-2">
            <Clock className="w-5 h-5 text-primary" /> Histórico do Dia
          </h3>
          <button onClick={onClose} className="p-1 rounded hover:bg-muted"><X className="w-4 h-4" /></button>
        </div>

        {!employee ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Digite a matrícula para consultar</p>
            <div className="flex gap-2">
              <Input
                placeholder="Matrícula"
                value={matricula}
                onChange={e => setMatricula(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleSearch()}
                autoFocus
              />
              <Button onClick={handleSearch} disabled={loading} size="icon">
                <Search className="w-4 h-4" />
              </Button>
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>
        ) : (
          <div className="space-y-3">
            <p className="font-medium">{employee.nome}</p>
            {punches.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum registro hoje</p>
            ) : (
              <div className="space-y-2">
                {punches.map((p, i) => (
                  <div key={i} className="flex items-center justify-between px-3 py-2 rounded-lg bg-muted/50">
                    <span className="font-mono text-sm">{p.timestamp.split('T')[1]?.substring(0, 8)}</span>
                    <span className="text-sm text-muted-foreground">{PUNCH_LABELS[p.type] || p.type}</span>
                  </div>
                ))}
              </div>
            )}
            <p className="text-xs text-muted-foreground text-center">Fecha automaticamente em 10s</p>
            <Button variant="outline" onClick={onClose} className="w-full">Fechar</Button>
          </div>
        )}
      </div>
    </div>
  );
}
