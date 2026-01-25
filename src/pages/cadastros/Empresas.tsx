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
import { Badge } from '@/components/ui/badge';
import { Building2, Plus, Search, Pencil, Trash2 } from 'lucide-react';
import { getCompanies, seedDemoData } from '@/services/databaseService';
import { Company } from '@/types';

export default function Empresas() {
  const navigate = useNavigate();
  const [companies, setCompanies] = useState<Company[]>([]);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    // Seed demo data se necessário
    seedDemoData();
    loadCompanies();
  }, []);

  const loadCompanies = () => {
    const data = getCompanies();
    setCompanies(data);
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
            <h1 className="text-2xl font-bold text-foreground">Empresas</h1>
            <p className="text-muted-foreground">
              Gerencie as empresas cadastradas no sistema
            </p>
          </div>
          <Button onClick={() => navigate('/cadastros/empresas/nova')}>
            <Plus className="w-4 h-4 mr-2" />
            Nova Empresa
          </Button>
        </div>

        <Card>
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
            <Table>
              <TableHeader>
                <TableRow>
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
                    <TableRow key={company.id}>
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
                          <Button variant="ghost" size="icon" disabled>
                            <Trash2 className="w-4 h-4 text-muted-foreground" />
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
