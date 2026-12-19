import React, { useState, useEffect, useCallback, useRef } from 'react';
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
import { FileText, Plus, Search, CheckCircle, XCircle, Clock, Pencil, Trash2 } from 'lucide-react';
import { getEmployees } from '@/services/databaseService';
import { Employee } from '@/types';
import { useToast } from '@/hooks/use-toast';
import { useOrganization } from '@/contexts/OrganizationContext';
import {
  cancelAttendanceOccurrence,
  createAttendanceOccurrence,
  decideAttendanceOccurrence,
  listAttendanceOccurrences,
  updateAttendanceOccurrence,
} from '@/services/attendanceOccurrenceService';

interface Justificativa {
  id: string;
  funcionario_id: string;
  funcionario: string;
  motivo: string;
  data_inicio: string;
  data_fim: string;
  status: string;
  observacao: string | null;
  creditPolicy: 'none' | 'full' | 'partial';
  minutesCredit: number;
  evidence: Record<string, import('@/integrations/supabase/types').Json | undefined>;
}

const MOTIVOS = ['Atestado Médico', 'Falta Justificada', 'Licença', 'Folga Compensatória', 'Abono', 'Outros'];

export default function Justificativas() {
  const [justificativas, setJustificativas] = useState<Justificativa[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingJustificativa, setEditingJustificativa] = useState<Justificativa | null>(null);
  const { toast } = useToast();
  const { activeOrganizationId } = useOrganization();
  const [loadedOrganizationId, setLoadedOrganizationId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const loadVersion = useRef(0);

  const [formData, setFormData] = useState({
    funcionario_id: '',
    motivo: '',
    data_inicio: '',
    data_fim: '',
    status: 'PENDENTE',
    observacao: '',
    creditPolicy: '' as '' | 'none' | 'full' | 'partial',
    minutesCredit: '',
  });

  const loadData = useCallback(async () => {
    const version = ++loadVersion.current;
    setEmployees([]); setJustificativas([]); setLoadError(false);
    if (!activeOrganizationId) { setLoading(false); return; }
    setLoading(true);
    try {
    const [emps, occurrences] = await Promise.all([
      getEmployees(),
      listAttendanceOccurrences({ types: ['justification', 'leave', 'vacation'] }),
    ]);
    if (version !== loadVersion.current) return;
    setEmployees(emps);
    setLoadedOrganizationId(activeOrganizationId);
    const names = Object.fromEntries(emps.map((employee) => [employee.id, employee.nome]));
    const statusLabel: Record<string, string> = {
      pending: 'PENDENTE',
      approved: 'APROVADO',
      rejected: 'REJEITADO',
      cancelled: 'CANCELADO',
    };
    setJustificativas(occurrences.map((occurrence) => {
      const evidence = occurrence.evidence && typeof occurrence.evidence === 'object'
        && !Array.isArray(occurrence.evidence)
        ? occurrence.evidence
        : {};
      return {
        id: occurrence.id,
        funcionario_id: occurrence.employee_id,
        funcionario: names[occurrence.employee_id] || 'Funcionário',
        motivo: typeof evidence.motivo === 'string'
          ? evidence.motivo
          : occurrence.reason,
        data_inicio: occurrence.starts_on,
        data_fim: occurrence.ends_on,
        status: statusLabel[occurrence.status] || 'PENDENTE',
        observacao: typeof evidence.observacao === 'string'
          ? evidence.observacao
          : null,
        creditPolicy: evidence.creditPolicy === 'none' ? 'none' : occurrence.minutes_credit > 0 ? 'partial' : 'full',
        minutesCredit: occurrence.minutes_credit,
        evidence,
      };
    }));
    } catch {
      if (version === loadVersion.current) setLoadError(true);
    } finally {
      if (version === loadVersion.current) setLoading(false);
    }
  }, [activeOrganizationId]);

  useEffect(() => {
    const versionRef = loadVersion;
    setIsDialogOpen(false); setEditingJustificativa(null);
    void loadData();
    return () => { versionRef.current++; };
  }, [loadData]);

  const resetForm = () => {
    setFormData({ funcionario_id: '', motivo: '', data_inicio: '', data_fim: '', status: 'PENDENTE', observacao: '', creditPolicy: '', minutesCredit: '' });
    setEditingJustificativa(null);
  };

  const handleOpenDialog = (justificativa?: Justificativa) => {
    if (justificativa) {
      setEditingJustificativa(justificativa);
      setFormData({
        funcionario_id: justificativa.funcionario_id,
        motivo: justificativa.motivo,
        data_inicio: justificativa.data_inicio,
        data_fim: justificativa.data_fim,
        status: justificativa.status,
        observacao: justificativa.observacao || '',
        creditPolicy: justificativa.creditPolicy,
        minutesCredit: justificativa.minutesCredit > 0 ? String(justificativa.minutesCredit) : '',
      });
    } else {
      resetForm();
    }
    setIsDialogOpen(true);
  };

  const handleSave = async () => {
    if (!formData.funcionario_id || !formData.motivo || !formData.data_inicio || !formData.data_fim || !formData.creditPolicy) {
      toast({ title: 'Campos obrigatórios', description: 'Preencha todos os campos obrigatórios.', variant: 'destructive' });
      return;
    }
    const minutes = Number(formData.minutesCredit);
    if (formData.creditPolicy === 'partial' && (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440)) {
      toast({ title: 'Abono inválido', description: 'Informe de 1 a 1440 minutos por dia.', variant: 'destructive' });
      return;
    }
    const lowerReason = formData.motivo.toLocaleLowerCase('pt-BR');
    const occurrenceType = lowerReason.includes('férias')
      ? 'vacation' as const
      : lowerReason.includes('licença') || lowerReason.includes('atestado')
        ? 'leave' as const
        : 'justification' as const;
    const payload = {
      employeeId: formData.funcionario_id,
      occurrenceType,
      startsOn: formData.data_inicio,
      endsOn: formData.data_fim,
      minutesCredit: formData.creditPolicy === 'partial' ? minutes : 0,
      reason: formData.motivo,
      evidence: {
        ...(editingJustificativa?.evidence || {}),
        source: 'rh',
        motivo: formData.motivo,
        observacao: formData.observacao,
        creditPolicy: formData.creditPolicy,
      },
    };

    if (formData.data_fim < formData.data_inicio) {
      toast({ title: 'Período inválido', description: 'A data final deve ser igual ou posterior à inicial.', variant: 'destructive' });
      return;
    }
    try {
    if (editingJustificativa) {
      await updateAttendanceOccurrence(editingJustificativa.id, payload);
      toast({ title: 'Justificativa atualizada', description: 'A justificativa foi atualizada com sucesso.' });
    } else {
      await createAttendanceOccurrence({ ...payload, status: 'pending' });
      toast({ title: 'Justificativa registrada', description: 'A justificativa foi registrada com sucesso.' });
    }

    void loadData();
    setIsDialogOpen(false);
    resetForm();
    } catch {
      toast({ title: 'Não foi possível salvar', description: 'Confira os dados e tente novamente.', variant: 'destructive' });
    }
  };

  const handleDelete = async (id: string) => {
    const reason = window.prompt('Informe o motivo do cancelamento (mínimo 10 caracteres):');
    if (!reason) return;
    try { await cancelAttendanceOccurrence(id, reason);
    void loadData();
    toast({ title: 'Justificativa cancelada', description: 'O histórico foi preservado para auditoria.' });
    } catch { toast({ title: 'Não foi possível cancelar', variant: 'destructive' }); }
  };

  const handleChangeStatus = async (id: string, status: string) => {
    try { await decideAttendanceOccurrence(
      id,
      status === 'APROVADO' ? 'approved' : 'rejected',
    );
    void loadData();
    toast({ title: status === 'APROVADO' ? 'Justificativa aprovada' : 'Justificativa rejeitada', description: `A justificativa foi ${status === 'APROVADO' ? 'aprovada' : 'rejeitada'} com sucesso.` });
    } catch { toast({ title: 'Não foi possível alterar a situação', variant: 'destructive' }); }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'APROVADO': return <Badge className="bg-green-100 text-green-700"><CheckCircle className="w-3 h-3 mr-1" />Aprovado</Badge>;
      case 'REJEITADO': return <Badge className="bg-red-100 text-red-700"><XCircle className="w-3 h-3 mr-1" />Rejeitado</Badge>;
      case 'CANCELADO': return <Badge variant="secondary">Cancelado</Badge>;
      default: return <Badge className="bg-yellow-100 text-yellow-700"><Clock className="w-3 h-3 mr-1" />Pendente</Badge>;
    }
  };

  const formatDate = (date: string) => date.split('-').reverse().join('/');

  const filteredJustificativas = (loadedOrganizationId === activeOrganizationId ? justificativas : []).filter((j) => {
    const matchesSearch = j.funcionario.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus = filterStatus === 'all' || j.status === filterStatus;
    return matchesSearch && matchesStatus;
  });

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Justificativas</h1>
            <p className="text-muted-foreground">Gerencie as justificativas de ausência dos funcionários</p>
            <p className="text-sm text-muted-foreground">O tratamento escolhido será aplicado a cada dia do período após a aprovação.</p>
          </div>
          <Dialog open={isDialogOpen && loadedOrganizationId === activeOrganizationId} onOpenChange={(open) => { setIsDialogOpen(open); if (!open) resetForm(); }}>
            <DialogTrigger asChild>
              <Button onClick={() => handleOpenDialog()}><Plus className="w-4 h-4 mr-2" />Nova Justificativa</Button>
            </DialogTrigger>
            <DialogContent className="max-w-lg">
              <DialogHeader><DialogTitle>{editingJustificativa ? 'Editar Justificativa' : 'Registrar Justificativa'}</DialogTitle></DialogHeader>
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Funcionário</Label>
                  <Select value={formData.funcionario_id} onValueChange={(value) => setFormData({ ...formData, funcionario_id: value })}>
                    <SelectTrigger><SelectValue placeholder="Selecione o funcionário" /></SelectTrigger>
                    <SelectContent>
                      {(loadedOrganizationId === activeOrganizationId ? employees : []).filter(e => e.ativo).map((emp) => (<SelectItem key={emp.id} value={emp.id}>{emp.nome}</SelectItem>))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Motivo</Label>
                  <Select value={formData.motivo} onValueChange={(value) => setFormData({ ...formData, motivo: value })}>
                    <SelectTrigger><SelectValue placeholder="Selecione o motivo" /></SelectTrigger>
                    <SelectContent>
                      {MOTIVOS.map((motivo) => (<SelectItem key={motivo} value={motivo}>{motivo}</SelectItem>))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2"><Label>Data Início</Label><Input type="date" value={formData.data_inicio} onChange={(e) => setFormData({ ...formData, data_inicio: e.target.value })} /></div>
                  <div className="space-y-2"><Label>Data Fim</Label><Input type="date" value={formData.data_fim} onChange={(e) => setFormData({ ...formData, data_fim: e.target.value })} /></div>
                </div>
                <div className="space-y-2"><Label>Observação</Label><Textarea placeholder="Descreva o motivo da ausência..." rows={3} value={formData.observacao} onChange={(e) => setFormData({ ...formData, observacao: e.target.value })} /></div>
                <div className="space-y-2"><Label htmlFor="credit-policy">Tratamento da ausência</Label><select id="credit-policy" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={formData.creditPolicy} onChange={e => setFormData({ ...formData, creditPolicy: e.target.value as '' | 'none' | 'full' | 'partial' })}><option value="">Selecione...</option><option value="none">Sem abono</option><option value="full">Abonar o dia inteiro</option><option value="partial">Abonar parte do dia</option></select></div>
                {formData.creditPolicy === 'partial' && <div className="space-y-2"><Label htmlFor="credit-minutes">Minutos abonados por dia</Label><Input id="credit-minutes" type="number" min={1} max={1440} step={1} value={formData.minutesCredit} onChange={e => setFormData({ ...formData, minutesCredit: e.target.value })} /><p className="text-sm text-muted-foreground">O crédito não pode ultrapassar a ausência calculada em cada dia.</p></div>}
                <p className="text-sm text-muted-foreground">O envio de anexos não está disponível nesta tela.</p>
                <div className="flex justify-end gap-2 pt-4">
                  <Button variant="outline" onClick={() => { setIsDialogOpen(false); resetForm(); }}>Cancelar</Button>
                  <Button onClick={handleSave}>Salvar</Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center gap-4">
              <div className="relative flex-1 max-w-sm">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input placeholder="Buscar funcionário..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="pl-9" />
              </div>
              <Select value={filterStatus} onValueChange={setFilterStatus}>
                <SelectTrigger className="w-[150px]"><SelectValue placeholder="Status" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos</SelectItem>
                  <SelectItem value="PENDENTE">Pendentes</SelectItem>
                  <SelectItem value="APROVADO">Aprovados</SelectItem>
                  <SelectItem value="REJEITADO">Rejeitados</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            {loadError && <div role="alert" className="mb-4 text-sm text-destructive">Não foi possível carregar as justificativas. <Button variant="link" onClick={() => void loadData()}>Tentar novamente</Button></div>}
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Funcionário</TableHead>
                  <TableHead>Motivo</TableHead>
                  <TableHead>Período</TableHead>
                  <TableHead>Observação</TableHead>
                  <TableHead>Abono por dia</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-[140px]">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredJustificativas.length === 0 ? (
                  <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground py-8"><FileText className="w-12 h-12 mx-auto mb-2 opacity-20" />{loading ? 'Carregando justificativas...' : loadError ? 'Consulta indisponível.' : 'Nenhuma justificativa encontrada'}</TableCell></TableRow>
                ) : (
                  filteredJustificativas.map((just) => (
                    <TableRow key={just.id}>
                      <TableCell className="font-medium">{just.funcionario}</TableCell>
                      <TableCell>{just.motivo}</TableCell>
                      <TableCell>{formatDate(just.data_inicio)}{just.data_inicio !== just.data_fim && (<> até {formatDate(just.data_fim)}</>)}</TableCell>
                      <TableCell className="max-w-[200px] truncate">{just.observacao}</TableCell>
                      <TableCell>{just.creditPolicy === 'none' ? 'Sem abono' : just.creditPolicy === 'full' ? 'Dia inteiro' : `${just.minutesCredit} min`}</TableCell>
                      <TableCell>{getStatusBadge(just.status)}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          {just.status === 'PENDENTE' && (
                            <>
                              <Button variant="ghost" size="icon" onClick={() => handleChangeStatus(just.id, 'APROVADO')} title="Aprovar"><CheckCircle className="w-4 h-4 text-green-600" /></Button>
                              <Button variant="ghost" size="icon" onClick={() => handleChangeStatus(just.id, 'REJEITADO')} title="Rejeitar"><XCircle className="w-4 h-4 text-red-600" /></Button>
                            </>
                          )}
                          <Button variant="ghost" size="icon" onClick={() => handleOpenDialog(just)}><Pencil className="w-4 h-4" /></Button>
                          <Button variant="ghost" size="icon" onClick={() => handleDelete(just.id)}><Trash2 className="w-4 h-4 text-destructive" /></Button>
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
