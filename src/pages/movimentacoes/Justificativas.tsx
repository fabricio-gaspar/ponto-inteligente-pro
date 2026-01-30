import React, { useState, useEffect } from 'react';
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
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  FileText,
  Plus,
  Search,
  CheckCircle,
  XCircle,
  Clock,
  Paperclip,
  Pencil,
  Trash2,
} from 'lucide-react';
import { getEmployees } from '@/services/databaseService';
import { useToast } from '@/hooks/use-toast';

interface Justificativa {
  id: string;
  funcionario_id: string;
  funcionario: string;
  motivo: string;
  dataInicio: string;
  dataFim: string;
  status: 'PENDENTE' | 'APROVADO' | 'REJEITADO';
  observacao: string;
  anexo?: string;
}

const STORAGE_KEY = 'pontoweb_justificativas';

const MOTIVOS = [
  'Atestado Médico',
  'Falta Justificada',
  'Licença',
  'Folga Compensatória',
  'Abono',
  'Outros',
];

const getJustificativas = (): Justificativa[] => {
  const data = localStorage.getItem(STORAGE_KEY);
  return data ? JSON.parse(data) : [];
};

const saveJustificativas = (justificativas: Justificativa[]): void => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(justificativas));
};

export default function Justificativas() {
  const [justificativas, setJustificativas] = useState<Justificativa[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingJustificativa, setEditingJustificativa] = useState<Justificativa | null>(null);
  const { toast } = useToast();

  const employees = getEmployees();

  const [formData, setFormData] = useState({
    funcionario_id: '',
    motivo: '',
    dataInicio: '',
    dataFim: '',
    status: 'PENDENTE' as 'PENDENTE' | 'APROVADO' | 'REJEITADO',
    observacao: '',
  });

  useEffect(() => {
    loadJustificativas();
  }, []);

  const loadJustificativas = () => {
    setJustificativas(getJustificativas());
  };

  const resetForm = () => {
    setFormData({
      funcionario_id: '',
      motivo: '',
      dataInicio: '',
      dataFim: '',
      status: 'PENDENTE',
      observacao: '',
    });
    setEditingJustificativa(null);
  };

  const handleOpenDialog = (justificativa?: Justificativa) => {
    if (justificativa) {
      setEditingJustificativa(justificativa);
      setFormData({
        funcionario_id: justificativa.funcionario_id,
        motivo: justificativa.motivo,
        dataInicio: justificativa.dataInicio,
        dataFim: justificativa.dataFim,
        status: justificativa.status,
        observacao: justificativa.observacao,
      });
    } else {
      resetForm();
    }
    setIsDialogOpen(true);
  };

  const handleSave = () => {
    if (!formData.funcionario_id || !formData.motivo || !formData.dataInicio || !formData.dataFim) {
      toast({
        title: 'Campos obrigatórios',
        description: 'Preencha todos os campos obrigatórios.',
        variant: 'destructive',
      });
      return;
    }

    const funcionario = employees.find(e => e.id === formData.funcionario_id);
    const allJustificativas = getJustificativas();

    if (editingJustificativa) {
      const index = allJustificativas.findIndex(j => j.id === editingJustificativa.id);
      if (index >= 0) {
        allJustificativas[index] = {
          ...editingJustificativa,
          ...formData,
          funcionario: funcionario?.nome || '',
        };
      }
      toast({
        title: 'Justificativa atualizada',
        description: 'A justificativa foi atualizada com sucesso.',
      });
    } else {
      const newJustificativa: Justificativa = {
        id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        ...formData,
        funcionario: funcionario?.nome || '',
      };
      allJustificativas.push(newJustificativa);
      toast({
        title: 'Justificativa registrada',
        description: 'A justificativa foi registrada com sucesso.',
      });
    }

    saveJustificativas(allJustificativas);
    loadJustificativas();
    setIsDialogOpen(false);
    resetForm();
  };

  const handleDelete = (id: string) => {
    if (!window.confirm('Tem certeza que deseja excluir esta justificativa?')) return;
    
    const allJustificativas = getJustificativas().filter(j => j.id !== id);
    saveJustificativas(allJustificativas);
    loadJustificativas();
    toast({
      title: 'Justificativa excluída',
      description: 'A justificativa foi excluída com sucesso.',
    });
  };

  const handleChangeStatus = (id: string, status: 'APROVADO' | 'REJEITADO') => {
    const allJustificativas = getJustificativas();
    const index = allJustificativas.findIndex(j => j.id === id);
    if (index >= 0) {
      allJustificativas[index].status = status;
      saveJustificativas(allJustificativas);
      loadJustificativas();
      toast({
        title: status === 'APROVADO' ? 'Justificativa aprovada' : 'Justificativa rejeitada',
        description: `A justificativa foi ${status === 'APROVADO' ? 'aprovada' : 'rejeitada'} com sucesso.`,
      });
    }
  };

  const getStatusBadge = (status: Justificativa['status']) => {
    switch (status) {
      case 'APROVADO':
        return (
          <Badge className="bg-green-100 text-green-700">
            <CheckCircle className="w-3 h-3 mr-1" />
            Aprovado
          </Badge>
        );
      case 'REJEITADO':
        return (
          <Badge className="bg-red-100 text-red-700">
            <XCircle className="w-3 h-3 mr-1" />
            Rejeitado
          </Badge>
        );
      default:
        return (
          <Badge className="bg-yellow-100 text-yellow-700">
            <Clock className="w-3 h-3 mr-1" />
            Pendente
          </Badge>
        );
    }
  };

  const formatDate = (date: string) => {
    return new Date(date).toLocaleDateString('pt-BR');
  };

  const filteredJustificativas = justificativas.filter((j) => {
    const matchesSearch = j.funcionario
      .toLowerCase()
      .includes(searchTerm.toLowerCase());
    const matchesStatus = filterStatus === 'all' || j.status === filterStatus;
    return matchesSearch && matchesStatus;
  });

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Justificativas</h1>
            <p className="text-muted-foreground">
              Gerencie as justificativas de ausência dos funcionários
            </p>
          </div>
          <Dialog open={isDialogOpen} onOpenChange={(open) => {
            setIsDialogOpen(open);
            if (!open) resetForm();
          }}>
            <DialogTrigger asChild>
              <Button onClick={() => handleOpenDialog()}>
                <Plus className="w-4 h-4 mr-2" />
                Nova Justificativa
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle>
                  {editingJustificativa ? 'Editar Justificativa' : 'Registrar Justificativa'}
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Funcionário</Label>
                  <Select
                    value={formData.funcionario_id}
                    onValueChange={(value) => setFormData({ ...formData, funcionario_id: value })}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione o funcionário" />
                    </SelectTrigger>
                    <SelectContent>
                      {employees.filter(e => e.ativo).map((emp) => (
                        <SelectItem key={emp.id} value={emp.id}>
                          {emp.nome}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>Motivo</Label>
                  <Select
                    value={formData.motivo}
                    onValueChange={(value) => setFormData({ ...formData, motivo: value })}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione o motivo" />
                    </SelectTrigger>
                    <SelectContent>
                      {MOTIVOS.map((motivo) => (
                        <SelectItem key={motivo} value={motivo}>
                          {motivo}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Data Início</Label>
                    <Input
                      type="date"
                      value={formData.dataInicio}
                      onChange={(e) => setFormData({ ...formData, dataInicio: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Data Fim</Label>
                    <Input
                      type="date"
                      value={formData.dataFim}
                      onChange={(e) => setFormData({ ...formData, dataFim: e.target.value })}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Observação</Label>
                  <Textarea
                    placeholder="Descreva o motivo da ausência..."
                    rows={3}
                    value={formData.observacao}
                    onChange={(e) => setFormData({ ...formData, observacao: e.target.value })}
                  />
                </div>

                <div className="space-y-2">
                  <Label>Anexo (opcional)</Label>
                  <Input type="file" />
                </div>

                <div className="flex justify-end gap-2 pt-4">
                  <Button
                    variant="outline"
                    onClick={() => {
                      setIsDialogOpen(false);
                      resetForm();
                    }}
                  >
                    Cancelar
                  </Button>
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
                <Input
                  placeholder="Buscar funcionário..."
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
                  <SelectItem value="PENDENTE">Pendentes</SelectItem>
                  <SelectItem value="APROVADO">Aprovados</SelectItem>
                  <SelectItem value="REJEITADO">Rejeitados</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Funcionário</TableHead>
                  <TableHead>Motivo</TableHead>
                  <TableHead>Período</TableHead>
                  <TableHead>Observação</TableHead>
                  <TableHead>Anexo</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-[140px]">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredJustificativas.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={7}
                      className="text-center text-muted-foreground py-8"
                    >
                      <FileText className="w-12 h-12 mx-auto mb-2 opacity-20" />
                      Nenhuma justificativa encontrada
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredJustificativas.map((just) => (
                    <TableRow key={just.id}>
                      <TableCell className="font-medium">
                        {just.funcionario}
                      </TableCell>
                      <TableCell>{just.motivo}</TableCell>
                      <TableCell>
                        {formatDate(just.dataInicio)}
                        {just.dataInicio !== just.dataFim && (
                          <> até {formatDate(just.dataFim)}</>
                        )}
                      </TableCell>
                      <TableCell className="max-w-[200px] truncate">
                        {just.observacao}
                      </TableCell>
                      <TableCell>
                        {just.anexo ? (
                          <Button variant="ghost" size="sm">
                            <Paperclip className="w-4 h-4 mr-1" />
                            {just.anexo}
                          </Button>
                        ) : (
                          <span className="text-muted-foreground">-</span>
                        )}
                      </TableCell>
                      <TableCell>{getStatusBadge(just.status)}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          {just.status === 'PENDENTE' && (
                            <>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleChangeStatus(just.id, 'APROVADO')}
                                title="Aprovar"
                              >
                                <CheckCircle className="w-4 h-4 text-green-600" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleChangeStatus(just.id, 'REJEITADO')}
                                title="Rejeitar"
                              >
                                <XCircle className="w-4 h-4 text-red-600" />
                              </Button>
                            </>
                          )}
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleOpenDialog(just)}
                          >
                            <Pencil className="w-4 h-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDelete(just.id)}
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
