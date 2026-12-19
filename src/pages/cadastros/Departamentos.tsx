import React, { useCallback, useState, useEffect } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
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
  Network, 
  Plus, 
  Trash2, 
  Search,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ArrowUpDown,
  Loader2,
  Pencil,
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { supabase } from '@/integrations/supabase/client';
import { useOrganization } from '@/contexts/OrganizationContext';

interface Department {
  id: string;
  codigo: number;
  descricao: string;
  nFolha: string;
}

export default function Departamentos() {
  const [departments, setDepartments] = useState<Department[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [itemsPerPage, setItemsPerPage] = useState('10');
  const [currentPage, setCurrentPage] = useState(1);
  const [sortColumn, setSortColumn] = useState<'codigo' | 'descricao'>('codigo');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingDepartment, setEditingDepartment] = useState<Department | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();
  const { activeOrganizationId } = useOrganization();

  // Form state
  const [formData, setFormData] = useState({
    descricao: '',
    nFolha: '',
    codigo: 0,
  });

  // Load from Supabase
  const loadDepartments = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const { data, error } = await supabase
        .from('departments')
        .select('*')
        .eq('organization_id', activeOrganizationId!)
        .order('codigo', { ascending: true });
      
      if (error) throw error;
      
      if (data) {
        const mappedData = data.map((d: any) => ({
          id: d.id,
          codigo: d.codigo,
          descricao: d.descricao,
          nFolha: d.n_folha || ''
        }));
        setDepartments(mappedData);
      }
    } catch (error) {
      setLoadError(true);
      console.error('Erro ao carregar departamentos:', error);
      toast({
        title: 'Erro',
        description: 'Não foi possível carregar os departamentos.',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [activeOrganizationId, toast]);

  useEffect(() => {
    void loadDepartments();
  }, [loadDepartments]);

  useEffect(() => {
    if (editingDepartment) {
      setFormData({
        descricao: editingDepartment.descricao,
        nFolha: editingDepartment.nFolha,
        codigo: editingDepartment.codigo,
      });
    } else {
      // Calculate next código
      const maxCodigo = departments.reduce((max, d) => Math.max(max, d.codigo), 0);
      setFormData({
        descricao: '',
        nFolha: '',
        codigo: maxCodigo + 1,
      });
    }
  }, [editingDepartment, isFormOpen, departments]);

  const filteredDepartments = departments
    .filter((d) =>
      d.descricao.toLowerCase().includes(searchTerm.toLowerCase()) ||
      d.codigo.toString().includes(searchTerm)
    )
    .sort((a, b) => {
      const aVal = sortColumn === 'codigo' ? a.codigo : a.descricao;
      const bVal = sortColumn === 'codigo' ? b.codigo : b.descricao;
      if (sortDirection === 'asc') {
        return aVal > bVal ? 1 : -1;
      }
      return aVal < bVal ? 1 : -1;
    });

  const totalPages = Math.ceil(filteredDepartments.length / parseInt(itemsPerPage));
  useEffect(() => { setCurrentPage((page) => Math.min(page, Math.max(1, totalPages))); }, [totalPages]);

  const paginatedDepartments = filteredDepartments.slice(
    (currentPage - 1) * parseInt(itemsPerPage),
    currentPage * parseInt(itemsPerPage)
  );

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(paginatedDepartments.map((d) => d.id));
    } else {
      setSelectedIds([]);
    }
  };

  const handleSelectOne = (id: string, checked: boolean) => {
    if (checked) {
      setSelectedIds([...selectedIds, id]);
    } else {
      setSelectedIds(selectedIds.filter((s) => s !== id));
    }
  };

  const handleSort = (column: 'codigo' | 'descricao') => {
    if (sortColumn === column) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortColumn(column);
      setSortDirection('asc');
    }
  };

  useEffect(() => { setCurrentPage(1); }, [searchTerm, itemsPerPage]);

  const handleNew = () => {
    setEditingDepartment(null);
    setIsFormOpen(true);
  };

  const handleEdit = (dept: Department) => {
    setEditingDepartment(dept);
    setIsFormOpen(true);
  };

  const handleDelete = async () => {
    if (selectedIds.length === 0 || saving) return;
    if (!window.confirm(`Excluir ${selectedIds.length} departamentos selecionado(s)? Esta ação remove o cadastro da lista.`)) return;
    setSaving(true);
    try {
      const { data, error } = await supabase
        .from('departments')
        .delete()
        .eq('organization_id', activeOrganizationId!)
        .in('id', selectedIds)
        .select('id');
      if (error) throw error;
      const removed = new Set((data || []).map((item) => item.id));
      const notRemoved = selectedIds.filter((id) => !removed.has(id));
      setSelectedIds(notRemoved);
      await loadDepartments();
      toast({
        title: notRemoved.length ? 'Exclusão parcial' : 'Departamentos excluídos',
        description: `${removed.size} excluído(s); ${notRemoved.length} não puderam ser excluído(s).`,
        ...(notRemoved.length ? { variant: 'destructive' as const } : {}),
      });
    } catch (error) {
      console.error('Erro ao excluir:', error);
      toast({ title: 'Erro ao excluir', description: 'Não foi possível excluir os registros selecionados.', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    if (saving) return;
    if (!formData.descricao.trim()) {
      toast({
        title: 'Erro',
        description: 'O campo Descrição é obrigatório.',
        variant: 'destructive',
      });
      return;
    }

    setSaving(true);
    try {
      if (editingDepartment) {
        // Update
        const { data, error } = await supabase
          .from('departments')
          .update({
            descricao: formData.descricao.toUpperCase(),
            n_folha: formData.nFolha
          })
          .eq('organization_id', activeOrganizationId!)
          .eq('id', editingDepartment.id)
          .select('id')
          .maybeSingle();

        if (error) throw error;
        if (!data) throw new Error('Registro não encontrado ou sem permissão de alteração.');
        
        toast({
          title: 'Departamento atualizado',
          description: 'Departamento atualizado com sucesso.',
        });
      } else {
        // Create
        const { error } = await supabase
          .from('departments')
          .insert({
            organization_id: activeOrganizationId,
            codigo: formData.codigo,
            descricao: formData.descricao.toUpperCase(),
            n_folha: formData.nFolha
          });
          
        if (error) throw error;
        
        toast({
          title: 'Departamento criado',
          description: 'Departamento criado com sucesso.',
        });
      }

      setIsFormOpen(false);
      setEditingDepartment(null);
      await loadDepartments();
    } catch (error) {
      console.error('Erro ao salvar:', error);
      toast({
        title: 'Erro',
        description: 'Não foi possível salvar o departamento.',
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setIsFormOpen(false);
    setEditingDepartment(null);
  };

  // List View
  if (!isFormOpen) {
    return (
      <AppLayout>
        <div className="h-full flex flex-col bg-white">
          {/* Header */}
          <div className="flex flex-wrap gap-2 items-center justify-between px-4 py-2 border-b border-slate-200 bg-slate-50">
            <div className="flex items-center gap-2">
              <Network className="w-5 h-5 text-primary" />
              <h1 className="text-sm font-bold text-slate-700 uppercase tracking-wide">
                Departamentos
              </h1>
            </div>
            <div className="flex items-center gap-2">
              <Button 
                variant="default" 
                size="sm" 
                className="h-8"
                onClick={handleNew}
                disabled={loading || loadError || saving}
              >
                <Plus className="w-4 h-4 mr-1" />
                Adicionar
              </Button>
              <Button 
                variant="outline" 
                size="sm" 
                className="h-8"
                onClick={handleDelete}
                disabled={selectedIds.length === 0 || loading || loadError || saving}
              >
                <Trash2 className="w-4 h-4 mr-1" />
                Excluir
              </Button>
            </div>
          </div>

          {/* Toolbar */}
          <div className="flex flex-wrap gap-2 items-center justify-between px-4 py-2 border-b border-slate-200 bg-white">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500">Itens por página:</span>
                <Select value={itemsPerPage} onValueChange={setItemsPerPage}>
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
              </div>

              <div className="flex items-center gap-1">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 w-7 p-0"
                  aria-label="Primeira página"
                  onClick={() => setCurrentPage(1)}
                  disabled={currentPage === 1}
                >
                  <ChevronsLeft className="w-3 h-3" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 w-7 p-0"
                  aria-label="Página anterior"
                  onClick={() => setCurrentPage(currentPage - 1)}
                  disabled={currentPage === 1}
                >
                  <ChevronLeft className="w-3 h-3" />
                </Button>
                <span className="text-xs text-slate-600 mx-2">
                  Página {currentPage} de {totalPages || 1}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 w-7 p-0"
                  aria-label="Próxima página"
                  onClick={() => setCurrentPage(currentPage + 1)}
                  disabled={currentPage >= totalPages}
                >
                  <ChevronRight className="w-3 h-3" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 w-7 p-0"
                  aria-label="Última página"
                  onClick={() => setCurrentPage(totalPages)}
                  disabled={currentPage >= totalPages}
                >
                  <ChevronsRight className="w-3 h-3" />
                </Button>
              </div>
            </div>

            <div className="relative">
              <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3 h-3 text-slate-400" />
              <Input
                placeholder="Pesquisar..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                aria-label="Pesquisar departamentos"
                className="h-7 w-48 max-w-full pl-7 text-xs"
              />
            </div>
          </div>

          {loadError && <div role="alert" className="p-4">Não foi possível carregar os dados. <Button variant="outline" onClick={() => void loadDepartments()}>Tentar novamente</Button></div>}

          {/* Table */}
          <div className="flex-1 overflow-auto">
            {loading ? (
              <div className="flex items-center justify-center h-full">
                <Loader2 className="w-8 h-8 animate-spin text-primary" />
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-100">
                    <TableHead className="w-10">
                      <Checkbox
                        aria-label="Selecionar departamentos desta página"
                        checked={
                          paginatedDepartments.length > 0 &&
                          paginatedDepartments.every((d) => selectedIds.includes(d.id))
                        }
                        onCheckedChange={handleSelectAll}
                      />
                    </TableHead>
                    <TableHead 
                      className="cursor-pointer hover:bg-slate-200"
                      onClick={() => handleSort('codigo')}
                    >
                      <div className="flex items-center gap-1">
                        Código
                        <ArrowUpDown className="w-3 h-3" />
                      </div>
                    </TableHead>
                    <TableHead 
                      className="cursor-pointer hover:bg-slate-200"
                      onClick={() => handleSort('descricao')}
                    >
                      <div className="flex items-center gap-1">
                        Descrição
                        <ArrowUpDown className="w-3 h-3" />
                      </div>
                    </TableHead>
                    <TableHead>Nº Folha</TableHead><TableHead>Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedDepartments.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={5}
                        className="text-center text-slate-500 py-8"
                      >
                        <Network className="w-12 h-12 mx-auto mb-2 opacity-20" />
                        {loadError ? 'Não foi possível carregar os dados.' : 'Nenhum departamento encontrado'}
                      </TableCell>
                    </TableRow>
                  ) : (
                    paginatedDepartments.map((dept) => (
                      <TableRow
                        key={dept.id}
                        className={cn(
                          'cursor-pointer hover:bg-slate-50',
                          selectedIds.includes(dept.id) && 'bg-primary/5'
                        )}
                        onDoubleClick={() => handleEdit(dept)}
                      >
                        <TableCell>
                          <Checkbox
                            aria-label={`Selecionar departamento ${dept.descricao}`}
                            checked={selectedIds.includes(dept.id)}
                            onCheckedChange={(checked) =>
                              handleSelectOne(dept.id, checked as boolean)
                            }
                          />
                        </TableCell>
                        <TableCell className="font-medium">{dept.codigo}</TableCell>
                        <TableCell>{dept.descricao}</TableCell>
                        <TableCell>{dept.nFolha || '-'}</TableCell>
                        <TableCell><Button variant="ghost" size="icon" aria-label={`Editar departamento ${dept.descricao}`} disabled={loadError || saving} onClick={() => handleEdit(dept)}><Pencil className="w-4 h-4" /></Button></TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            )}
          </div>

          {/* Footer */}
          <div className="px-4 py-2 border-t border-slate-200 bg-slate-50 text-xs text-slate-500">
            {filteredDepartments.length} registro(s) encontrado(s)
            {selectedIds.length > 0 && ` • ${selectedIds.length} selecionado(s)`}
          </div>
        </div>
      </AppLayout>
    );
  }

  // Form View
  return (
    <AppLayout>
      <div className="h-full flex flex-col bg-white">
        {/* Header */}
        <div className="flex items-center gap-2 px-4 py-2 border-b border-slate-200 bg-slate-50">
          <Network className="w-5 h-5 text-primary" />
          <h1 className="text-sm font-bold text-slate-700 uppercase tracking-wide">
            Departamento
          </h1>
        </div>

        {/* Form Content */}
        <div className="flex-1 overflow-auto p-6">
          <div className="max-w-4xl space-y-4">
            {/* Descrição */}
            <div className="grid grid-cols-[100px_1fr] items-center gap-4">
              <label className="text-sm text-slate-600 text-right">
                Descrição
              </label>
              <div className="flex items-center gap-1">
                <span className="text-red-500">*</span>
                <Input
                  value={formData.descricao}
                  onChange={(e) => setFormData({ ...formData, descricao: e.target.value })}
                  className="h-8 text-sm max-w-2xl"
                  placeholder="Digite a descrição do departamento"
                />
              </div>
            </div>

            {/* Nº Folha */}
            <div className="grid grid-cols-[100px_1fr] items-center gap-4">
              <label className="text-sm text-slate-600 text-right">
                Nº Folha
              </label>
              <Input
                value={formData.nFolha}
                onChange={(e) => setFormData({ ...formData, nFolha: e.target.value })}
                className="h-8 text-sm w-48"
              />
            </div>

            {/* Código */}
            <div className="grid grid-cols-[100px_1fr] items-center gap-4">
              <label className="text-sm text-slate-600 text-right">
                Código
              </label>
              <Input
                value={formData.codigo}
                disabled
                className="h-8 text-sm w-24 bg-slate-100 text-slate-600"
              />
            </div>

            {/* Required note */}
            <div className="pt-4">
              <span className="text-xs text-red-500">* Preenchimento obrigatório.</span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2">
            <Button onClick={handleSave} disabled={saving} className="px-6">
              {saving ? 'Salvando…' : 'Salvar'}
            </Button>
            <Button variant="outline" onClick={handleCancel} disabled={saving} className="px-6">
              Cancelar
            </Button>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
