import React, { useState, useEffect, useCallback } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Gift, Plus, Search, Pencil, Trash2 } from 'lucide-react';
import { getEmployees } from '@/services/databaseService';
import { Employee } from '@/types';
import { useToast } from '@/hooks/use-toast';
import {
  cancelAttendanceOccurrence,
  createAttendanceOccurrence,
  listAttendanceOccurrences,
  updateAttendanceOccurrence,
} from '@/services/attendanceOccurrenceService';

interface Abono {
  id: string;
  funcionario_id: string;
  funcionario: string;
  tipo: string;
  data: string;
  horas: string;
  motivo: string | null;
}

export default function Abonos() {
  const [abonos, setAbonos] = useState<Abono[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingAbono, setEditingAbono] = useState<Abono | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  const [formData, setFormData] = useState({
    funcionario_id: '',
    tipo: 'ABONO',
    data: '',
    horas: '',
    motivo: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
    const [emps, occurrences] = await Promise.all([
      getEmployees(),
      listAttendanceOccurrences({ types: ['absence_credit', 'manual_adjustment'] }),
    ]);
    setEmployees(emps);
    const names = Object.fromEntries(emps.map((employee) => [employee.id, employee.nome]));
    setAbonos(occurrences
      .filter((occurrence) => occurrence.status !== 'cancelled')
      .map((occurrence) => ({
        id: occurrence.id,
        funcionario_id: occurrence.employee_id,
        funcionario: names[occurrence.employee_id] || 'Funcionário',
        tipo: occurrence.occurrence_type === 'manual_adjustment'
          ? 'COMPENSACAO'
          : 'ABONO',
        data: occurrence.starts_on,
        horas: `${String(Math.floor(occurrence.minutes_credit / 60)).padStart(2, '0')}:${String(occurrence.minutes_credit % 60).padStart(2, '0')}`,
        motivo: occurrence.reason,
      })));
    } catch {
      setLoadError(true);
      toast({ title: 'Erro ao carregar abonos', description: 'Não foi possível carregar os dados. Tente novamente.', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const resetForm = () => {
    setFormData({ funcionario_id: '', tipo: 'ABONO', data: '', horas: '', motivo: '' });
    setEditingAbono(null);
  };

  const handleOpenDialog = (abono?: Abono) => {
    if (abono) {
      setEditingAbono(abono);
      setFormData({ funcionario_id: abono.funcionario_id, tipo: abono.tipo, data: abono.data, horas: abono.horas, motivo: abono.motivo || '' });
    } else {
      resetForm();
    }
    setIsDialogOpen(true);
  };

  const handleSave = async () => {
    if (!formData.funcionario_id || !formData.data || !formData.horas) {
      toast({ title: 'Campos obrigatórios', description: 'Preencha todos os campos obrigatórios.', variant: 'destructive' });
      return;
    }
    const [hours, minutes] = formData.horas.split(':').map(Number);
    if (!Number.isFinite(hours) || !Number.isFinite(minutes) || hours * 60 + minutes <= 0) {
      toast({ title: 'Horas inválidas', description: 'Informe uma duração maior que zero.', variant: 'destructive' });
      return;
    }
    const payload = {
      employeeId: formData.funcionario_id,
      occurrenceType: formData.tipo === 'COMPENSACAO'
        ? 'manual_adjustment' as const
        : 'absence_credit' as const,
      startsOn: formData.data,
      endsOn: formData.data,
      minutesCredit: (hours * 60) + minutes,
      reason: formData.motivo.trim() || formData.tipo,
      status: 'approved' as const,
      evidence: { source: 'rh', subtype: formData.tipo },
    };

    setSaving(true);
    try {
    if (editingAbono) {
      await updateAttendanceOccurrence(editingAbono.id, payload);
      toast({ title: 'Abono atualizado', description: 'O abono foi atualizado com sucesso.' });
    } else {
      await createAttendanceOccurrence(payload);
      toast({ title: 'Abono registrado', description: 'O abono foi registrado com sucesso.' });
    }

    await loadData();
    setIsDialogOpen(false);
    resetForm();
    } catch (error) {
      toast({ title: 'Erro ao salvar', description: error instanceof Error ? error.message : 'Não foi possível salvar o abono.', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    const reason = window.prompt('Informe o motivo do cancelamento (mínimo 10 caracteres):');
    if (!reason) return;
    try {
      await cancelAttendanceOccurrence(id, reason);
      await loadData();
      toast({ title: 'Abono cancelado', description: 'O histórico foi preservado para auditoria.' });
    } catch (error) {
      toast({ title: 'Erro ao cancelar', description: error instanceof Error ? error.message : 'Não foi possível cancelar o abono.', variant: 'destructive' });
    }
  };

  const filteredAbonos = abonos.filter((a) => a.funcionario.toLowerCase().includes(searchTerm.toLowerCase()));

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Abonos e ajustes de ausência</h1>
            <p className="text-muted-foreground">Registre créditos para reduzir faltas no dia informado. Esta tela não movimenta o banco de horas.</p>
          </div>
          <Dialog open={isDialogOpen} onOpenChange={(open) => { setIsDialogOpen(open); if (!open) resetForm(); }}>
            <DialogTrigger asChild>
              <Button onClick={() => handleOpenDialog()} disabled={loading || loadError}><Plus className="w-4 h-4 mr-2" />Novo Abono</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>{editingAbono ? 'Editar abono ou ajuste' : 'Registrar abono ou ajuste'}</DialogTitle></DialogHeader>
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Funcionário</Label>
                  <Select value={formData.funcionario_id} onValueChange={(value) => setFormData({ ...formData, funcionario_id: value })}>
                    <SelectTrigger><SelectValue placeholder="Selecione o funcionário" /></SelectTrigger>
                    <SelectContent>
                      {employees.filter(e => e.ativo).map((emp) => (<SelectItem key={emp.id} value={emp.id}>{emp.nome}</SelectItem>))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Tipo</Label>
                  <Select value={formData.tipo} onValueChange={(value) => setFormData({ ...formData, tipo: value })}>
                    <SelectTrigger><SelectValue placeholder="Selecione o tipo" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ABONO">Abono de Horas</SelectItem>
                      <SelectItem value="COMPENSACAO">Ajuste de ausência (sem movimentação do banco)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2"><Label>Data</Label><Input type="date" value={formData.data} onChange={(e) => setFormData({ ...formData, data: e.target.value })} /></div>
                  <div className="space-y-2"><Label>Horas</Label><Input type="time" value={formData.horas} onChange={(e) => setFormData({ ...formData, horas: e.target.value })} /></div>
                </div>
                <div className="space-y-2"><Label>Motivo</Label><Textarea placeholder="Descreva o motivo..." rows={3} value={formData.motivo} onChange={(e) => setFormData({ ...formData, motivo: e.target.value })} /></div>
                <div className="flex justify-end gap-2 pt-4">
                  <Button variant="outline" onClick={() => { setIsDialogOpen(false); resetForm(); }}>Cancelar</Button>
                  <Button onClick={handleSave} disabled={saving}>{saving ? 'Salvando…' : 'Salvar'}</Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        <Card>
          <CardHeader className="pb-3">
            <div className="relative max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input placeholder="Buscar funcionário..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="pl-9" />
            </div>
          </CardHeader>
          <CardContent>
            {loadError && <div role="alert" className="mb-4">Não foi possível carregar os abonos. <Button variant="outline" onClick={() => void loadData()}>Tentar novamente</Button></div>}
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Funcionário</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Data</TableHead>
                  <TableHead>Horas</TableHead>
                  <TableHead>Motivo</TableHead>
                  <TableHead className="w-[100px]">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredAbonos.length === 0 ? (
                  <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-8"><Gift className="w-12 h-12 mx-auto mb-2 opacity-20" />{loading ? 'Carregando abonos…' : loadError ? 'Dados indisponíveis.' : 'Nenhum abono encontrado'}</TableCell></TableRow>
                ) : (
                  filteredAbonos.map((abono) => (
                    <TableRow key={abono.id}>
                      <TableCell className="font-medium">{abono.funcionario}</TableCell>
                      <TableCell><Badge variant={abono.tipo === 'ABONO' ? 'default' : 'secondary'}>{abono.tipo === 'ABONO' ? 'Abono' : 'Ajuste de ausência'}</Badge></TableCell>
                      <TableCell>{abono.data.split('-').reverse().join('/')}</TableCell>
                      <TableCell>{abono.horas}</TableCell>
                      <TableCell>{abono.motivo}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          <Button variant="ghost" size="icon" aria-label={`Editar abono de ${abono.funcionario}`} onClick={() => handleOpenDialog(abono)}><Pencil className="w-4 h-4" /></Button>
                          <Button variant="ghost" size="icon" aria-label={`Cancelar abono de ${abono.funcionario}`} onClick={() => handleDelete(abono.id)}><Trash2 className="w-4 h-4 text-destructive" /></Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
