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
import { Search, Plus, Trash2, Clock, MapPin } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Employee, Punch } from '@/types';
import { format, parseISO } from 'date-fns';
import { useToast } from '@/hooks/use-toast';

const Batidas = () => {
  const { toast } = useToast();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [punches, setPunches] = useState<Punch[]>([]);
  const [selectedEmployee, setSelectedEmployee] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);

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
    if (selectedEmployee && p.employee_id !== selectedEmployee) return false;
    if (searchTerm) {
      const emp = employees.find(e => e.id === p.employee_id);
      if (!emp?.nome.toLowerCase().includes(searchTerm.toLowerCase())) return false;
    }
    return true;
  });

  const getEmployeeName = (id: string) => {
    return employees.find(e => e.id === id)?.nome || 'Desconhecido';
  };

  const handleDelete = async (id: string) => {
    try {
      const { error } = await supabase.from('punches').delete().eq('id', id);
      if (error) throw error;
      setPunches(prev => prev.filter(p => p.id !== id));
      toast({ title: 'Batida excluída com sucesso' });
    } catch (err) {
      toast({ title: 'Erro ao excluir batida', variant: 'destructive' });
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
                            <Badge variant="outline" className="text-green-600">Sincronizado</Badge>
                          ) : (
                            <Badge variant="outline">Pendente</Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          {!punch.locked && (
                            <Button variant="ghost" size="icon" onClick={() => handleDelete(punch.id)}>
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
    </AppLayout>
  );
};

export default Batidas;
