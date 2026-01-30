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
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  Clock,
  Search,
  MapPin,
  Camera,
  Monitor,
  Smartphone,
  Filter,
  Eye,
  CheckCircle2,
  XCircle,
  Download,
} from 'lucide-react';
import { format, parseISO, startOfMonth, endOfMonth } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { getPunches, getEmployees } from '@/services/databaseService';
import { Employee, Punch } from '@/types';
import { useToast } from '@/hooks/use-toast';

interface PunchWithEmployee extends Punch {
  employee?: Employee;
}

export default function Batidas() {
  const [punches, setPunches] = useState<PunchWithEmployee[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<string>('all');
  const [filterEmployee, setFilterEmployee] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState(
    format(startOfMonth(new Date()), 'yyyy-MM-dd')
  );
  const [dateTo, setDateTo] = useState(
    format(endOfMonth(new Date()), 'yyyy-MM-dd')
  );
  const [selectedPunch, setSelectedPunch] = useState<PunchWithEmployee | null>(
    null
  );
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    loadData();
  }, []);

  const loadData = () => {
    const allPunches = getPunches();
    const allEmployees = getEmployees();
    setEmployees(allEmployees);

    // Enriquecer punches com dados do funcionário
    const enrichedPunches = allPunches.map((punch) => ({
      ...punch,
      employee: allEmployees.find((e) => e.id === punch.employee_id),
    }));

    setPunches(enrichedPunches);
  };

  const getTypeLabel = (type: string) => {
    switch (type) {
      case 'ENTRADA':
        return { label: 'Entrada', color: 'bg-green-100 text-green-700' };
      case 'SAIDA':
        return { label: 'Saída', color: 'bg-red-100 text-red-700' };
      case 'INICIO_INTERVALO':
        return { label: 'Início Intervalo', color: 'bg-yellow-100 text-yellow-700' };
      case 'FIM_INTERVALO':
        return { label: 'Fim Intervalo', color: 'bg-blue-100 text-blue-700' };
      default:
        return { label: type, color: 'bg-gray-100 text-gray-700' };
    }
  };

  const getOriginIcon = (deviceId?: string) => {
    if (deviceId?.includes('kiosk')) {
      return <Monitor className="w-4 h-4 text-muted-foreground" />;
    }
    return <Smartphone className="w-4 h-4 text-muted-foreground" />;
  };

  const getInitials = (name?: string) => {
    if (!name) return '??';
    return name
      .split(' ')
      .map((n) => n[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();
  };

  const handleExport = () => {
    const rows = [
      ['Funcionário', 'Matrícula', 'Data/Hora', 'Tipo', 'Origem', 'Latitude', 'Longitude', 'Status'].join(';'),
      ...filteredPunches.map(p => [
        p.employee?.nome || 'Desconhecido',
        p.employee?.matricula || '',
        format(parseISO(p.timestamp), 'dd/MM/yyyy HH:mm:ss'),
        getTypeLabel(p.type).label,
        p.device_id?.includes('kiosk') ? 'Quiosque' : 'App',
        p.lat?.toFixed(6) || '',
        p.lng?.toFixed(6) || '',
        p.synced ? 'Sincronizado' : 'Pendente',
      ].join(';'))
    ];

    const csv = rows.join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `batidas_${dateFrom}_${dateTo}.csv`;
    a.click();
    URL.revokeObjectURL(url);

    toast({
      title: 'Exportação concluída',
      description: `${filteredPunches.length} batidas exportadas com sucesso.`,
    });
  };

  const filteredPunches = punches
    .filter((p) => {
      const matchesSearch =
        p.employee?.nome.toLowerCase().includes(searchTerm.toLowerCase()) ||
        p.employee?.matricula.includes(searchTerm);
      const matchesType = filterType === 'all' || p.type === filterType;
      const matchesEmployee =
        filterEmployee === 'all' || p.employee_id === filterEmployee;
      const punchDate = p.timestamp.split('T')[0];
      const matchesDate = punchDate >= dateFrom && punchDate <= dateTo;
      return matchesSearch && matchesType && matchesEmployee && matchesDate;
    })
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));

  const openDetail = (punch: PunchWithEmployee) => {
    setSelectedPunch(punch);
    setIsDetailOpen(true);
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Batidas</h1>
            <p className="text-muted-foreground">
              Visualize todas as marcações de ponto registradas
            </p>
          </div>
          <Button variant="outline" onClick={handleExport}>
            <Download className="w-4 h-4 mr-2" />
            Exportar
          </Button>
        </div>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  placeholder="Buscar funcionário..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9"
                />
              </div>

              <div className="flex items-center gap-2">
                <Input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="w-[140px]"
                />
                <span className="text-muted-foreground">até</span>
                <Input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="w-[140px]"
                />
              </div>

              <Select value={filterType} onValueChange={setFilterType}>
                <SelectTrigger className="w-[150px]">
                  <Filter className="w-4 h-4 mr-2" />
                  <SelectValue placeholder="Tipo" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos os tipos</SelectItem>
                  <SelectItem value="ENTRADA">Entrada</SelectItem>
                  <SelectItem value="SAIDA">Saída</SelectItem>
                  <SelectItem value="INICIO_INTERVALO">Início Intervalo</SelectItem>
                  <SelectItem value="FIM_INTERVALO">Fim Intervalo</SelectItem>
                </SelectContent>
              </Select>

              <Select value={filterEmployee} onValueChange={setFilterEmployee}>
                <SelectTrigger className="w-[180px]">
                  <SelectValue placeholder="Funcionário" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos</SelectItem>
                  {employees.map((emp) => (
                    <SelectItem key={emp.id} value={emp.id}>
                      {emp.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Funcionário</TableHead>
                  <TableHead>Data/Hora</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Origem</TableHead>
                  <TableHead>Localização</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-[80px]">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredPunches.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={7}
                      className="text-center text-muted-foreground py-8"
                    >
                      <Clock className="w-12 h-12 mx-auto mb-2 opacity-20" />
                      Nenhuma batida encontrada no período
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredPunches.map((punch) => {
                    const typeInfo = getTypeLabel(punch.type);
                    return (
                      <TableRow key={punch.id}>
                        <TableCell>
                          <div className="flex items-center gap-3">
                            <Avatar className="w-8 h-8">
                              <AvatarFallback className="text-xs">
                                {getInitials(punch.employee?.nome)}
                              </AvatarFallback>
                            </Avatar>
                            <div>
                              <p className="font-medium text-sm">
                                {punch.employee?.nome || 'Desconhecido'}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                Mat: {punch.employee?.matricula}
                              </p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div>
                            <p className="font-medium">
                              {format(parseISO(punch.timestamp), 'HH:mm:ss')}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {format(parseISO(punch.timestamp), "dd/MM/yyyy", {
                                locale: ptBR,
                              })}
                            </p>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge className={typeInfo.color} variant="secondary">
                            {typeInfo.label}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            {getOriginIcon(punch.device_id)}
                            <span className="text-sm text-muted-foreground">
                              {punch.device_id?.includes('kiosk')
                                ? 'Quiosque'
                                : 'App'}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell>
                          {punch.lat && punch.lng ? (
                            <div className="flex items-center gap-1 text-sm">
                              <MapPin className="w-3 h-3 text-green-600" />
                              <span className="text-muted-foreground">
                                {punch.lat.toFixed(4)}, {punch.lng.toFixed(4)}
                              </span>
                            </div>
                          ) : (
                            <span className="text-muted-foreground text-sm">
                              Sem localização
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          {punch.synced ? (
                            <div className="flex items-center gap-1 text-green-600">
                              <CheckCircle2 className="w-4 h-4" />
                              <span className="text-xs">Sincronizado</span>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1 text-yellow-600">
                              <XCircle className="w-4 h-4" />
                              <span className="text-xs">Pendente</span>
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => openDetail(punch)}
                          >
                            <Eye className="w-4 h-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      {/* Modal de Detalhes */}
      <Dialog open={isDetailOpen} onOpenChange={setIsDetailOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Detalhes da Batida</DialogTitle>
          </DialogHeader>
          {selectedPunch && (
            <div className="space-y-4">
              <div className="flex items-center gap-3 p-3 bg-muted rounded-lg">
                <Avatar className="w-12 h-12">
                  <AvatarFallback>
                    {getInitials(selectedPunch.employee?.nome)}
                  </AvatarFallback>
                </Avatar>
                <div>
                  <p className="font-medium">{selectedPunch.employee?.nome}</p>
                  <p className="text-sm text-muted-foreground">
                    Matrícula: {selectedPunch.employee?.matricula}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm text-muted-foreground">Data/Hora</p>
                  <p className="font-medium">
                    {format(parseISO(selectedPunch.timestamp), "dd/MM/yyyy 'às' HH:mm:ss")}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Tipo</p>
                  <Badge className={getTypeLabel(selectedPunch.type).color}>
                    {getTypeLabel(selectedPunch.type).label}
                  </Badge>
                </div>
              </div>

              {selectedPunch.lat && selectedPunch.lng && (
                <div>
                  <p className="text-sm text-muted-foreground mb-1">Localização</p>
                  <div className="flex items-center gap-2 p-2 bg-muted rounded">
                    <MapPin className="w-4 h-4 text-primary" />
                    <span className="text-sm">
                      {selectedPunch.lat.toFixed(6)}, {selectedPunch.lng.toFixed(6)}
                    </span>
                  </div>
                </div>
              )}

              {selectedPunch.foto_base64 && (
                <div>
                  <p className="text-sm text-muted-foreground mb-1">Foto</p>
                  <div className="relative rounded-lg overflow-hidden border">
                    <img
                      src={selectedPunch.foto_base64}
                      alt="Foto da batida"
                      className="w-full h-48 object-cover"
                    />
                    <div className="absolute bottom-2 right-2">
                      <Camera className="w-4 h-4 text-white drop-shadow-md" />
                    </div>
                  </div>
                </div>
              )}

              <div className="pt-2 border-t">
                <p className="text-xs text-muted-foreground">
                  Hash de integridade: <code className="text-[10px]">{selectedPunch.hash.slice(0, 32)}...</code>
                </p>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
