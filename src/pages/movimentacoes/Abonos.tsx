import React, { useState } from 'react';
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
import { Gift, Plus, Search } from 'lucide-react';

interface Abono {
  id: string;
  funcionario: string;
  tipo: 'ABONO' | 'COMPENSACAO';
  data: string;
  horas: string;
  motivo: string;
}

const mockAbonos: Abono[] = [
  {
    id: '1',
    funcionario: 'João Silva',
    tipo: 'ABONO',
    data: '2026-01-20',
    horas: '02:00',
    motivo: 'Compensação de horas extras',
  },
  {
    id: '2',
    funcionario: 'Maria Santos',
    tipo: 'COMPENSACAO',
    data: '2026-01-22',
    horas: '04:00',
    motivo: 'Banco de horas',
  },
];

export default function Abonos() {
  const [abonos] = useState<Abono[]>(mockAbonos);
  const [searchTerm, setSearchTerm] = useState('');
  const [isDialogOpen, setIsDialogOpen] = useState(false);

  const filteredAbonos = abonos.filter((a) =>
    a.funcionario.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Abonos e Compensações</h1>
            <p className="text-muted-foreground">
              Registre abonos de horas e compensações de banco
            </p>
          </div>
          <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="w-4 h-4 mr-2" />
                Novo Abono
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Registrar Abono/Compensação</DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Funcionário</Label>
                  <Select>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione o funcionário" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1">João Silva</SelectItem>
                      <SelectItem value="2">Maria Santos</SelectItem>
                      <SelectItem value="3">Pedro Oliveira</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>Tipo</Label>
                  <Select>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione o tipo" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ABONO">Abono de Horas</SelectItem>
                      <SelectItem value="COMPENSACAO">Compensação de Banco</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Data</Label>
                    <Input type="date" />
                  </div>
                  <div className="space-y-2">
                    <Label>Horas</Label>
                    <Input type="time" />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Motivo</Label>
                  <Textarea placeholder="Descreva o motivo..." rows={3} />
                </div>

                <div className="flex justify-end gap-2 pt-4">
                  <Button
                    variant="outline"
                    onClick={() => setIsDialogOpen(false)}
                  >
                    Cancelar
                  </Button>
                  <Button>Salvar</Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        <Card>
          <CardHeader className="pb-3">
            <div className="relative max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Buscar funcionário..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Funcionário</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Data</TableHead>
                  <TableHead>Horas</TableHead>
                  <TableHead>Motivo</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredAbonos.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={5}
                      className="text-center text-muted-foreground py-8"
                    >
                      <Gift className="w-12 h-12 mx-auto mb-2 opacity-20" />
                      Nenhum abono encontrado
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredAbonos.map((abono) => (
                    <TableRow key={abono.id}>
                      <TableCell className="font-medium">
                        {abono.funcionario}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            abono.tipo === 'ABONO' ? 'default' : 'secondary'
                          }
                        >
                          {abono.tipo === 'ABONO' ? 'Abono' : 'Compensação'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {new Date(abono.data).toLocaleDateString('pt-BR')}
                      </TableCell>
                      <TableCell>{abono.horas}</TableCell>
                      <TableCell>{abono.motivo}</TableCell>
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
