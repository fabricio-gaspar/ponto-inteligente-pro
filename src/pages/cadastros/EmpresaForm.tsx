import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Building2, Plus, Upload, X } from 'lucide-react';
import { getCompanyById, createCompany, updateCompany } from '@/services/databaseService';
import { Company } from '@/types';
import { useToast } from '@/hooks/use-toast';

const ESTADOS_BRASIL = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG',
  'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'
];

const CIDADES_EXEMPLO = [
  'São Paulo', 'Rio de Janeiro', 'Belo Horizonte', 'São Roque', 'Campinas', 
  'Curitiba', 'Porto Alegre', 'Salvador', 'Fortaleza', 'Brasília'
];

interface FormData {
  nome: string;
  tipo_documento: 'CNPJ' | 'CPF';
  cnpj: string;
  inscricao: string;
  endereco: string;
  bairro: string;
  cidade: string;
  cep: string;
  estado: string;
  pais: string;
  telefone: string;
  fax: string;
  cei: string;
  numero_folha: string;
  responsavel_nome: string;
  responsavel_cargo: string;
  responsavel_email: string;
  logotipo_base64: string;
  rep_c: boolean;
  rep_a: boolean;
  rep_p: boolean;
}

const initialFormData: FormData = {
  nome: '',
  tipo_documento: 'CNPJ',
  cnpj: '',
  inscricao: '',
  endereco: '',
  bairro: '',
  cidade: '',
  cep: '',
  estado: '',
  pais: 'Brasil',
  telefone: '',
  fax: '',
  cei: '',
  numero_folha: '',
  responsavel_nome: '',
  responsavel_cargo: '',
  responsavel_email: '',
  logotipo_base64: '',
  rep_c: false,
  rep_a: false,
  rep_p: true,
};

// Máscaras
const maskCNPJ = (value: string) => {
  return value
    .replace(/\D/g, '')
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2')
    .slice(0, 18);
};

const maskCPF = (value: string) => {
  return value
    .replace(/\D/g, '')
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d{1,2})$/, '$1-$2')
    .slice(0, 14);
};

const maskCEP = (value: string) => {
  return value
    .replace(/\D/g, '')
    .replace(/(\d{5})(\d)/, '$1-$2')
    .slice(0, 9);
};

const maskPhone = (value: string) => {
  const cleaned = value.replace(/\D/g, '');
  if (cleaned.length <= 10) {
    return cleaned
      .replace(/(\d{2})(\d)/, '($1) $2')
      .replace(/(\d{4})(\d)/, '$1-$2');
  }
  return cleaned
    .replace(/(\d{2})(\d)/, '($1) $2')
    .replace(/(\d{5})(\d)/, '$1-$2')
    .slice(0, 15);
};

