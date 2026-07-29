import React, { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Plus, Pencil, Trash2, Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { format } from 'date-fns';
import { useOrganization } from '@/contexts/OrganizationContext';

const TIPOS_AFASTAMENTO = [
  { value: 'ATESTADO', label: 'Atestado Médico' },
  { value: 'FERIAS', label: 'Férias' },
  { value: 'LICENCA_MEDICA', label: 'Licença Médica' },
  { value: 'LICENCA_MATERNIDADE', label: 'Licença Maternidade' },
  { value: 'LICENCA_PATERNIDADE', label: 'Licença Paternidade' },
  { value: 'ACIDENTE_TRABALHO', label: 'Acidente de Trabalho' },
  { value: 'FALTA_JUSTIFICADA', label: 'Falta Justificada' },
  { value: 'FALTA_INJUSTIFICADA', label: 'Falta Injustificada' },
  { value: 'SUSPENSAO', label: 'Suspensão' },
  { value: 'OUTRO', label: 'Outro' },
];

interface Leave {
  id: string;
  tipo: string;
  data_inicio: string;
  data_fim: string | null;
  motivo: string | null;
  cid: string | null;
  documento_numero: string | null;
  medico_nome: string | null;
  crm: string | null;
  observacoes: string | null;
  created_at: string;
}

const emptyForm = {
  tipo: '',
  data_inicio: '',
  data_fim: '',
  motivo: '',
  cid: '',
  documento_numero: '',
  medico_nome: '',
  crm: '',
  observacoes: '',
};

interface TabAfastamentosProps {
  employeeId?: string;
}

export function TabAfastamentos({ employeeId }: TabAfastamentosProps) {
  const { toast } = useToast();
  const { activeOrganizationId } = useOrganization();
  const [leaves, setLeaves] = useState<Leave[]>([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const loadLeaves = useCallback(async () => {
    if (!employeeId || !activeOrganizationId) return;
    const { data } = await supabase
      .from('employee_leaves')
      .select('*')
      .eq('organization_id', activeOrganizationId)
      .eq('employee_id', employeeId)
      .order('data_inicio', { ascending: false });
    setLeaves((data as Leave[]) || []);
  }, [activeOrganizationId, employeeId]);

  useEffect(() => {
    void loadLeaves();
  }, [loadLeaves]);

  const isActive = (leave: Leave) => {
    const today = new Date().toISOString().split('T')[0];
    return leave.data_inicio <= today && (!leave.data_fim || leave.data_fim >= today);
  };

  const openNew = () => {
    setEditingId(null);
    setForm(emptyForm);
    setDialogOpen(true);
  };

  const openEdit = (leave: Leave) => {
    setEditingId(leave.id);
    setForm({
      tipo: leave.tipo,
      data_inicio: leave.data_inicio,
      data_fim: leave.data_fim || '',
      motivo: leave.motivo || '',
      cid: leave.cid || '',
      documento_numero: leave.documento_numero || '',
      medico_nome: leave.medico_nome || '',
      crm: leave.crm || '',
      observacoes: leave.observacoes || '',
    });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!employeeId || !form.tipo || !form.data_inicio) {
      toast({ title: 'Preencha os campos obrigatórios', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      const payload = {
        organization_id: activeOrganizationId!,
        employee_id: employeeId,
        tipo: form.tipo,
        data_inicio: form.data_inicio,
        data_fim: form.data_fim || null,
        motivo: form.motivo || null,
        cid: form.cid || null,
        documento_numero: form.documento_numero || null,
        medico_nome: form.medico_nome || null,
        crm: form.crm || null,
        observacoes: form.observacoes || null,
      };

      if (editingId) {
        const { error } = await supabase
          .from('employee_leaves')
          .update(payload)
          .eq('organization_id', activeOrganizationId!)
          .eq('id', editingId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('employee_leaves').insert(payload);
        if (error) throw error;
      }
      toast({ title: editingId ? 'Afastamento atualizado' : 'Afastamento registrado' });
      setDialogOpen(false);
      loadLeaves();
    } catch (err: any) {
      toast({ title: 'Erro', description: err.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Deseja excluir este afastamento?')) return;
    const { error } = await supabase
      .from('employee_leaves')
      .delete()
      .eq('organization_id', activeOrganizationId!)
      .eq('id', id);
    if (error) {
      toast({ title: 'Erro ao excluir', variant: 'destructive' });
    } else {
      toast({ title: 'Afastamento excluído' });
      void loadLeaves();
    }
  };

  const tipoLabel = (tipo: string) => TIPOS_AFASTAMENTO.find(t => t.value === tipo)?.label || tipo;

  if (!employeeId) {
    return (
      <div className="text-center py-12 text-muted-foreground">
        <p>Salve o funcionário primeiro para gerenciar afastamentos.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
          Afastamentos
        </h3>
        <Button size="sm" type="button" onClick={openNew}>
          <Plus className="h-4 w-4 mr-1" /> Novo Afastamento
        </Button>
      </div>

      {leaves.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground border rounded-lg">
          <p>Nenhum afastamento registrado.</p>
        </div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Tipo</TableHead>
              <TableHead>Início</TableHead>
              <TableHead>Fim</TableHead>
              <TableHead>Motivo</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-[80px]">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {leaves.map((leave) => (
              <TableRow key={leave.id}>
                <TableCell className="font-medium">{tipoLabel(leave.tipo)}</TableCell>
                <TableCell>{format(new Date(leave.data_inicio + 'T00:00:00'), 'dd/MM/yyyy')}</TableCell>
                <TableCell>{leave.data_fim ? format(new Date(leave.data_fim + 'T00:00:00'), 'dd/MM/yyyy') : '—'}</TableCell>
                <TableCell className="max-w-[200px] truncate">{leave.motivo || '—'}</TableCell>
                <TableCell>
                  {isActive(leave) ? (
                    <Badge variant="destructive">Ativo</Badge>
                  ) : (
                    <Badge variant="outline">Encerrado</Badge>
                  )}
                </TableCell>
                <TableCell>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="icon" className="h-7 w-7" type="button" onClick={() => openEdit(leave)}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" type="button" onClick={() => handleDelete(leave.id)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingId ? 'Editar Afastamento' : 'Novo Afastamento'}</DialogTitle>
            <DialogDescription>Preencha os dados do afastamento do funcionário.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div>
              <Label>Tipo <span className="text-destructive">*</span></Label>
              <Select value={form.tipo} onValueChange={(v) => setForm({ ...form, tipo: v })}>
                <SelectTrigger><SelectValue placeholder="Selecione..." /></SelectTrigger>
                <SelectContent>
                  {TIPOS_AFASTAMENTO.map(t => (
                    <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Data Início <span className="text-destructive">*</span></Label>
                <Input type="date" value={form.data_inicio} onChange={(e) => setForm({ ...form, data_inicio: e.target.value })} />
              </div>
              <div>
                <Label>Data Fim</Label>
                <Input type="date" value={form.data_fim} onChange={(e) => setForm({ ...form, data_fim: e.target.value })} />
              </div>
            </div>
            <div>
              <Label>Motivo</Label>
              <Textarea value={form.motivo} onChange={(e) => setForm({ ...form, motivo: e.target.value })} rows={2} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>CID</Label>
                <Input value={form.cid} onChange={(e) => setForm({ ...form, cid: e.target.value })} placeholder="Código CID" />
              </div>
              <div>
                <Label>Nº Documento</Label>
                <Input value={form.documento_numero} onChange={(e) => setForm({ ...form, documento_numero: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Médico</Label>
                <Input value={form.medico_nome} onChange={(e) => setForm({ ...form, medico_nome: e.target.value })} />
              </div>
              <div>
                <Label>CRM</Label>
                <Input value={form.crm} onChange={(e) => setForm({ ...form, crm: e.target.value })} />
              </div>
            </div>
            <div>
              <Label>Observações</Label>
              <Textarea value={form.observacoes} onChange={(e) => setForm({ ...form, observacoes: e.target.value })} rows={2} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" type="button" onClick={() => setDialogOpen(false)}>Cancelar</Button>
            <Button type="button" onClick={handleSave} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
