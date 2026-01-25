import React, { useState, useEffect } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Building2, Plus, Search, Pencil, Trash2 } from 'lucide-react';
import { getCompanies, createCompany } from '@/services/databaseService';
import { Company } from '@/types';
import { useToast } from '@/hooks/use-toast';

export default function Empresas() {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [formData, setFormData] = useState({
    nome: '',
    cnpj: '',
    endereco: '',
    permitir_foto: true,
    permitir_geolocalizacao: true,
    tolerancia_minutos: 10,
  });
  const { toast } = useToast();

  useEffect(() => {
    loadCompanies();
  }, []);

  const loadCompanies = () => {
    const data = getCompanies();
    setCompanies(data);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      createCompany({
        nome: formData.nome,
        cnpj: formData.cnpj,
        endereco: formData.endereco,
        rep_config: {
          permitir_foto: formData.permitir_foto,
          permitir_geolocalizacao: formData.permitir_geolocalizacao,
          tolerancia_minutos: formData.tolerancia_minutos,
        },
      });
      toast({
        title: 'Empresa cadastrada',
        description: 'A empresa foi cadastrada com sucesso.',
      });
      setIsDialogOpen(false);
      setFormData({
        nome: '',
        cnpj: '',
        endereco: '',
        permitir_foto: true,
        permitir_geolocalizacao: true,
        tolerancia_minutos: 10,
      });
      loadCompanies();
    } catch (error) {
      toast({
        title: 'Erro',
        description: 'Não foi possível cadastrar a empresa.',
        variant: 'destructive',
      });
    }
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
          <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="w-4 h-4 mr-2" />
                Nova Empresa
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle>Cadastrar Empresa</DialogTitle>
              </DialogHeader>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="nome">Razão Social</Label>
                  <Input
                    id="nome"
                    value={formData.nome}
                    onChange={(e) =>
                      setFormData({ ...formData, nome: e.target.value })
                    }
                    placeholder="Nome da empresa"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="cnpj">CNPJ</Label>
                  <Input
                    id="cnpj"
                    value={formData.cnpj}
                    onChange={(e) =>
                      setFormData({ ...formData, cnpj: e.target.value })
                    }
                    placeholder="00.000.000/0000-00"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="endereco">Endereço</Label>
                  <Input
                    id="endereco"
                    value={formData.endereco}
                    onChange={(e) =>
                      setFormData({ ...formData, endereco: e.target.value })
                    }
                    placeholder="Endereço completo"
                  />
                </div>
                <div className="border-t pt-4">
                  <h4 className="font-medium mb-3">Configurações REP-P</h4>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="foto">Exigir foto na marcação</Label>
                      <Switch
                        id="foto"
                        checked={formData.permitir_foto}
                        onCheckedChange={(checked) =>
                          setFormData({ ...formData, permitir_foto: checked })
                        }
                      />
                    </div>
                    <div className="flex items-center justify-between">
                      <Label htmlFor="geo">Exigir geolocalização</Label>
                      <Switch
                        id="geo"
                        checked={formData.permitir_geolocalizacao}
                        onCheckedChange={(checked) =>
                          setFormData({
                            ...formData,
                            permitir_geolocalizacao: checked,
                          })
                        }
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="tolerancia">Tolerância (minutos)</Label>
                      <Input
                        id="tolerancia"
                        type="number"
                        value={formData.tolerancia_minutos}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            tolerancia_minutos: parseInt(e.target.value) || 0,
                          })
                        }
                        min={0}
                        max={30}
                      />
                    </div>
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-4">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setIsDialogOpen(false)}
                  >
                    Cancelar
                  </Button>
                  <Button type="submit">Salvar</Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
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
                  <TableHead>CNPJ</TableHead>
                  <TableHead>Endereço</TableHead>
                  <TableHead>Foto</TableHead>
                  <TableHead>Geo</TableHead>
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
                      <TableCell>{company.endereco || '-'}</TableCell>
                      <TableCell>
                        {company.rep_config?.permitir_foto ? (
                          <span className="text-green-600">Sim</span>
                        ) : (
                          <span className="text-muted-foreground">Não</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {company.rep_config?.permitir_geolocalizacao ? (
                          <span className="text-green-600">Sim</span>
                        ) : (
                          <span className="text-muted-foreground">Não</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          <Button variant="ghost" size="icon">
                            <Pencil className="w-4 h-4" />
                          </Button>
                          <Button variant="ghost" size="icon">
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
