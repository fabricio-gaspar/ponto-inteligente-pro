import React, { useCallback, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { UserX, Search, Eye, RotateCcw, Calendar, FileText } from 'lucide-react';
import { Separator } from '@/components/ui/separator';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { useOrganization } from '@/contexts/OrganizationContext';
import { EmploymentHistory } from '@/components/EmploymentHistory';

interface DismissedEmployee {
  id: string;
  nome: string;
  cpf: string;
  matricula: string;
  empresa_id: string;
  departamento: string | null;
  funcao: string | null;
  data_admissao: string | null;
  data_demissao: string | null;
  motivo_demissao: string | null;
  foto_base64: string | null;
}

export default function FuncionariosDemitidos() {
  const navigate = useNavigate();
  const [employees, setEmployees] = useState<DismissedEmployee[]>([]);
  const [companies, setCompanies] = useState<{ id: string; nome: string }[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedEmployee, setSelectedEmployee] = useState<DismissedEmployee | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const { toast } = useToast();
  const { activeOrganizationId } = useOrganization();

  const loadData = useCallback(async () => {
    const [empRes, compRes] = await Promise.all([
      supabase.from('employees')
        .select('id, nome, cpf, matricula, empresa_id, departamento, funcao, data_admissao, data_demissao, motivo_demissao, foto_base64')
        .eq('organization_id', activeOrganizationId!)
        .eq('ativo', false)
        .not('data_demissao', 'is', null)
        .order('data_demissao', { ascending: false }),
      supabase.from('companies').select('id, nome').eq('organization_id', activeOrganizationId!).order('nome'),
    ]);
    setEmployees(empRes.data || []);
    setCompanies(compRes.data || []);
  }, [activeOrganizationId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleReactivate = async (id: string) => {
    if (!window.confirm('Deseja reativar este funcionário? Ele voltará à listagem de funcionários ativos.')) return;
    const { data, error } = await supabase.from('employees').update({
      ativo: true, data_demissao: null, motivo_demissao: null,
    }).eq('organization_id', activeOrganizationId!).eq('id', id).eq('ativo', false).select('id').maybeSingle();
    if (error || !data) {
      toast({ title: 'Erro', description: error?.message || 'Funcionário não encontrado ou já reativado.', variant: 'destructive' });
      return;
    }
    toast({ title: 'Funcionário reativado', description: 'O funcionário foi reativado com sucesso.' });
    setShowDetails(false);
    loadData();
  };

  const getCompanyName = (id: string) => companies.find(c => c.id === id)?.nome || '-';
  const getInitials = (name: string) => name.split(' ').map(n => n[0]).slice(0, 2).join('').toUpperCase();

  const filtered = employees.filter(e =>
    e.nome.toLowerCase().includes(searchTerm.toLowerCase()) ||
    e.cpf.includes(searchTerm) ||
    e.matricula.includes(searchTerm)
  );

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <UserX className="w-6 h-6" /> Funcionários Demitidos
          </h1>
          <p className="text-muted-foreground">Consulte os funcionários desligados e os dados informados no cadastro.</p>
        </div>

        <Separator />

        <Card className="shadow-sm">
          <CardHeader className="pb-3">
            <div className="relative max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input placeholder="Buscar por nome, CPF ou matrícula..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} className="pl-9" />
            </div>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead>Funcionário</TableHead>
                  <TableHead>Matrícula</TableHead>
                  <TableHead>CPF</TableHead>
                  <TableHead>Empresa</TableHead>
                  <TableHead>Data Demissão</TableHead>
                  <TableHead>Motivo</TableHead>
                  <TableHead className="w-[120px]">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center text-muted-foreground py-8">
                      <UserX className="w-12 h-12 mx-auto mb-2 opacity-20" />
                      Nenhum funcionário demitido encontrado
                    </TableCell>
                  </TableRow>
                ) : filtered.map(emp => (
                  <TableRow key={emp.id}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <Avatar className="w-8 h-8">
                          <AvatarImage src={emp.foto_base64 || undefined} />
                          <AvatarFallback className="text-xs">{getInitials(emp.nome)}</AvatarFallback>
                        </Avatar>
                        <span className="font-medium">{emp.nome}</span>
                      </div>
                    </TableCell>
                    <TableCell>{emp.matricula}</TableCell>
                    <TableCell>{emp.cpf}</TableCell>
                    <TableCell>{getCompanyName(emp.empresa_id)}</TableCell>
                    <TableCell>
                      {emp.data_demissao ? new Date(emp.data_demissao + 'T00:00:00').toLocaleDateString('pt-BR') : '-'}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary" className="max-w-[150px] truncate">
                        {emp.motivo_demissao || 'Não informado'}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <Button variant="ghost" size="icon" title="Ver Histórico" onClick={() => { setSelectedEmployee(emp); setShowDetails(true); }}>
                          <Eye className="w-4 h-4" />
                        </Button>
                        <Button variant="ghost" size="icon" title="Reativar" onClick={() => handleReactivate(emp.id)}>
                          <RotateCcw className="w-4 h-4 text-primary" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      <Dialog open={showDetails} onOpenChange={setShowDetails}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><FileText className="w-5 h-5" /> Histórico do Funcionário</DialogTitle>
            <DialogDescription>Dados preservados para fins legais e trabalhistas</DialogDescription>
          </DialogHeader>
          {selectedEmployee && (
            <div className="space-y-4">
              <div className="flex items-center gap-4">
                <Avatar className="w-16 h-16">
                  <AvatarImage src={selectedEmployee.foto_base64 || undefined} />
                  <AvatarFallback>{getInitials(selectedEmployee.nome)}</AvatarFallback>
                </Avatar>
                <div>
                  <h3 className="text-lg font-semibold">{selectedEmployee.nome}</h3>
                  <p className="text-sm text-muted-foreground">{selectedEmployee.funcao || 'Sem função definida'}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div><span className="text-muted-foreground">CPF:</span> <span className="font-medium">{selectedEmployee.cpf}</span></div>
                <div><span className="text-muted-foreground">Matrícula:</span> <span className="font-medium">{selectedEmployee.matricula}</span></div>
                <div><span className="text-muted-foreground">Empresa:</span> <span className="font-medium">{getCompanyName(selectedEmployee.empresa_id)}</span></div>
                <div><span className="text-muted-foreground">Departamento:</span> <span className="font-medium">{selectedEmployee.departamento || '-'}</span></div>
                <div><span className="text-muted-foreground">Admissão:</span> <span className="font-medium">{selectedEmployee.data_admissao ? new Date(selectedEmployee.data_admissao + 'T00:00:00').toLocaleDateString('pt-BR') : '-'}</span></div>
                <div><span className="text-muted-foreground">Demissão:</span> <span className="font-medium">{selectedEmployee.data_demissao ? new Date(selectedEmployee.data_demissao + 'T00:00:00').toLocaleDateString('pt-BR') : '-'}</span></div>
              </div>
              <div>
                <span className="text-sm text-muted-foreground">Motivo:</span>
                <p className="text-sm font-medium mt-1">{selectedEmployee.motivo_demissao || 'Não informado'}</p>
              </div>
              {activeOrganizationId && <EmploymentHistory employeeId={selectedEmployee.id} organizationId={activeOrganizationId} />}
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => navigate('/relatorios/espelho', { state: { employeeId: selectedEmployee.id } })}>
                  <Calendar className="w-4 h-4 mr-1" /> Ver Espelho de Ponto
                </Button>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDetails(false)}>Fechar</Button>
            {selectedEmployee && (
              <Button onClick={() => handleReactivate(selectedEmployee.id)}>
                <RotateCcw className="w-4 h-4 mr-2" /> Reativar Funcionário
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
