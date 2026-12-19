import React, { useCallback, useState, useEffect } from 'react';
import { Separator } from '@/components/ui/separator';
import { useNavigate } from 'react-router-dom';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Users, Plus, Search, Pencil, UserMinus, Camera } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { useOrganization } from '@/contexts/OrganizationContext';
import { EmploymentHistory } from '@/components/EmploymentHistory';
import { employeeStatus } from '@/services/employeeStatus';

interface EmployeeRow {
  id: string;
  nome: string;
  cpf: string;
  matricula: string;
  empresa_id: string;
  departamento: string | null;
  facial_enabled: boolean;
  ativo: boolean;
  data_demissao: string | null;
}

export default function Funcionarios() {
  const navigate = useNavigate();
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [companies, setCompanies] = useState<{ id: string; nome: string }[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [historyEmployee, setHistoryEmployee] = useState<EmployeeRow | null>(null);
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const { toast } = useToast();
  const { activeOrganizationId } = useOrganization();

  const loadData = useCallback(async () => {
    const [empRes, compRes] = await Promise.all([
      supabase.from('employees').select('id, nome, cpf, matricula, empresa_id, departamento, facial_enabled, ativo, data_demissao').eq('organization_id', activeOrganizationId!).order('nome'),
      supabase.from('companies').select('id, nome').eq('organization_id', activeOrganizationId!).order('nome'),
    ]);
    setEmployees(empRes.data || []);
    setCompanies(compRes.data || []);
  }, [activeOrganizationId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const [dismissDialog, setDismissDialog] = useState<{ open: boolean; id: string; nome: string }>({ open: false, id: '', nome: '' });
  const [dismissDate, setDismissDate] = useState(new Date().toISOString().split('T')[0]);
  const [dismissReason, setDismissReason] = useState('');

  const handleDismiss = async () => {
    const { data, error } = await supabase.from('employees').update({
      ativo: false,
      data_demissao: dismissDate,
      motivo_demissao: dismissReason || 'Sem motivo informado',
    }).eq('organization_id', activeOrganizationId!).eq('id', dismissDialog.id).eq('ativo', true).select('id').maybeSingle();
    if (error || !data) {
      toast({ title: 'Erro', description: error?.message || 'Funcionário não encontrado ou já desligado.', variant: 'destructive' });
      return;
    }
    toast({ title: 'Funcionário dispensado', description: `${dismissDialog.nome} foi movido para Funcionários Demitidos.` });
    setDismissDialog({ open: false, id: '', nome: '' });
    setDismissReason('');
    loadData();
  };


  const getCompanyName = (id: string) => {
    return companies.find((c) => c.id === id)?.nome || '-';
  };

  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map((n) => n[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();
  };

  const filteredEmployees = employees.filter((e) => {
    const matchesSearch =
      e.nome.toLowerCase().includes(searchTerm.toLowerCase()) ||
      e.cpf.includes(searchTerm) ||
      e.matricula.includes(searchTerm);
    const matchesStatus =
      filterStatus === 'all' ||
      filterStatus === employeeStatus(e);
    return matchesSearch && matchesStatus;
  });

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground flex items-center gap-2"><Users className="w-6 h-6" />Funcionários</h1>
            <p className="text-muted-foreground">Gerencie os funcionários cadastrados no sistema</p>
          </div>
          <Button onClick={() => navigate('/cadastros/funcionarios/novo')}>
            <Plus className="w-4 h-4 mr-2" />Novo Funcionário
          </Button>
        </div>

        <Separator />

        <Card className="employee-directory-card">
          <CardHeader className="pb-3">
            <div className="employee-directory-filters">
              <div className="relative flex-1 max-w-sm">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  placeholder="Buscar por nome, CPF ou matrícula..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9"
                />
              </div>
              <Select value={filterStatus} onValueChange={setFilterStatus}>
                <SelectTrigger className="w-[150px]">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos</SelectItem>
                  <SelectItem value="ativo">Ativos</SelectItem>
                  <SelectItem value="inativo">Inativos</SelectItem>
                  <SelectItem value="desligado">Desligados</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            <Table className="employee-directory-table">
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead>Funcionário</TableHead>
                  <TableHead>Matrícula</TableHead>
                  <TableHead>CPF</TableHead>
                  <TableHead>Empresa</TableHead>
                  <TableHead>Departamento</TableHead>
                  <TableHead>Biometria</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-[100px]">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredEmployees.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={8}
                      className="text-center text-muted-foreground py-8"
                    >
                      <Users className="w-12 h-12 mx-auto mb-2 opacity-20" />
                      Nenhum funcionário encontrado
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredEmployees.map((emp) => (
                    <TableRow key={emp.id} className="hover:bg-muted/30">
                      <TableCell data-label="Funcionário">
                        <div className="flex items-center gap-3">
                          <Avatar className="w-8 h-8">
                            <AvatarFallback className="text-xs">
                              {getInitials(emp.nome)}
                            </AvatarFallback>
                          </Avatar>
                          <div className="employee-directory-name">
                            <span className="font-medium">{emp.nome}</span>
                            <small className="employee-directory-context">
                              {getCompanyName(emp.empresa_id)}
                              {emp.departamento ? ` · ${emp.departamento}` : ''}
                            </small>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell data-label="Matrícula">{emp.matricula}</TableCell>
                      <TableCell data-label="CPF">{emp.cpf}</TableCell>
                      <TableCell data-label="Empresa">{getCompanyName(emp.empresa_id)}</TableCell>
                      <TableCell data-label="Departamento">{emp.departamento || '-'}</TableCell>
                      <TableCell data-label="Biometria">
                        {emp.facial_enabled ? (
                          <Badge variant="outline" className="text-primary border-primary/30">
                            <Camera className="w-3 h-3 mr-1" />
                            Ativo
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-muted-foreground">
                            Desativado
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell data-label="Status">
                        {emp.ativo ? (
                          <Badge className="bg-primary/10 text-primary hover:bg-primary/20">
                            Ativo
                          </Badge>
                        ) : (
                          <Badge variant="secondary">{employeeStatus(emp) === 'desligado' ? 'Desligado' : 'Inativo'}</Badge>
                        )}
                      </TableCell>
                      <TableCell data-label="Ações">
                        <div className="flex items-center gap-1">
                          <Button variant="ghost" size="sm" onClick={() => setHistoryEmployee(emp)}>Histórico</Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Editar ${emp.nome}`}
                            title="Editar funcionário"
                            onClick={() =>
                              navigate(`/cadastros/funcionarios/${emp.id}`)
                            }
                          >
                            <Pencil className="w-4 h-4" />
                          </Button>
                          {emp.ativo && (
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Desligar ${emp.nome}`}
                              title="Dispensar/Demitir"
                              onClick={() => setDismissDialog({ open: true, id: emp.id, nome: emp.nome })}
                            >
                              <UserMinus className="w-4 h-4 text-destructive" />
                            </Button>
                          )}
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

      <Dialog open={Boolean(historyEmployee)} onOpenChange={open => { if (!open) setHistoryEmployee(null); }}>
        <DialogContent><DialogHeader><DialogTitle>Histórico de {historyEmployee?.nome}</DialogTitle><DialogDescription>Alterações de vínculo registradas pelo sistema.</DialogDescription></DialogHeader>{historyEmployee && activeOrganizationId && <EmploymentHistory employeeId={historyEmployee.id} organizationId={activeOrganizationId} />}</DialogContent>
      </Dialog>
      <Dialog open={dismissDialog.open} onOpenChange={(open) => { if (!open) setDismissDialog({ open: false, id: '', nome: '' }); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Dispensar Funcionário</DialogTitle>
            <DialogDescription>O funcionário será movido para a seção de Funcionários Demitidos. Todos os dados serão preservados conforme CLT Art. 11.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <p className="font-medium">{dismissDialog.nome}</p>
            <div className="space-y-2">
              <Label>Data da Demissão</Label>
              <Input type="date" value={dismissDate} onChange={e => setDismissDate(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Motivo</Label>
              <Textarea placeholder="Informe o motivo da demissão..." value={dismissReason} onChange={e => setDismissReason(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDismissDialog({ open: false, id: '', nome: '' })}>Cancelar</Button>
            <Button variant="destructive" onClick={handleDismiss}>Confirmar Demissão</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
