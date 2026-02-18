import React, { useState, useEffect } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Search, Clock, AlertTriangle, Ban, EyeOff, Eye } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Employee } from '@/types';
import { format, parseISO } from 'date-fns';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from '@/components/ui/alert-dialog';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';

interface PunchExtended {
  id: string;
  employee_id: string;
  timestamp: string;
  type: string;
  device_id: string | null;
  hash: string;
  locked: boolean;
  synced: boolean;
  nsr: number;
  status: string;
  cancelado_por: string | null;
  cancelado_em: string | null;
  motivo_cancelamento: string | null;
}

const Batidas = () => {
  const { toast } = useToast();
  const { user } = useAuth();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [punches, setPunches] = useState<PunchExtended[]>([]);
  const [selectedEmployee, setSelectedEmployee] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [mostrarCanceladas, setMostrarCanceladas] = useState(false);

  // Estado do diálogo de cancelamento lógico
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [punchToCancel, setPunchToCancel] = useState<PunchExtended | null>(null);
  const [motivoCancelamento, setMotivoCancelamento] = useState('');
  const [canceling, setCanceling] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const { data: emps } = await supabase.from('employees').select('*').eq('ativo', true).order('nome');
        setEmployees((emps || []) as any[]);

        const { data: pnch } = await supabase
          .from('punches')
          .select('*')
          .order('timestamp', { ascending: false })
          .limit(500);
        setPunches((pnch || []) as any[]);
      } catch (err) {
        console.error('Erro ao carregar batidas:', err);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const filteredPunches = punches.filter(p => {
    if (!mostrarCanceladas && p.status === 'CANCELADO') return false;
    if (selectedEmployee && selectedEmployee !== 'all' && p.employee_id !== selectedEmployee) return false;
    if (searchTerm) {
      const emp = employees.find(e => e.id === p.employee_id);
      if (!emp?.nome.toLowerCase().includes(searchTerm.toLowerCase())) return false;
    }
    return true;
  });

  const getEmployeeName = (id: string) => {
    return employees.find(e => e.id === id)?.nome || 'Desconhecido';
  };

  const openCancelDialog = (punch: PunchExtended) => {
    setPunchToCancel(punch);
    setMotivoCancelamento('');
    setCancelDialogOpen(true);
  };

  /**
   * PORTARIA 671/2021 — CANCELAMENTO LÓGICO (soft delete)
   * Nenhuma batida é excluída fisicamente. O status muda para 'CANCELADO'
   * e um audit_log é gerado com os dados originais e o motivo.
   */
  const handleConfirmCancel = async () => {
    if (!punchToCancel) return;
    if (!motivoCancelamento.trim()) {
      toast({ title: 'Motivo obrigatório', description: 'Informe o motivo do cancelamento para fins de auditoria.', variant: 'destructive' });
      return;
    }

    setCanceling(true);
    try {
      const agora = new Date().toISOString();

      // Registrar no audit_log ANTES do cancelamento, com dados originais completos
      const auditEntry = {
        action: 'CANCEL_PUNCH',
        entity_type: 'punch',
        entity_id: punchToCancel.id,
        user_id: user?.id ?? null,
        details: {
          motivo: motivoCancelamento.trim(),
          dadosOriginais: {
            employee_id: punchToCancel.employee_id,
            timestamp: punchToCancel.timestamp,
            type: punchToCancel.type,
            device_id: punchToCancel.device_id,
            hash: punchToCancel.hash,
            nsr: punchToCancel.nsr,
            locked: punchToCancel.locked,
            synced: punchToCancel.synced,
          },
          funcionario: getEmployeeName(punchToCancel.employee_id),
          canceladoPor: user?.email ?? 'desconhecido',
          canceladoEm: agora,
          conformidade: 'Portaria 671/2021 — Cancelamento Lógico (soft delete)',
        },
      };

      const { error: auditError } = await supabase.from('audit_logs').insert(auditEntry as any);
      if (auditError) throw auditError;

      // UPDATE lógico — nunca DELETE (Portaria 671/2021)
      const { error } = await supabase
        .from('punches')
        .update({
          status: 'CANCELADO',
          cancelado_por: user?.id ?? null,
          cancelado_em: agora,
          motivo_cancelamento: motivoCancelamento.trim(),
        } as any)
        .eq('id', punchToCancel.id);
      if (error) throw error;

      setPunches(prev =>
        prev.map(p =>
          p.id === punchToCancel.id
            ? { ...p, status: 'CANCELADO', cancelado_por: user?.id ?? null, cancelado_em: agora, motivo_cancelamento: motivoCancelamento.trim() }
            : p
        )
      );
      toast({ title: 'Batida cancelada', description: 'Cancelamento lógico registrado conforme Portaria 671/2021. O registro original permanece no banco.' });
      setCancelDialogOpen(false);
      setPunchToCancel(null);
      setMotivoCancelamento('');
    } catch (err: any) {
      console.error(err);
      toast({ title: 'Erro ao cancelar batida', description: err?.message || 'Tente novamente.', variant: 'destructive' });
    } finally {
      setCanceling(false);
    }
  };

  const totalCanceladas = punches.filter(p => p.status === 'CANCELADO').length;

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-black uppercase tracking-tight">Batidas</h1>
            <p className="text-muted-foreground">Registros de ponto dos funcionários</p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setMostrarCanceladas(v => !v)}
              className="gap-2"
            >
              {mostrarCanceladas ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              {mostrarCanceladas ? 'Ocultar canceladas' : `Exibir canceladas (${totalCanceladas})`}
            </Button>
          </div>
        </div>

        <Card>
          <CardHeader>
            <div className="flex flex-wrap gap-4">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Buscar funcionário..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>
              <Select value={selectedEmployee} onValueChange={setSelectedEmployee}>
                <SelectTrigger className="w-[250px]">
                  <SelectValue placeholder="Todos os funcionários" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos</SelectItem>
                  {employees.map(emp => (
                    <SelectItem key={emp.id} value={emp.id}>{emp.nome}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <p className="text-center py-8 text-muted-foreground">Carregando...</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Funcionário</TableHead>
                    <TableHead>Data/Hora</TableHead>
                    <TableHead>Tipo</TableHead>
                    <TableHead>NSR</TableHead>
                    <TableHead>Dispositivo</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="w-[80px]">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredPunches.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                        Nenhuma batida encontrada
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredPunches.map(punch => {
                      const isCancelada = punch.status === 'CANCELADO';
                      return (
                        <TableRow key={punch.id} className={isCancelada ? 'opacity-50' : ''}>
                          <TableCell className={`font-medium ${isCancelada ? 'line-through text-muted-foreground' : ''}`}>
                            {getEmployeeName(punch.employee_id)}
                          </TableCell>
                          <TableCell className={isCancelada ? 'line-through text-muted-foreground' : ''}>
                            <div className="flex items-center gap-1">
                              <Clock className="h-3 w-3 text-muted-foreground" />
                              {format(parseISO(punch.timestamp), 'dd/MM/yyyy HH:mm:ss')}
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge variant={isCancelada ? 'outline' : punch.type === 'ENTRADA' ? 'default' : 'secondary'}
                              className={isCancelada ? 'text-muted-foreground line-through' : ''}>
                              {punch.type}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-muted-foreground text-xs font-mono">
                            {punch.nsr}
                          </TableCell>
                          <TableCell>{punch.device_id || '-'}</TableCell>
                          <TableCell>
                            {isCancelada ? (
                              <Badge variant="destructive" className="gap-1">
                                <Ban className="h-3 w-3" />
                                Cancelado
                              </Badge>
                            ) : punch.locked ? (
                              <Badge variant="outline" className="text-destructive">Travado</Badge>
                            ) : punch.synced ? (
                              <Badge variant="outline" className="text-primary">Sincronizado</Badge>
                            ) : (
                              <Badge variant="outline">Pendente</Badge>
                            )}
                            {isCancelada && punch.motivo_cancelamento && (
                              <p className="text-xs text-muted-foreground mt-1 max-w-[200px] truncate" title={punch.motivo_cancelamento}>
                                {punch.motivo_cancelamento}
                              </p>
                            )}
                          </TableCell>
                          <TableCell>
                            {!punch.locked && !isCancelada && (
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => openCancelDialog(punch)}
                                title="Cancelar batida (Portaria 671/2021 — soft delete)"
                                className="text-muted-foreground hover:text-destructive"
                              >
                                <Ban className="h-4 w-4" />
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Diálogo de cancelamento lógico — Portaria 671/2021 */}
      <AlertDialog open={cancelDialogOpen} onOpenChange={setCancelDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-destructive" />
              Cancelar Registro de Ponto
            </AlertDialogTitle>
            <AlertDialogDescription className="space-y-2">
              <span className="block">
                O registro <strong>não será excluído</strong>. Conforme a{' '}
                <strong>Portaria 671/2021</strong>, será aplicado um <strong>cancelamento lógico</strong> —
                o registro permanece no banco com status CANCELADO para fins de auditoria.
              </span>
              {punchToCancel && (
                <span className="block text-sm bg-muted rounded p-2 font-mono">
                  {getEmployeeName(punchToCancel.employee_id)} — {format(parseISO(punchToCancel.timestamp), 'dd/MM/yyyy HH:mm:ss')} ({punchToCancel.type}) — NSR {punchToCancel.nsr}
                </span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="py-2 space-y-2">
            <Label htmlFor="motivo-cancelamento" className="text-sm font-medium">
              Motivo do cancelamento <span className="text-destructive">*</span>
            </Label>
            <Textarea
              id="motivo-cancelamento"
              placeholder="Descreva o motivo do cancelamento (ex: batida duplicada, erro de equipamento, batida indevida...)"
              value={motivoCancelamento}
              onChange={(e) => setMotivoCancelamento(e.target.value)}
              rows={3}
              className="resize-none"
            />
            <p className="text-xs text-muted-foreground">
              O motivo será registrado permanentemente no log de auditoria junto com os dados originais da batida (hash, NSR, timestamp).
            </p>
          </div>

          <AlertDialogFooter>
            <AlertDialogCancel disabled={canceling}>Voltar</AlertDialogCancel>
            <Button
              variant="destructive"
              onClick={handleConfirmCancel}
              disabled={canceling || !motivoCancelamento.trim()}
            >
              {canceling ? 'Cancelando...' : 'Confirmar Cancelamento'}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
};

export default Batidas;
