import React, { useCallback, useState, useEffect } from 'react';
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
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Building2, Plus, Search, Pencil, Trash2, Loader2 } from 'lucide-react';
import { Separator } from '@/components/ui/separator';
import { getCompanies, deleteCompany, getEmployees } from '@/services/databaseService';
import { Company } from '@/types';
import { useToast } from '@/hooks/use-toast';
import { useOrganization } from '@/contexts/OrganizationContext';

export default function Empresas() {
  const navigate = useNavigate();
  const [companies, setCompanies] = useState<Company[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();
  const { activeOrganizationId } = useOrganization();

  const loadCompanies = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getCompanies();
      setCompanies(data);
    } catch (error) {
      console.error('Error loading companies:', error);
      toast({
        title: 'Erro',
        description: 'Falha ao carregar empresas.',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadCompanies();
  }, [activeOrganizationId, loadCompanies]);

  const handleDelete = async () => {
    if (!deleteId) return;

    try {
      // Verificar se há funcionários vinculados
      const employees = await getEmployees();
      const hasEmployees = employees.some(e => e.empresa_id === deleteId);

      if (hasEmployees) {
        toast({
          title: 'Não é possível excluir',
          description: 'Esta empresa possui funcionários vinculados. Remova ou transfira os funcionários primeiro.',
          variant: 'destructive',
        });
        setDeleteId(null);
        return;
      }

      await deleteCompany(deleteId);
      toast({
        title: 'Empresa excluída',
        description: 'A empresa foi excluída com sucesso.',
      });
      loadCompanies();
    } catch (error) {
      toast({
        title: 'Erro',
        description: 'Não foi possível excluir a empresa.',
        variant: 'destructive',
      });
    }
    setDeleteId(null);
  };

  const filteredCompanies = companies.filter(
    (c) =>
      c.nome.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.cnpj.includes(searchTerm)
  );

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground flex items-center gap-2"><Building2 className="w-6 h-6" />Empresas</h1>
            <p className="text-muted-foreground">Gerencie as empresas cadastradas no sistema</p>
          </div>
          <Button onClick={() => navigate('/cadastros/empresas/nova')}>
            <Plus className="w-4 h-4 mr-2" />Nova Empresa
          </Button>
        </div>

        <Separator />

        <Card className="shadow-sm">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-4">
              <div className="relative flex-1 max-w-sm">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  placeholder="Buscar por nome ou CNPJ..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9"
                />
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex justify-center py-8">
                <Loader2 className="w-8 h-8 animate-spin text-primary" />
              </div>
            ) : (
              <Table>
                <TableHeader>
                <TableRow className="bg-muted/50">
                    <TableHead>Empresa</TableHead>
                    <TableHead>CNPJ/CPF</TableHead>
                    <TableHead>Cidade</TableHead>
                    <TableHead>Responsável</TableHead>
                    <TableHead>REPs</TableHead>
                    <TableHead className="w-[100px]">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredCompanies.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={6}
                        className="text-center text-muted-foreground py-8"
                      >
                        <Building2 className="w-12 h-12 mx-auto mb-2 opacity-20" />
                        Nenhuma empresa encontrada
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredCompanies.map((company) => (
                      <TableRow key={company.id} className="hover:bg-muted/30">
                        <TableCell className="font-medium">
                          {company.nome}
                        </TableCell>
                        <TableCell>{company.cnpj}</TableCell>
                        <TableCell>
                          {company.cidade ? `${company.cidade}/${company.estado}` : '-'}
                        </TableCell>
                        <TableCell>{company.responsavel_nome || '-'}</TableCell>
                        <TableCell>
                          <div className="flex gap-1">
                            {company.rep_c && (
                              <Badge variant="outline" className="text-xs">C</Badge>
                            )}
                            {company.rep_a && (
                              <Badge variant="outline" className="text-xs">A</Badge>
                            )}
                            {company.rep_p && (
                              <Badge variant="secondary" className="text-xs">P</Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1">
                            <Button 
                              variant="ghost" 
                              size="icon"
                              onClick={() => navigate(`/cadastros/empresas/${company.id}`)}
                            >
                              <Pencil className="w-4 h-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => setDeleteId(company.id)}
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
              Tem certeza que deseja excluir esta empresa? Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); handleDelete(); }} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
}
