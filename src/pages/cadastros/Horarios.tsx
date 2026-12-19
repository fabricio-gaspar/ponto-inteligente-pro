import React, { useCallback, useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Checkbox } from '@/components/ui/checkbox';
import { Clock, Plus, Search, Trash2, Filter, ChevronUp, ChevronDown, Loader2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { getSchedules, deleteSchedule } from '@/services/databaseService';
import { Schedule } from '@/types';
import { useToast } from '@/hooks/use-toast';
import { useOrganization } from '@/contexts/OrganizationContext';

const TIPO_LABELS: Record<string, string> = {
  'SEMANAL': 'Semanal',
  'CICLICO': 'Escala Cíclica',
  'MENSAL': 'Escala Mensal',
};

export default function Horarios() {
  const navigate = useNavigate();
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [pageSize, setPageSize] = useState('50');
  const [currentPage, setCurrentPage] = useState(1);
  const [sortColumn, setSortColumn] = useState<'numero' | 'descricao' | 'tipo' | 'desativado'>('numero');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [filterTipo, setFilterTipo] = useState<string>('todos');
  const [filterDesativado, setFilterDesativado] = useState<string>('todos');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const { toast } = useToast();
  const { activeOrganizationId } = useOrganization();
  const [loadedOrganizationId, setLoadedOrganizationId] = useState<string | null>(null);
  const loadVersion = useRef(0);

  const loadSchedules = useCallback(async () => {
    const version = ++loadVersion.current;
    setSchedules([]);
    setLoadError(false);
    if (!activeOrganizationId) { setLoading(false); return; }
    setLoading(true);
    try {
      const data = await getSchedules();
      if (version === loadVersion.current) { setSchedules(data); setLoadedOrganizationId(activeOrganizationId); }
    } catch (error) {
      if (version === loadVersion.current) { setLoadError(true); toast({
        title: 'Erro',
        description: 'Não foi possível carregar os horários.',
        variant: 'destructive',
      }); }
    } finally {
      if (version === loadVersion.current) setLoading(false);
    }
  }, [toast, activeOrganizationId]);

  useEffect(() => {
    const versionRef = loadVersion;
    setSelectedIds(new Set());
    setCurrentPage(1);
    void loadSchedules();
    return () => { versionRef.current++; };
  }, [loadSchedules]);

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(new Set(filteredSchedules.map(s => s.id)));
    } else {
      setSelectedIds(new Set());
    }
  };

  const handleSelectOne = (id: string, checked: boolean) => {
    const newSet = new Set(selectedIds);
    if (checked) {
      newSet.add(id);
    } else {
      newSet.delete(id);
    }
    setSelectedIds(newSet);
  };

  const handleDeleteSelected = async () => {
    if (loadedOrganizationId !== activeOrganizationId || selectedIds.size === 0) return;
    if (window.confirm(`Deseja desativar ${selectedIds.size} horário(s)? Os registros serão preservados.`)) {
      const results = await Promise.allSettled(Array.from(selectedIds).map(id => deleteSchedule(id)));
      const failed = results.filter(result => result.status === 'rejected' || !result.value).length;
      toast({ title: failed ? 'Desativação parcialmente concluída' : 'Horários desativados',
        description: `${results.length - failed} desativado(s); ${failed} não puderam ser desativados.`,
        ...(failed ? { variant: 'destructive' as const } : {}) });
      setSelectedIds(new Set());
      void loadSchedules();
    }
  };

  const handleSort = (column: 'numero' | 'descricao' | 'tipo' | 'desativado') => {
    if (sortColumn === column) {
      setSortDirection(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      setSortColumn(column);
      setSortDirection('asc');
    }
  };

  const filteredSchedules = (loadedOrganizationId === activeOrganizationId ? schedules : [])
    .filter((s) => {
      const matchesSearch =
        s.descricao.toLowerCase().includes(searchTerm.toLowerCase()) ||
        s.numero?.toLowerCase().includes(searchTerm.toLowerCase());
      const matchesTipo = filterTipo === 'todos' || s.tipo === filterTipo;
      const matchesDesativado =
        filterDesativado === 'todos' ||
        (filterDesativado === 'ativo' && !s.desativado) ||
        (filterDesativado === 'desativado' && s.desativado);
      return matchesSearch && matchesTipo && matchesDesativado;
    })
    .sort((a, b) => {
      let valueA = '', valueB = '';
      if (sortColumn === 'numero') {
        valueA = a.numero || '';
        valueB = b.numero || '';
      } else if (sortColumn === 'descricao') {
        valueA = a.descricao;
        valueB = b.descricao;
      } else if (sortColumn === 'tipo') {
        valueA = a.tipo;
        valueB = b.tipo;
      } else if (sortColumn === 'desativado') {
        valueA = a.desativado ? '1' : '0';
        valueB = b.desativado ? '1' : '0';
      }
      const comparison = valueA.localeCompare(valueB, 'pt-BR', { numeric: true });
      return sortDirection === 'asc' ? comparison : -comparison;
    });

  const totalPages = Math.ceil(filteredSchedules.length / parseInt(pageSize));
  const paginatedSchedules = filteredSchedules.slice(
    (currentPage - 1) * parseInt(pageSize),
    currentPage * parseInt(pageSize)
  );

  const SortIcon = ({ column }: { column: string }) => {
    if (sortColumn !== column) {
      return <span className="inline-block ml-1 text-muted-foreground/50">⇅</span>;
    }
    return sortDirection === 'asc' 
      ? <ChevronUp className="w-3 h-3 inline ml-1" />
      : <ChevronDown className="w-3 h-3 inline ml-1" />;
  };

  return (
    <AppLayout>
      <div className="flex flex-col h-full bg-background">
        {/* Header com título e botões */}
        <div className="flex items-center justify-between border-b bg-card px-4 py-2.5">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-muted-foreground" />
            <h1 className="text-sm font-semibold text-foreground uppercase tracking-wide">HORÁRIOS</h1>
          </div>
          <div className="flex items-center gap-1">
            <Button 
              variant="outline" 
              size="icon" 
              className="h-8 w-8 border-muted-foreground/30"
              aria-label="Filtrar horários"
              onClick={() => setIsFilterOpen(true)}
            >
              <Filter className="w-4 h-4" />
            </Button>
            <Button 
              size="icon" 
              className="h-8 w-8 bg-emerald-500 hover:bg-emerald-600 text-white"
              aria-label="Novo horário"
              onClick={() => navigate('/cadastros/horarios/novo')}
            >
              <Plus className="w-4 h-4" />
            </Button>
            <Button 
              size="icon" 
              className="h-8 w-8 bg-red-500 hover:bg-red-600 text-white"
              aria-label="Desativar horários selecionados"
              onClick={handleDeleteSelected}
              disabled={selectedIds.size === 0}
            >
              <Trash2 className="w-4 h-4" />
            </Button>
          </div>
        </div>

        {/* Barra de ferramentas */}
        <div className="flex items-center justify-between px-4 py-2 bg-card border-b">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-muted-foreground">Mostrar</span>
            <Select value={pageSize} onValueChange={(v) => { setPageSize(v); setCurrentPage(1); }}>
              <SelectTrigger className="h-7 w-16 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="10">10</SelectItem>
                <SelectItem value="25">25</SelectItem>
                <SelectItem value="50">50</SelectItem>
                <SelectItem value="100">100</SelectItem>
              </SelectContent>
            </Select>
            <span className="text-muted-foreground">resultados por página.</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">Buscar</span>
            <div className="relative">
              <Input
                value={searchTerm}
                onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
                className="h-7 w-52 pr-8 text-xs"
              />
              <Search className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
            </div>
          </div>
        </div>

        {/* Tabela */}
        <div className="flex-1 overflow-auto">
          {loadError && <div role="alert" className="p-3 text-sm text-destructive">Não foi possível carregar os horários. <Button variant="link" onClick={() => void loadSchedules()}>Tentar novamente</Button></div>}
          {loading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/20 hover:bg-muted/20 border-b">
                  <TableHead className="w-10 py-2 px-3">
                    <Checkbox
                      checked={selectedIds.size === filteredSchedules.length && filteredSchedules.length > 0}
                      onCheckedChange={handleSelectAll}
                    />
                  </TableHead>
                  <TableHead 
                    className="w-20 py-2 px-3 cursor-pointer hover:bg-muted/40 text-xs font-medium"
                    onClick={() => handleSort('numero')}
                  >
                    Número <SortIcon column="numero" />
                  </TableHead>
                  <TableHead 
                    className="py-2 px-3 cursor-pointer hover:bg-muted/40 text-xs font-medium"
                    onClick={() => handleSort('descricao')}
                  >
                    Descrição <SortIcon column="descricao" />
                  </TableHead>
                  <TableHead 
                    className="w-32 py-2 px-3 cursor-pointer hover:bg-muted/40 text-xs font-medium"
                    onClick={() => handleSort('tipo')}
                  >
                    Tipo de Horário <SortIcon column="tipo" />
                  </TableHead>
                  <TableHead 
                    className="w-24 py-2 px-3 text-center cursor-pointer hover:bg-muted/40 text-xs font-medium"
                    onClick={() => handleSort('desativado')}
                  >
                    Desativado <SortIcon column="desativado" />
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedSchedules.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center text-muted-foreground py-8">
                      <Clock className="w-10 h-10 mx-auto mb-2 opacity-20" />
                      {loadError ? 'Consulta indisponível.' : 'Nenhum horário encontrado'}
                    </TableCell>
                  </TableRow>
                ) : (
                  paginatedSchedules.map((schedule) => (
                    <TableRow 
                      key={schedule.id} 
                      className="cursor-pointer hover:bg-muted/30 border-b"
                      onClick={() => navigate(`/cadastros/horarios/${schedule.id}`)}
                    >
                      <TableCell className="py-1.5 px-3" onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={selectedIds.has(schedule.id)}
                          onCheckedChange={(checked) => handleSelectOne(schedule.id, checked as boolean)}
                        />
                      </TableCell>
                      <TableCell className="py-1.5 px-3 text-xs">
                        {schedule.numero || '-'}
                      </TableCell>
                      <TableCell className="py-1.5 px-3 text-xs">
                        {schedule.descricao}
                      </TableCell>
                      <TableCell className="py-1.5 px-3 text-xs">
                        {TIPO_LABELS[schedule.tipo] || schedule.tipo}
                      </TableCell>
                      <TableCell className="py-1.5 px-3 text-center">
                        <Checkbox checked={schedule.desativado} disabled />
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          )}
        </div>

        {/* Rodapé com paginação */}
        <div className="flex items-center justify-between px-4 py-2 bg-card border-t text-xs">
          <span className="text-muted-foreground">
            Mostrando {filteredSchedules.length === 0 ? 0 : ((currentPage - 1) * parseInt(pageSize)) + 1} a {Math.min(currentPage * parseInt(pageSize), filteredSchedules.length)} de {filteredSchedules.length} resultados.
          </span>
          <div className="flex items-center gap-1">
            <Button 
              variant="outline" 
              size="sm" 
              className="h-7 px-2.5 text-xs"
              onClick={() => setCurrentPage(1)}
              disabled={currentPage === 1}
            >
              Primeiro
            </Button>
            <Button 
              variant="outline" 
              size="sm" 
              className="h-7 px-2.5 text-xs"
              onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
              disabled={currentPage === 1}
            >
              Anterior
            </Button>
            <span className="px-3 py-1 bg-primary text-primary-foreground rounded text-xs font-medium min-w-[28px] text-center">
              {currentPage}
            </span>
            <Button 
              variant="outline" 
              size="sm" 
              className="h-7 px-2.5 text-xs"
              onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
              disabled={currentPage === totalPages || totalPages === 0}
            >
              Próximo
            </Button>
            <Button 
              variant="outline" 
              size="sm" 
              className="h-7 px-2.5 text-xs"
              onClick={() => setCurrentPage(totalPages)}
              disabled={currentPage === totalPages || totalPages === 0}
            >
              Último
            </Button>
          </div>
        </div>
      </div>

      {/* Dialog de Filtros */}
      <Dialog open={isFilterOpen} onOpenChange={setIsFilterOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Filtrar Horários</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Tipo de Horário</Label>
              <Select value={filterTipo} onValueChange={setFilterTipo}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todos os tipos</SelectItem>
                  <SelectItem value="SEMANAL">Semanal</SelectItem>
                  <SelectItem value="CICLICO">Escala Cíclica</SelectItem>
                  <SelectItem value="MENSAL">Escala Mensal</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Status</Label>
              <Select value={filterDesativado} onValueChange={setFilterDesativado}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todos</SelectItem>
                  <SelectItem value="ativo">Apenas ativos</SelectItem>
                  <SelectItem value="desativado">Apenas desativados</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="outline"
                onClick={() => {
                  setFilterTipo('todos');
                  setFilterDesativado('todos');
                }}
              >
                Limpar
              </Button>
              <Button onClick={() => setIsFilterOpen(false)}>
                Aplicar
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
