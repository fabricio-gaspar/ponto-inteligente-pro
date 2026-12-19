import React, { useCallback, useState, useEffect, useRef } from 'react';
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
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Label } from '@/components/ui/label';
import { CalendarDays, Plus, Search, Pencil, Trash2, Loader2 } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { getHolidays, getCompanies, createHoliday, updateHoliday, deleteHoliday } from '@/services/databaseService';
import { Holiday } from '@/types';
import { useToast } from '@/hooks/use-toast';
import { useOrganization } from '@/contexts/OrganizationContext';

export default function Feriados() {
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [companyNames, setCompanyNames] = useState<Record<string, string>>({});
  const [loadedOrganizationId, setLoadedOrganizationId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingHoliday, setEditingHoliday] = useState<Holiday | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState({
    data: '',
    descricao: '',
  });
  const { toast } = useToast();
  const { activeOrganizationId } = useOrganization();
  const loadVersion = useRef(0);

  const loadHolidays = useCallback(async () => {
    const version = ++loadVersion.current;
    setHolidays([]);
    setLoadError(false);
    if (!activeOrganizationId) { setLoading(false); return; }
    setLoading(true);
    try {
      const [data, companies] = await Promise.all([getHolidays(), getCompanies()]);
      if (version === loadVersion.current) { setHolidays(data); setCompanyNames(Object.fromEntries(companies.map(company => [company.id, company.nome]))); setLoadedOrganizationId(activeOrganizationId); }
    } catch (error) {
      if (version === loadVersion.current) { setLoadError(true); toast({
        title: 'Erro',
        description: 'Erro ao carregar feriados.',
        variant: 'destructive',
      }); }
    } finally {
      if (version === loadVersion.current) setLoading(false);
    }
  }, [toast, activeOrganizationId]);

  useEffect(() => {
    const versionRef = loadVersion;
    setIsDialogOpen(false);
    setDeleteId(null);
    setEditingHoliday(null);
    void loadHolidays();
    return () => { versionRef.current++; };
  }, [loadHolidays]);

  const resetForm = () => {
    setFormData({ data: '', descricao: '' });
    setEditingHoliday(null);
  };

  const handleOpenDialog = (holiday?: Holiday) => {
    if (holiday) {
      setEditingHoliday(holiday);
      setFormData({
        data: holiday.data,
        descricao: holiday.descricao,
      });
    } else {
      resetForm();
    }
    setIsDialogOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingHoliday) {
        await updateHoliday(editingHoliday.id, {
          data: formData.data,
          descricao: formData.descricao,
        });
        toast({
          title: 'Feriado atualizado',
          description: 'O feriado foi atualizado com sucesso.',
        });
      } else {
        await createHoliday({
          data: formData.data,
          descricao: formData.descricao,
        });
        toast({
          title: 'Feriado cadastrado',
          description: 'O feriado foi cadastrado com sucesso.',
        });
      }
      setIsDialogOpen(false);
      resetForm();
      void loadHolidays();
    } catch (error) {
      toast({
        title: 'Erro',
        description: 'Não foi possível salvar o feriado.',
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    
    try {
      await deleteHoliday(deleteId);
      toast({
        title: 'Feriado excluído',
        description: 'O feriado foi excluído com sucesso.',
      });
      void loadHolidays();
    } catch (error) {
      toast({
        title: 'Erro',
        description: 'Não foi possível excluir o feriado.',
        variant: 'destructive',
      });
    }
    setDeleteId(null);
  };

  const formatDate = (dateStr: string) => {
    try {
      return format(parseISO(dateStr), "dd 'de' MMMM 'de' yyyy", { locale: ptBR });
    } catch {
      return dateStr;
    }
  };

  const filteredHolidays = (loadedOrganizationId === activeOrganizationId ? holidays : [])
    .filter((h) => h.descricao.toLowerCase().includes(searchTerm.toLowerCase()))
    .sort((a, b) => a.data.localeCompare(b.data));

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Feriados</h1>
            <p className="text-muted-foreground">
              Datas fixas nacionais são geradas para estabelecimentos brasileiros ativos, junto com 9 de julho em SP e 16 de agosto em São Roque. Para São Roque, as datas móveis confirmadas de 2027 também são geradas. Confira os demais feriados locais e móveis.
            </p>
          </div>
          <Dialog open={isDialogOpen} onOpenChange={(open) => {
            setIsDialogOpen(open);
            if (!open) resetForm();
          }}>
            <DialogTrigger asChild>
              <Button onClick={() => handleOpenDialog()}>
                <Plus className="w-4 h-4 mr-2" />
                Novo Feriado
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>
                  {editingHoliday ? 'Editar Feriado' : 'Cadastrar Feriado'}
                </DialogTitle>
              </DialogHeader>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="data">Data</Label>
                  <Input
                    id="data"
                    type="date"
                    value={formData.data}
                    onChange={(e) =>
                      setFormData({ ...formData, data: e.target.value })
                    }
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="descricao">Descrição</Label>
                  <Input
                    id="descricao"
                    value={formData.descricao}
                    onChange={(e) =>
                      setFormData({ ...formData, descricao: e.target.value })
                    }
                    placeholder="Nome do feriado"
                    required
                  />
                </div>
                <p className="text-sm text-muted-foreground">{editingHoliday?.empresa_id ? 'Este feriado permanece vinculado ao estabelecimento original.' : 'A data será considerada feriado para toda a organização.'} O sistema não classifica pontos facultativos separadamente.</p>
                <div className="flex justify-end gap-2 pt-4">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setIsDialogOpen(false);
                      resetForm();
                    }}
                  >
                    Cancelar
                  </Button>
                  <Button type="submit" disabled={saving}>
                    {saving ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Salvando...
                      </>
                    ) : (
                      'Salvar'
                    )}
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        <Card>
          <CardHeader className="pb-3">
            <div className="relative max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Buscar feriado..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>
          </CardHeader>
          <CardContent>
            {loadError && <div role="alert" className="mb-3 text-sm text-destructive">Não foi possível carregar os feriados. <Button variant="link" onClick={() => void loadHolidays()}>Tentar novamente</Button></div>}
            {loading ? (
              <div className="flex justify-center py-8">
                <Loader2 className="w-8 h-8 animate-spin text-primary" />
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Data</TableHead>
                    <TableHead>Descrição</TableHead>
                    <TableHead>Aplicação</TableHead>
                    <TableHead className="w-[100px]">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredHolidays.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={4}
                        className="text-center text-muted-foreground py-8"
                      >
                        <CalendarDays className="w-12 h-12 mx-auto mb-2 opacity-20" />
                        {loadError ? 'Consulta indisponível.' : 'Nenhum feriado encontrado'}
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredHolidays.map((holiday) => (
                      <TableRow key={holiday.id}>
                        <TableCell className="font-medium">
                          {formatDate(holiday.data)}
                        </TableCell>
                        <TableCell>{holiday.descricao}</TableCell>
                        <TableCell>
                          {holiday.empresa_id ? companyNames[holiday.empresa_id] || 'Estabelecimento não disponível' : 'Toda a organização'}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Editar ${holiday.descricao} em ${formatDate(holiday.data)}`}
                              onClick={() => handleOpenDialog(holiday)}
                            >
                              <Pencil className="w-4 h-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Excluir ${holiday.descricao} em ${formatDate(holiday.data)}`}
                              onClick={() => setDeleteId(holiday.id)}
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
            )}
          </CardContent>
        </Card>
      </div>

      {/* Dialog de confirmação de exclusão */}
      <AlertDialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar Exclusão</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir este feriado? Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
}
