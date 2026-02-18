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
import { Search, Trash2, Clock, AlertTriangle } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Employee, Punch } from '@/types';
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

const Batidas = () => {
  const { toast } = useToast();
  const { user } = useAuth();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [punches, setPunches] = useState<Punch[]>([]);
  const [selectedEmployee, setSelectedEmployee] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);

  // Estado do diálogo de confirmação de exclusão
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [punchToDelete, setPunchToDelete] = useState<Punch | null>(null);
  const [motivoExclusao, setMotivoExclusao] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const { data: emps } = await supabase.from('employees').select('*').eq('ativo', true).order('nome');
        setEmployees((emps || []) as any[]);

        const { data: pnch } = await supabase.from('punches').select('*').order('timestamp', { ascending: false }).limit(500);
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

  const openDeleteDialog = (punch: Punch) => {
    setPunchToDelete(punch);
    setMotivoExclusao('');
    setDeleteDialogOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!punchToDelete) return;
    if (!motivoExclusao.trim()) {
      toast({ title: 'Motivo obrigatório', description: 'Informe o motivo da exclusão para fins de auditoria.', variant: 'destructive' });
      return;
    }

    setDeleting(true);
    try {
      // PORTARIA 671: Registrar no audit_log ANTES de excluir, com dados originais
      const auditEntry = {
        action: 'DELETE_PUNCH',
        entity_type: 'punch',
        entity_id: punchToDelete.id,
        user_id: user?.id ?? null,
        details: {
          motivo: motivoExclusao.trim(),
          dadosOriginais: {
            employee_id: punchToDelete.employee_id,
            timestamp: punchToDelete.timestamp,
            type: punchToDelete.type,
            device_id: punchToDelete.device_id,
            hash: punchToDelete.hash,
            locked: punchToDelete.locked,
            synced: punchToDelete.synced,
          },
          funcionario: getEmployeeName(punchToDelete.employee_id),
          deletedBy: user?.email ?? 'desconhecido',
        },
      };

      const { error: auditError } = await supabase.from('audit_logs').insert(auditEntry as any);
      if (auditError) throw auditError;

      const { error } = await supabase.from('punches').delete().eq('id', punchToDelete.id);
      if (error) throw error;

      setPunches(prev => prev.filter(p => p.id !== punchToDelete.id));
      toast({ title: 'Batida excluída', description: 'Registro de auditoria gerado conforme Portaria 671.' });
      setDeleteDialogOpen(false);
      setPunchToDelete(null);
      setMotivoExclusao('');
    } catch (err) {
      console.error(err);
      toast({ title: 'Erro ao excluir batida', variant: 'destructive' });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-black uppercase tracking-tight">Batidas</h1>
            <p className="text-muted-foreground">Registros de ponto dos funcionários</p>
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
                    <TableHead>Dispositivo</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="w-[80px]">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredPunches.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                        Nenhuma batida encontrada
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredPunches.map(punch => (
                      <TableRow key={punch.id}>
                        <TableCell className="font-medium">{getEmployeeName(punch.employee_id)}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1">
                            <Clock className="h-3 w-3 text-muted-foreground" />
                            {format(parseISO(punch.timestamp), 'dd/MM/yyyy HH:mm:ss')}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant={punch.type === 'ENTRADA' ? 'default' : 'secondary'}>
                            {punch.type}
                          </Badge>
                        </TableCell>
                        <TableCell>{punch.device_id || '-'}</TableCell>
                        <TableCell>
                          {punch.locked ? (
              <Badge variant="outline" className="text-destructive">Travado</Badge>
                          ) : punch.synced ? (
                            <Badge variant="outline" className="text-primary">Sincronizado</Badge>
                          ) : (
                            <Badge variant="outline">Pendente</Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          {!punch.locked && (
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => openDeleteDialog(punch)}
                              title="Excluir batida (requer motivo — Portaria 671)"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Diálogo de confirmação de exclusão com motivo obrigatório — Portaria 671/2021 */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-destructive" />
              Excluir Registro de Ponto
            </AlertDialogTitle>
            <AlertDialogDescription className="space-y-2">
              <span className="block">
                Esta ação excluirá o registro de ponto e gerará um log de auditoria conforme exigido pela{' '}
                <strong>Portaria 671/2021</strong>.
              </span>
              {punchToDelete && (
                <span className="block text-sm bg-muted rounded p-2 font-mono">
                  {getEmployeeName(punchToDelete.employee_id)} — {format(parseISO(punchToDelete.timestamp), 'dd/MM/yyyy HH:mm:ss')} ({punchToDelete.type})
                </span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="py-2 space-y-2">
            <Label htmlFor="motivo-exclusao" className="text-sm font-medium">
              Motivo da exclusão <span className="text-destructive">*</span>
            </Label>
            <Textarea
              id="motivo-exclusao"
              placeholder="Descreva o motivo da exclusão (ex: batida duplicada, erro de digitação, falha no equipamento...)"
              value={motivoExclusao}
              onChange={(e) => setMotivoExclusao(e.target.value)}
              rows={3}
              className="resize-none"
            />
            <p className="text-xs text-muted-foreground">
              O motivo será registrado permanentemente no log de auditoria junto com os dados originais da batida.
            </p>
          </div>

          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
            <Button
              variant="destructive"
              onClick={handleConfirmDelete}
              disabled={deleting || !motivoExclusao.trim()}
            >
              {deleting ? 'Excluindo...' : 'Confirmar Exclusão'}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
};

export default Batidas;
