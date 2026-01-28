import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Users, Plus, Search, Pencil, Trash2, Camera, Upload } from 'lucide-react';
import {
  getEmployees,
  deleteEmployee,
  getCompanies,
  seedFuncionariosCliente,
} from '@/services/databaseService';
import { Employee, Company } from '@/types';
import { useToast } from '@/hooks/use-toast';

export default function Funcionarios() {
  const navigate = useNavigate();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const { toast } = useToast();

  useEffect(() => {
    loadData();
  }, []);

  const loadData = () => {
    setEmployees(getEmployees());
    setCompanies(getCompanies());
  };

  const handleDelete = (id: string) => {
    if (window.confirm('Tem certeza que deseja excluir este funcionário?')) {
      deleteEmployee(id);
      toast({
        title: 'Funcionário excluído',
        description: 'O funcionário foi removido com sucesso.',
      });
      loadData();
    }
  };

  const handleImportFuncionarios = () => {
    const result = seedFuncionariosCliente();
    toast({
      title: 'Importação concluída',
      description: `${result.created} funcionários cadastrados. ${result.skipped} ignorados (duplicatas).`,
    });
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
      (filterStatus === 'ativo' && e.ativo) ||
      (filterStatus === 'inativo' && !e.ativo);
    return matchesSearch && matchesStatus;
  });

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Funcionários</h1>
            <p className="text-muted-foreground">
              Gerencie os funcionários cadastrados no sistema
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={handleImportFuncionarios}>
              <Upload className="w-4 h-4 mr-2" />
              Importar 32 Funcionários
            </Button>
            <Button onClick={() => navigate('/cadastros/funcionarios/novo')}>
              <Plus className="w-4 h-4 mr-2" />
              Novo Funcionário
            </Button>
          </div>
        </div>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center gap-4">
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
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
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
                    <TableRow key={emp.id}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <Avatar className="w-8 h-8">
                            <AvatarImage src={emp.foto_base64} />
                            <AvatarFallback className="text-xs">
                              {getInitials(emp.nome)}
                            </AvatarFallback>
                          </Avatar>
                          <span className="font-medium">{emp.nome}</span>
                        </div>
                      </TableCell>
                      <TableCell>{emp.matricula}</TableCell>
                      <TableCell>{emp.cpf}</TableCell>
                      <TableCell>{getCompanyName(emp.empresa_id)}</TableCell>
                      <TableCell>{emp.departamento || '-'}</TableCell>
                      <TableCell>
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
                      <TableCell>
                        {emp.ativo ? (
                          <Badge className="bg-primary/10 text-primary hover:bg-primary/20">
                            Ativo
                          </Badge>
                        ) : (
                          <Badge variant="secondary">Inativo</Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() =>
                              navigate(`/cadastros/funcionarios/${emp.id}`)
                            }
                          >
                            <Pencil className="w-4 h-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDelete(emp.id)}
                          >
                            <Trash2 className="w-4 h-4 text-destructive" />
                          </Button>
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