export default function EmpresaForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  const [formData, setFormData] = useState<FormData>(initialFormData);
  const [isLoading, setIsLoading] = useState(false);
  const isEditing = !!id;

  useEffect(() => {
    if (id) {
      const company = getCompanyById(id);
      if (company) {
        setFormData({
          nome: company.nome || '',
          tipo_documento: company.tipo_documento || 'CNPJ',
          cnpj: company.cnpj || '',
          inscricao: company.inscricao || '',
          endereco: company.endereco || '',
          bairro: company.bairro || '',
          cidade: company.cidade || '',
          cep: company.cep || '',
          estado: company.estado || '',
          pais: company.pais || 'Brasil',
          telefone: company.telefone || '',
          fax: company.fax || '',
          cei: company.cei || '',
          numero_folha: company.numero_folha || '',
          responsavel_nome: company.responsavel_nome || '',
          responsavel_cargo: company.responsavel_cargo || '',
          responsavel_email: company.responsavel_email || '',
          logotipo_base64: company.logotipo_base64 || '',
          rep_c: company.rep_c || false,
          rep_a: company.rep_a || false,
          rep_p: company.rep_p || false,
        });
      }
    }
  }, [id]);

  const handleChange = (field: keyof FormData, value: string | boolean) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handleDocumentoChange = (value: string) => {
    const mask = formData.tipo_documento === 'CNPJ' ? maskCNPJ : maskCPF;
    handleChange('cnpj', mask(value));
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 1024 * 1024) {
      toast({
        title: 'Arquivo muito grande',
        description: 'O tamanho máximo é de 1 MB.',
        variant: 'destructive',
      });
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      handleChange('logotipo_base64', event.target?.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleClearLogo = () => {
    handleChange('logotipo_base64', '');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      const companyData = {
        nome: formData.nome,
        tipo_documento: formData.tipo_documento,
        cnpj: formData.cnpj,
        inscricao: formData.inscricao,
        endereco: formData.endereco,
        bairro: formData.bairro,
        cidade: formData.cidade,
        cep: formData.cep,
        estado: formData.estado,
        pais: formData.pais,
        telefone: formData.telefone || undefined,
        fax: formData.fax || undefined,
        cei: formData.cei || undefined,
        numero_folha: formData.numero_folha || undefined,
        responsavel_nome: formData.responsavel_nome,
        responsavel_cargo: formData.responsavel_cargo,
        responsavel_email: formData.responsavel_email || undefined,
        logotipo_base64: formData.logotipo_base64 || undefined,
        rep_c: formData.rep_c,
        rep_a: formData.rep_a,
        rep_p: formData.rep_p,
        rep_config: {
          permitir_foto: true,
          permitir_geolocalizacao: true,
          tolerancia_minutos: 10,
        },
      };

      if (isEditing && id) {
        updateCompany(id, companyData);
        toast({
          title: 'Empresa atualizada',
          description: 'Os dados da empresa foram atualizados com sucesso.',
        });
      } else {
        createCompany(companyData);
        toast({
          title: 'Empresa cadastrada',
          description: 'A empresa foi cadastrada com sucesso.',
        });
      }

      navigate('/cadastros/empresas');
    } catch (error) {
      toast({
        title: 'Erro',
        description: 'Não foi possível salvar a empresa.',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6 max-w-4xl">
        <div className="flex items-center gap-3">
          <Building2 className="h-6 w-6 text-primary" />
          <h1 className="text-xl font-semibold text-foreground">EMPRESA</h1>
        </div>

        <form onSubmit={handleSubmit} className="space-y-8">
          {/* DADOS DE IDENTIFICAÇÃO */}
          <section className="space-y-4">
            <h2 className="text-sm font-semibold text-foreground uppercase tracking-wide border-b pb-2">
              DADOS DE IDENTIFICAÇÃO
            </h2>
            
            <div className="grid gap-4">
              <div className="grid grid-cols-[180px_1fr] items-center gap-4">
                <Label className="text-right">
                  Nome <span className="text-destructive">*</span>
                </Label>
                <Input
                  value={formData.nome}
                  onChange={(e) => handleChange('nome', e.target.value)}
                  placeholder="Razão Social da Empresa"
                  required
                  className="max-w-md"
                />
              </div>

              <div className="grid grid-cols-[180px_1fr] items-center gap-4">
                <Label className="text-right">Documento</Label>
                <div className="flex gap-2 items-center">
                  <Select
                    value={formData.tipo_documento}
                    onValueChange={(value: 'CNPJ' | 'CPF') => {
                      handleChange('tipo_documento', value);
                      handleChange('cnpj', '');
                    }}
                  >
                    <SelectTrigger className="w-[100px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="CNPJ">CNPJ</SelectItem>
                      <SelectItem value="CPF">CPF</SelectItem>
                    </SelectContent>
                  </Select>
                  <span className="text-destructive">*</span>
                  <Input
                    value={formData.cnpj}
                    onChange={(e) => handleDocumentoChange(e.target.value)}
                    placeholder={formData.tipo_documento === 'CNPJ' ? '00.000.000/0000-00' : '000.000.000-00'}
                    required
                    className="max-w-[180px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-[180px_1fr] items-center gap-4">
                <Label className="text-right">
                  Inscrição <span className="text-destructive">*</span>
                </Label>
                <Input
                  value={formData.inscricao}
                  onChange={(e) => handleChange('inscricao', e.target.value)}
                  placeholder="ISENTO ou número"
                  required
                  className="max-w-[180px]"
                />
              </div>
            </div>
          </section>

          {/* DADOS GENÉRICOS */}
          <section className="space-y-4">
            <h2 className="text-sm font-semibold text-foreground uppercase tracking-wide border-b pb-2">
              DADOS GENÉRICOS
            </h2>
            
            <div className="grid gap-4">
              <div className="grid grid-cols-[180px_1fr] items-center gap-4">
                <Label className="text-right">
                  Endereço <span className="text-destructive">*</span>
                </Label>
                <Input
                  value={formData.endereco}
                  onChange={(e) => handleChange('endereco', e.target.value)}
                  placeholder="Rua, Avenida, etc."
                  required
                  className="max-w-md"
                />
              </div>

              <div className="grid grid-cols-[180px_1fr] items-center gap-4">
                <Label className="text-right">
                  Bairro <span className="text-destructive">*</span>
                </Label>
                <Input
                  value={formData.bairro}
                  onChange={(e) => handleChange('bairro', e.target.value)}
                  placeholder="Bairro"
                  required
                  className="max-w-[200px]"
                />
              </div>

              <div className="grid grid-cols-[180px_1fr] items-center gap-4">
                <Label className="text-right">
                  Cidade <span className="text-destructive">*</span>
                </Label>
                <div className="flex gap-2 items-center">
                  <Select
                    value={formData.cidade}
                    onValueChange={(value) => handleChange('cidade', value)}
                  >
                    <SelectTrigger className="w-[250px]">
                      <SelectValue placeholder="Selecione..." />
                    </SelectTrigger>
                    <SelectContent>
                      {CIDADES_EXEMPLO.map((cidade) => (
                        <SelectItem key={cidade} value={cidade}>{cidade}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button type="button" variant="outline" size="icon">
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-[180px_1fr] items-center gap-4">
                <Label className="text-right">
                  CEP <span className="text-destructive">*</span>
                </Label>
                <Input
                  value={formData.cep}
                  onChange={(e) => handleChange('cep', maskCEP(e.target.value))}
                  placeholder="00000-000"
                  required
                  className="max-w-[150px]"
                />
              </div>

              <div className="grid grid-cols-[180px_1fr] items-center gap-4">
                <Label className="text-right">
                  Estado/Distrito <span className="text-destructive">*</span>
                </Label>
                <Select
                  value={formData.estado}
                  onValueChange={(value) => handleChange('estado', value)}
                >
                  <SelectTrigger className="w-[100px]">
                    <SelectValue placeholder="UF" />
                  </SelectTrigger>
                  <SelectContent>
                    {ESTADOS_BRASIL.map((uf) => (
                      <SelectItem key={uf} value={uf}>{uf}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-[180px_1fr] items-center gap-4">
                <Label className="text-right">
                  País <span className="text-destructive">*</span>
                </Label>
                <Input
                  value={formData.pais}
                  onChange={(e) => handleChange('pais', e.target.value)}
                  required
                  className="max-w-[200px]"
                />
              </div>

              <div className="grid grid-cols-[180px_1fr] items-center gap-4">
                <Label className="text-right">Telefone</Label>
                <Input
                  value={formData.telefone}
                  onChange={(e) => handleChange('telefone', maskPhone(e.target.value))}
                  placeholder="(00) 0000-0000"
                  className="max-w-[180px]"
                />
              </div>

              <div className="grid grid-cols-[180px_1fr] items-center gap-4">
                <Label className="text-right">Fax</Label>
                <Input
                  value={formData.fax}
                  onChange={(e) => handleChange('fax', maskPhone(e.target.value))}
                  placeholder="(00) 0000-0000"
                  className="max-w-[180px]"
                />
              </div>

              <div className="grid grid-cols-[180px_1fr] items-center gap-4">
                <Label className="text-right">CEI</Label>
                <Input
                  value={formData.cei}
                  onChange={(e) => handleChange('cei', e.target.value)}
                  className="max-w-[180px]"
                />
              </div>

              <div className="grid grid-cols-[180px_1fr] items-center gap-4">
                <Label className="text-right">Nº Folha</Label>
                <Input
                  value={formData.numero_folha}
                  onChange={(e) => handleChange('numero_folha', e.target.value)}
                  className="max-w-[150px]"
                />
              </div>
            </div>
          </section>

          {/* RESPONSÁVEL */}
          <section className="space-y-4">
            <h2 className="text-sm font-semibold text-foreground uppercase tracking-wide border-b pb-2">
              RESPONSÁVEL
            </h2>
            
            <div className="grid gap-4">
              <div className="grid grid-cols-[180px_1fr] items-center gap-4">
                <Label className="text-right">
                  Responsável Nome <span className="text-destructive">*</span>
                </Label>
                <Input
                  value={formData.responsavel_nome}
                  onChange={(e) => handleChange('responsavel_nome', e.target.value)}
                  required
                  className="max-w-md"
                />
              </div>

              <div className="grid grid-cols-[180px_1fr] items-center gap-4">
                <Label className="text-right">
                  Responsável Cargo <span className="text-destructive">*</span>
                </Label>
                <Input
                  value={formData.responsavel_cargo}
                  onChange={(e) => handleChange('responsavel_cargo', e.target.value)}
                  required
                  className="max-w-md"
                />
              </div>

              <div className="grid grid-cols-[180px_1fr] items-center gap-4">
                <Label className="text-right">Responsável Email</Label>
                <Input
                  type="email"
                  value={formData.responsavel_email}
                  onChange={(e) => handleChange('responsavel_email', e.target.value)}
                  className="max-w-md"
                />
              </div>
            </div>
          </section>

          {/* LOGOTIPO DE RELATÓRIOS */}
          <section className="space-y-4">
            <h2 className="text-sm font-semibold text-foreground uppercase tracking-wide border-b pb-2">
              LOGOTIPO DE RELATÓRIOS
            </h2>
            
            <div className="grid grid-cols-[180px_1fr] items-start gap-4">
              <div></div>
              <div className="space-y-3">
                <div className="border-2 border-dashed border-muted-foreground/25 rounded-lg p-4 w-[300px] h-[120px] flex items-center justify-center bg-muted/20">
                  {formData.logotipo_base64 ? (
                    <img 
                      src={formData.logotipo_base64} 
                      alt="Logotipo" 
                      className="max-w-full max-h-full object-contain"
                    />
                  ) : (
                    <div className="text-center text-muted-foreground text-sm">
                      <Upload className="h-8 w-8 mx-auto mb-2 opacity-50" />
                      Nenhum logotipo
                    </div>
                  )}
                </div>
                
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Alterar
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleClearLogo}
                    disabled={!formData.logotipo_base64}
                  >
                    Limpar
                  </Button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </div>
                
                <div className="bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 rounded p-3 text-sm text-sky-700 dark:text-sky-300 max-w-md">
                  As dimensões máximas para o logotipo de relatórios são 2000 x 576. Valores superiores serão
                  redimensionados automaticamente mantendo a proporcionalidade. O tamanho máximo é de 1 MB e
                  o formato deve ser JPG.
                </div>
              </div>
            </div>
          </section>

          {/* PORTARIA 671 */}
          <section className="space-y-4">
            <h2 className="text-sm font-semibold text-foreground uppercase tracking-wide border-b pb-2">
              PORTARIA 671
            </h2>
            
            <div className="grid grid-cols-[180px_1fr] items-start gap-4">
              <div></div>
              <div className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  Tipos de REPs utilizados por esta empresa
                </p>
                
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="rep_c"
                      checked={formData.rep_c}
                      onCheckedChange={(checked) => handleChange('rep_c', !!checked)}
                    />
                    <Label htmlFor="rep_c" className="font-normal">REP - C</Label>
                  </div>
                  
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="rep_a"
                      checked={formData.rep_a}
                      onCheckedChange={(checked) => handleChange('rep_a', !!checked)}
                    />
                    <Label htmlFor="rep_a" className="font-normal">REP - A</Label>
                  </div>
                  
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="rep_p"
                      checked={formData.rep_p}
                      onCheckedChange={(checked) => handleChange('rep_p', !!checked)}
                    />
                    <Label htmlFor="rep_p" className="font-normal">REP - P</Label>
                  </div>
                </div>

                <div className="space-y-2 pt-2">
                  <a href="#" className="text-primary hover:underline text-sm block">
                    Atestado Técnico
                  </a>
                  
                  <div className="bg-amber-50/80 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 rounded p-3 text-sm text-amber-800 dark:text-amber-300">
                    Uma vez gerado o Atestado Técnico, não será mais possível alterar a legislação do sistema e alguns
                    dados desta empresa: Nome, Documento e Tipos de REPs utilizados.
                  </div>
                  
                  <a href="#" className="text-primary hover:underline text-sm block">
                    Inclusão de Ponto Manual
                  </a>
                  <a href="#" className="text-primary hover:underline text-sm block">
                    Fechamento de Ponto
                  </a>
                </div>

                <p className="text-destructive text-sm font-medium">
                  * Preenchimento obrigatório.
                </p>

                <div className="bg-amber-50/80 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 rounded p-3 text-sm text-amber-800 dark:text-amber-300">
                  De acordo com o anexo V da Portaria 671, <strong>não será possível excluir</strong> a empresa uma vez que esta
                  for cadastrada.{' '}
                  <a 
                    href="https://www.in.gov.br/en/web/dou/-/portaria-338094139" 
                    target="_blank" 
                    rel="noopener noreferrer"
                    className="text-primary hover:underline"
                  >
                    https://www.in.gov.br/en/web/dou/-/portaria-338094139
                  </a>
                </div>
              </div>
            </div>
          </section>

          {/* Botões de ação */}
          <div className="flex gap-3 pt-6 border-t">
            <Button 
              type="submit" 
              disabled={isLoading}
              className="bg-primary hover:bg-primary/90"
            >
              Salvar
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => navigate('/cadastros/empresas')}
            >
              Cancelar
            </Button>
          </div>
        </form>
      </div>
    </AppLayout>
  );
}
