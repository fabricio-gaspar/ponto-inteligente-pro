import React, { useCallback, useState, useEffect, useRef } from 'react';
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
  const [loadError, setLoadError] = useState(false);
  const { toast } = useToast();
  const { activeOrganizationId } = useOrganization();
  const [loadedOrganizationId, setLoadedOrganizationId] = useState<string | null>(null);
  const loadVersion = useRef(0);

  const loadCompanies = useCallback(async () => {
    const version = ++loadVersion.current;
    setCompanies([]);
    setLoadError(false);
    if (!activeOrganizationId) { setLoading(false); return; }
    setLoading(true);
    try {
      const data = await getCompanies();
      if (version === loadVersion.current) { setCompanies(data); setLoadedOrganizationId(activeOrganizationId); }
    } catch (error) {
      if (version === loadVersion.current) { setLoadError(true); toast({
        title: 'Erro',
        description: 'Falha ao carregar empresas.',
        variant: 'destructive',
      }); }
    } finally {
      if (version === loadVersion.current) setLoading(false);
    }
  }, [toast, activeOrganizationId]);

  useEffect(() => {
    const versionRef = loadVersion;
    setDeleteId(null);
    void loadCompanies();
    return () => { versionRef.current++; };
  }, [loadCompanies]);

  const handleDelete = async () => {
    if (!deleteId || loadedOrganizationId !== activeOrganizationId) return;

    try {
      // Verificar se há funcionários vinculados
      const employees = await getEmployees();
      const hasEmployees = employees.some(e => e.empresa_id === deleteId);

      if (hasEmployees) {
        toast({
          title: 'Não é possível desativar',
          description: 'Esta empresa possui funcionários vinculados. Regularize os vínculos antes de continuar.',
          variant: 'destructive',
        });
        setDeleteId(null);
        return;
      }

      if (!await deleteCompany(deleteId)) throw new Error('Empresa não encontrada.');
      toast({
        title: 'Empresa desativada',
        description: 'A empresa foi desativada. O histórico foi preservado.',
      });
      loadCompanies();
    } catch (error) {
      toast({
        title: 'Erro',
        description: 'Não foi possível desativar a empresa.',
        variant: 'destructive',
      });
    }
    setDeleteId(null);
  };

  const filteredCompanies = (loadedOrganizationId === activeOrganizationId ? companies : []).filter(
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
            {loadError && <div role="alert" className="mb-3 text-sm text-destructive">Não foi possível carregar as empresas. <Button variant="link" onClick={() => void loadCompanies()}>Tentar novamente</Button></div>}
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
                        {loadError ? 'Consulta indisponível.' : 'Nenhuma empresa encontrada'}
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
                              aria-label={`Editar ${company.nome}`}
                              onClick={() => navigate(`/cadastros/empresas/${company.id}`)}
                            >
                              <Pencil className="w-4 h-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Desativar ${company.nome}`}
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
            <AlertDialogTitle>Confirmar desativação</AlertDialogTitle>
            <AlertDialogDescription>
              Deseja desativar esta empresa? Os dados existentes serão preservados.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); handleDelete(); }} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Desativar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
}
