import React, { useCallback, useState, useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { Settings, Plus, CalendarIcon, User, Table2, ShieldCheck, ShieldOff, Camera, Loader2, Globe, ShieldAlert } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { supabase } from '@/integrations/supabase/client';
import { TabDadosAdicionais } from '@/components/funcionario/TabDadosAdicionais';
import { TabCentral } from '@/components/funcionario/TabCentral';
import { TabAfastamentos } from '@/components/funcionario/TabAfastamentos';
import { TabArquivos } from '@/components/funcionario/TabArquivos';
import { TabEquipamentos } from '@/components/funcionario/TabEquipamentos';
import { BiometricReferenceCapture } from '@/components/funcionario/BiometricReferenceCapture';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { useOrganization } from '@/contexts/OrganizationContext';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog';

// Máscaras
const formatCPF = (value: string) => {
  const digits = value.replace(/\D/g, '').slice(0, 11);
  return digits
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d{1,2})$/, '$1-$2');
};

export default function FuncionarioForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user } = useAuth();
  const { activeOrganizationId } = useOrganization();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isEditing = Boolean(id);
  const [loading, setLoading] = useState(false);
  const [lgpdConsentDialogOpen, setLgpdConsentDialogOpen] = useState(false);
  const [lgpdConsentRegistered, setLgpdConsentRegistered] = useState(false);

  const [companies, setCompanies] = useState<{ id: string; nome: string }[]>([]);
  const [schedules, setSchedules] = useState<{ id: string; descricao: string }[]>([]);
  const [departamentos, setDepartamentos] = useState<string[]>([]);
  const [funcoes, setFuncoes] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState('dados-genericos');
  const [admissaoText, setAdmissaoText] = useState('');
  const [demissaoText, setDemissaoText] = useState('');

  const [formData, setFormData] = useState({
    nome: '',
    cpf: '',
    numero_folha: '',
    pis_pasep: '',
    numero_identificador: '',
    data_alteracao: '',
    foto_base64: '',
    empresa_id: '',
    horario_id: '',
    funcao: '',
    departamento: '',
    estrutura: '',
    data_admissao: undefined as Date | undefined,
    data_demissao: undefined as Date | undefined,
    motivo_demissao: '',
    ctps: '',
    observacoes: '',
    matricula: '',
    facial_enabled: false,
    ativo: true,
    // Dados Adicionais
    endereco: '',
    bairro: '',
    cidade: '',
    estado_uf: '',
    cep: '',
    telefone: '',
    celular: '',
    email_pessoal: '',
    data_nascimento: '',
    sexo: '',
    estado_civil: '',
    escolaridade: '',
    nacionalidade: '',
    naturalidade: '',
    nome_mae: '',
    nome_pai: '',
    rg: '',
    rg_orgao: '',
    titulo_eleitor: '',
    reservista: '',
    banco: '',
    agencia: '',
    conta: '',
    pix: '',
    portal_nivel: 'leitura',
    // Características Biométricas Auxiliares
    cor_cabelo: '',
    usa_oculos: false,
  });

  const loadRelatedData = useCallback(async () => {
    if (!activeOrganizationId) return;
    const [companiesRes, schedulesRes, deptsRes, funcoesRes] = await Promise.all([
      supabase.from('companies').select('id, nome').eq('organization_id', activeOrganizationId!).order('nome'),
      supabase.from('schedules').select('id, descricao').eq('organization_id', activeOrganizationId!).eq('desativado', false).order('descricao'),
      supabase.from('departments').select('descricao').eq('organization_id', activeOrganizationId!).order('descricao'),
      supabase.from('funcoes').select('descricao').eq('organization_id', activeOrganizationId!).order('descricao'),
    ]);
    setCompanies(companiesRes.data || []);
    setSchedules(schedulesRes.data || []);
    setDepartamentos((deptsRes.data || []).map(d => d.descricao));
    setFuncoes((funcoesRes.data || []).map(f => f.descricao));
  }, [activeOrganizationId]);

  const loadEmployee = useCallback(async (employeeId: string) => {
    if (!activeOrganizationId) return;
    const { data: employee, error } = await supabase
      .from('employees')
      .select('*')
      .eq('organization_id', activeOrganizationId!)
      .eq('id', employeeId)
      .maybeSingle();

    if (error || !employee) return;

    const { data: biometricConsent } = await supabase
      .from('biometric_consents')
      .select('id')
      .eq('organization_id', activeOrganizationId)
      .eq('employee_id', employeeId)
      .order('data_aceite', { ascending: false })
      .limit(1)
      .maybeSingle();
    setLgpdConsentRegistered(Boolean(biometricConsent));

    setFormData({
      nome: employee.nome,
      cpf: employee.cpf,
      numero_folha: employee.numero_folha || '',
      pis_pasep: employee.pis_pasep || '',
      numero_identificador: employee.numero_identificador || '',
      data_alteracao: employee.updated_at
        ? format(new Date(employee.updated_at), "dd/MM/yyyy HH:mm:ss")
        : '',
      foto_base64: employee.foto_base64 || '',
      empresa_id: employee.empresa_id,
      horario_id: employee.horario_id,
      funcao: employee.funcao || '',
      departamento: employee.departamento || '',
      estrutura: employee.estrutura || '',
      data_admissao: employee.data_admissao
        ? new Date(employee.data_admissao + 'T00:00:00')
        : undefined,
      data_demissao: employee.data_demissao
        ? new Date(employee.data_demissao + 'T00:00:00')
        : undefined,
      motivo_demissao: employee.motivo_demissao || '',
      ctps: employee.ctps || '',
      observacoes: employee.observacoes || '',
      matricula: employee.matricula,
      facial_enabled: employee.facial_enabled,
      ativo: employee.ativo,
      // Dados Adicionais
      endereco: (employee as any).endereco || '',
      bairro: (employee as any).bairro || '',
      cidade: (employee as any).cidade || '',
      estado_uf: (employee as any).estado || '',
      cep: (employee as any).cep || '',
      telefone: (employee as any).telefone || '',
      celular: (employee as any).celular || '',
      email_pessoal: (employee as any).email || '',
      data_nascimento: (employee as any).data_nascimento || '',
      sexo: (employee as any).sexo || '',
      estado_civil: (employee as any).estado_civil || '',
      escolaridade: (employee as any).escolaridade || '',
      nacionalidade: (employee as any).nacionalidade || '',
      naturalidade: (employee as any).naturalidade || '',
      nome_mae: (employee as any).nome_mae || '',
      nome_pai: (employee as any).nome_pai || '',
      rg: (employee as any).rg || '',
      rg_orgao: (employee as any).rg_orgao || '',
      titulo_eleitor: (employee as any).titulo_eleitor || '',
      reservista: (employee as any).reservista || '',
      banco: (employee as any).banco || '',
      agencia: (employee as any).agencia || '',
      conta: (employee as any).conta || '',
      pix: (employee as any).pix || '',
      portal_nivel: (employee as any).portal_nivel || 'leitura',
      // Características Biométricas Auxiliares
      cor_cabelo: (employee as any).cor_cabelo || '',
      usa_oculos: (employee as any).usa_oculos ?? false,
    });
    if (employee.data_admissao) {
      const d = new Date(employee.data_admissao + 'T00:00:00');
      setAdmissaoText(format(d, 'dd/MM/yyyy'));
    }
    if (employee.data_demissao) {
      const d = new Date(employee.data_demissao + 'T00:00:00');
      setDemissaoText(format(d, 'dd/MM/yyyy'));
    }
  }, [activeOrganizationId]);

  useEffect(() => {
    void loadRelatedData();
    if (id) {
      void loadEmployee(id);
    }
  }, [id, loadEmployee, loadRelatedData]);

  const cropFacialRegion = (img: HTMLImageElement, maxSize = 480): string => {
    const canvas = document.createElement('canvas');
    canvas.width = maxSize;
    canvas.height = maxSize;
    const ctx = canvas.getContext('2d')!;
    const cropW = img.width * 0.6;
    const cropH = img.height * 0.7;
    const sx = (img.width - cropW) / 2;
    const sy = img.height * 0.15;
    ctx.drawImage(img, sx, sy, cropW, cropH, 0, 0, maxSize, maxSize);
    return canvas.toDataURL('image/jpeg', 0.85);
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 2 * 1024 * 1024) {
        toast({
          title: 'Erro',
          description: 'A foto deve ter no máximo 2MB.',
          variant: 'destructive',
        });
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        const img = new Image();
        img.onload = () => {
          const cropped = cropFacialRegion(img);
          setFormData(prev => ({ ...prev, foto_base64: cropped }));
        };
        img.onerror = () => {
          // Fallback: usa a imagem original se o crop falhar
          setFormData(prev => ({ ...prev, foto_base64: reader.result as string }));
        };
        img.src = reader.result as string;
      };
      reader.readAsDataURL(file);
    }
  };

  const generatePIS = () => {
    // Auxilia dados de homologação. Em produção, confirme o PIS/PASEP documental.
    const randomBytes = crypto.getRandomValues(new Uint32Array(2));
    const base = (
      (BigInt(randomBytes[0]) << 32n) | BigInt(randomBytes[1])
    ).toString().slice(0, 10).padStart(10, '0');
    const weights = [3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    let sum = 0;
    for (let i = 0; i < 10; i++) {
      sum += parseInt(base[i]) * weights[i];
    }
    const remainder = sum % 11;
    const digit = remainder < 2 ? 0 : 11 - remainder;
    const pis = base + digit;
    setFormData({ ...formData, pis_pasep: pis });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.nome || !formData.cpf || !formData.numero_folha) {
      toast({
        title: 'Campos obrigatórios',
        description: 'Preencha todos os campos obrigatórios.',
        variant: 'destructive',
      });
      return;
    }

    if (!formData.empresa_id || !formData.horario_id) {
      toast({
        title: 'Campos obrigatórios',
        description: 'Selecione a empresa e o horário.',
        variant: 'destructive',
      });
      return;
    }

    setLoading(true);
    try {
      const employeeData: Record<string, any> = {
        organization_id: activeOrganizationId,
        nome: formData.nome,
        cpf: formData.cpf,
        numero_folha: formData.numero_folha,
        pis_pasep: formData.pis_pasep || null,
        numero_identificador: formData.numero_identificador || null,
        foto_base64: formData.foto_base64 || null,
        empresa_id: formData.empresa_id,
        horario_id: formData.horario_id,
        funcao: formData.funcao || null,
        departamento: formData.departamento || null,
        estrutura: formData.estrutura || null,
        data_admissao: formData.data_admissao?.toISOString().split('T')[0] || null,
        data_demissao: formData.data_demissao?.toISOString().split('T')[0] || null,
        motivo_demissao: formData.motivo_demissao || null,
        ctps: formData.ctps || null,
        observacoes: formData.observacoes || null,
        matricula: formData.matricula || formData.numero_folha,
        facial_enabled: formData.foto_base64 ? formData.facial_enabled : false,
        ativo: formData.ativo,
        // Dados Adicionais
        endereco: formData.endereco || null,
        bairro: formData.bairro || null,
        cidade: formData.cidade || null,
        estado: formData.estado_uf || null,
        cep: formData.cep || null,
        telefone: formData.telefone || null,
        celular: formData.celular || null,
        email: formData.email_pessoal || null,
        data_nascimento: formData.data_nascimento || null,
        sexo: formData.sexo || null,
        estado_civil: formData.estado_civil || null,
        escolaridade: formData.escolaridade || null,
        nacionalidade: formData.nacionalidade || null,
        naturalidade: formData.naturalidade || null,
        nome_mae: formData.nome_mae || null,
        nome_pai: formData.nome_pai || null,
        rg: formData.rg || null,
        rg_orgao: formData.rg_orgao || null,
        titulo_eleitor: formData.titulo_eleitor || null,
        reservista: formData.reservista || null,
        banco: formData.banco || null,
        agencia: formData.agencia || null,
        conta: formData.conta || null,
        pix: formData.pix || null,
        portal_nivel: formData.portal_nivel || 'leitura',
        cor_cabelo: formData.cor_cabelo || null,
        usa_oculos: formData.usa_oculos ?? false,
      };

      if (isEditing && id) {
        const { error } = await supabase
          .from('employees')
          .update(employeeData as any)
          .eq('organization_id', activeOrganizationId!)
          .eq('id', id);
        if (error) throw error;
        toast({
          title: 'Funcionário atualizado',
          description: 'Os dados foram salvos com sucesso.',
        });
      } else {
        const { error } = await supabase
          .from('employees')
          .insert(employeeData as any);
        if (error) throw error;
        toast({
          title: 'Funcionário cadastrado',
          description: 'O funcionário foi cadastrado com sucesso.',
        });
      }
      navigate('/cadastros/funcionarios');
    } catch (error: any) {
      console.error('Erro ao salvar funcionário:', error);
      toast({
        title: 'Erro',
        description: error?.message || 'Não foi possível salvar os dados.',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <AppLayout>
      <div className="max-w-5xl mx-auto">
        {/* Header */}
        <div className="flex items-center gap-3 mb-6 pb-4 border-b">
          <Settings className="w-6 h-6 text-primary" />
          <h1 className="text-xl font-semibold text-foreground uppercase tracking-wide">
            Funcionário
          </h1>
        </div>

        <form onSubmit={handleSubmit}>
          {/* DADOS DE IDENTIFICAÇÃO */}
          <div className="bg-card border rounded-lg p-6 mb-4">
            <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-6 pb-2 border-b">
              Dados de Identificação
            </h2>

            <div className="relative">
              {/* Foto - Canto direito */}
              <div className="absolute top-0 right-0">
                <div
                  className="w-[130px] h-[160px] border-2 border-dashed border-muted-foreground/30 rounded-lg flex items-center justify-center bg-muted/30 cursor-pointer hover:border-primary/50 transition-colors overflow-hidden"
                  onClick={() => fileInputRef.current?.click()}
                >
                  {formData.foto_base64 ? (
                    <img
                      src={formData.foto_base64}
                      alt="Foto"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <User className="w-16 h-16 text-muted-foreground/40" />
                  )}
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handlePhotoUpload}
                />
              </div>

              {/* Campos - Grid 2 colunas */}
              <div className="grid grid-cols-[160px_1fr] gap-y-3 gap-x-4 items-center max-w-[calc(100%-160px)]">
                <Label className="text-right text-sm">
                  Nome <span className="text-destructive">*</span>
                </Label>
                <Input
                  value={formData.nome}
                  onChange={(e) =>
                    setFormData({ ...formData, nome: e.target.value })
                  }
                  className="h-9"
                  placeholder="Nome completo do funcionário"
                />

                <Label className="text-right text-sm">
                  CPF <span className="text-destructive">*</span>
                </Label>
                <Input
                  value={formData.cpf}
                  onChange={(e) =>
                    setFormData({ ...formData, cpf: formatCPF(e.target.value) })
                  }
                  className="h-9 max-w-[180px]"
                  placeholder="000.000.000-00"
                />

                <Label className="text-right text-sm">
                  Nº Folha <span className="text-destructive">*</span>
                </Label>
                <Input
                  value={formData.numero_folha}
                  onChange={(e) =>
                    setFormData({ ...formData, numero_folha: e.target.value })
                  }
                  className="h-9 max-w-[120px]"
                  placeholder="001"
                />

                <Label className="text-right text-sm">Nº PIS/PASEP</Label>
                <div className="flex items-center gap-2">
                  <Input
                    value={formData.pis_pasep}
                    onChange={(e) =>
                      setFormData({ ...formData, pis_pasep: e.target.value })
                    }
                    className="h-9 max-w-[180px]"
                    placeholder="00000000000"
                  />
                  <button
                    type="button"
                    onClick={generatePIS}
                    className="text-sm text-primary hover:underline whitespace-nowrap"
                  >
                    Sugerir Nº PIS/PASEP
                  </button>
                </div>

                <Label className="text-right text-sm">Nº Identificador</Label>
                <Input
                  value={formData.numero_identificador}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      numero_identificador: e.target.value,
                    })
                  }
                  className="h-9 max-w-[120px]"
                />

                <Label className="text-right text-sm">Data Alteração</Label>
                <Input
                  value={formData.data_alteracao}
                  readOnly
                  disabled
                  className="h-9 max-w-[200px] bg-muted/50"
                />
              </div>
            </div>
          </div>

          {/* ABAS */}
          <div className="bg-card border rounded-lg overflow-hidden">
            <Tabs value={activeTab} onValueChange={setActiveTab}>
              <TabsList className="w-full justify-start rounded-none border-b bg-muted/30 h-auto p-0">
                <TabsTrigger
                  value="dados-genericos"
                  className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-4 py-3 text-sm"
                >
                  DADOS GENÉRICOS
                </TabsTrigger>
                <TabsTrigger
                  value="dados-adicionais"
                  className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-4 py-3 text-sm"
                >
                  DADOS ADICIONAIS
                </TabsTrigger>
                <TabsTrigger
                  value="biometrias"
                  className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-4 py-3 text-sm"
                >
                  BIOMETRIAS
                </TabsTrigger>
                <TabsTrigger
                  value="central"
                  className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-4 py-3 text-sm"
                >
                  CENTRAL DO FUNCIONÁRIO
                </TabsTrigger>
                <TabsTrigger
                  value="equipamentos"
                  className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-4 py-3 text-sm"
                >
                  EQUIPAMENTOS
                </TabsTrigger>
                <TabsTrigger
                  value="afastamentos"
                  className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-4 py-3 text-sm"
                >
                  AFASTAMENTOS
                </TabsTrigger>
                <TabsTrigger
                  value="arquivos"
                  className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-4 py-3 text-sm"
                >
                  ARQUIVOS
                </TabsTrigger>
              </TabsList>

              {/* ABA DADOS GENÉRICOS */}
              <TabsContent value="dados-genericos" className="p-6 mt-0">
                <div className="grid grid-cols-[160px_1fr] gap-y-3 gap-x-4 items-center max-w-2xl">
                  <Label className="text-right text-sm">
                    Empresa <span className="text-destructive">*</span>
                  </Label>
                  <div className="flex items-center gap-2">
                    <Select
                      value={formData.empresa_id}
                      onValueChange={(value) =>
                        setFormData({ ...formData, empresa_id: value })
                      }
                    >
                      <SelectTrigger className="h-9 flex-1">
                        <SelectValue placeholder="Selecione..." />
                      </SelectTrigger>
                      <SelectContent>
                        {companies.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.nome}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-9 w-9 shrink-0"
                      onClick={() => navigate('/cadastros/empresas/nova')}
                    >
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>

                  <Label className="text-right text-sm">
                    Horário <span className="text-destructive">*</span>
                  </Label>
                  <div className="flex items-center gap-2">
                    <Select
                      value={formData.horario_id}
                      onValueChange={(value) =>
                        setFormData({ ...formData, horario_id: value })
                      }
                    >
                      <SelectTrigger className="h-9 flex-1">
                        <SelectValue placeholder="Selecione..." />
                      </SelectTrigger>
                      <SelectContent>
                        {schedules.map((s) => (
                          <SelectItem key={s.id} value={s.id}>
                            {s.descricao}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-9 w-9 shrink-0"
                      onClick={() => navigate('/cadastros/horarios')}
                    >
                      <Table2 className="h-4 w-4" />
                    </Button>
                  </div>

                  <Label className="text-right text-sm">
                    Função <span className="text-destructive">*</span>
                  </Label>
                  <div className="flex items-center gap-2">
                    <Select
                      value={formData.funcao}
                      onValueChange={(value) =>
                        setFormData({ ...formData, funcao: value })
                      }
                    >
                      <SelectTrigger className="h-9 flex-1">
                        <SelectValue placeholder="Selecione..." />
                      </SelectTrigger>
                      <SelectContent>
                        {funcoes.map((f) => (
                          <SelectItem key={f} value={f}>
                            {f}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-9 w-9 shrink-0"
                    >
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>

                  <Label className="text-right text-sm">
                    Departamento <span className="text-destructive">*</span>
                  </Label>
                  <div className="flex items-center gap-2">
                    <Select
                      value={formData.departamento}
                      onValueChange={(value) =>
                        setFormData({ ...formData, departamento: value })
                      }
                    >
                      <SelectTrigger className="h-9 flex-1">
                        <SelectValue placeholder="Selecione..." />
                      </SelectTrigger>
                      <SelectContent>
                        {departamentos.map((d) => (
                          <SelectItem key={d} value={d}>
                            {d}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-9 w-9 shrink-0"
                      onClick={() => navigate('/cadastros/departamentos')}
                    >
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>

                  <Label className="text-right text-sm">Estrutura</Label>
                  <Select
                    value={formData.estrutura}
                    onValueChange={(value) =>
                      setFormData({ ...formData, estrutura: value })
                    }
                  >
                    <SelectTrigger className="h-9 max-w-xs">
                      <SelectValue placeholder="Selecione..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="matriz">Matriz</SelectItem>
                      <SelectItem value="filial">Filial</SelectItem>
                    </SelectContent>
                  </Select>

                  <Label className="text-right text-sm">
                    Admissão <span className="text-destructive">*</span>
                  </Label>
                  <div className="flex items-center gap-1 max-w-[200px]">
                    <Input
                      value={admissaoText}
                      onChange={(e) => {
                        const v = e.target.value.replace(/\D/g, '').slice(0, 8);
                        const masked = v.replace(/(\d{2})(\d)/, '$1/$2').replace(/(\d{2})(\d)/, '$1/$2');
                        setAdmissaoText(masked);
                        if (v.length === 8) {
                          const [dd, mm, yyyy] = masked.split('/');
                          const d = new Date(+yyyy, +mm - 1, +dd);
                          if (!isNaN(d.getTime()) && +dd >= 1 && +dd <= 31 && +mm >= 1 && +mm <= 12) {
                            setFormData({ ...formData, data_admissao: d });
                          }
                        } else {
                          setFormData({ ...formData, data_admissao: undefined });
                        }
                      }}
                      className="h-9 flex-1"
                      placeholder="dd/mm/aaaa"
                    />
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button variant="outline" size="icon" className="h-9 w-9 shrink-0">
                          <CalendarIcon className="h-4 w-4" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="start">
                        <Calendar
                          mode="single"
                          selected={formData.data_admissao}
                          onSelect={(date) => {
                            setFormData({ ...formData, data_admissao: date });
                            if (date) setAdmissaoText(format(date, 'dd/MM/yyyy'));
                          }}
                          locale={ptBR}
                          className="pointer-events-auto"
                        />
                      </PopoverContent>
                    </Popover>
                  </div>

                  <Label className="text-right text-sm">Demissão</Label>
                  <div className="flex items-center gap-1 max-w-[200px]">
                    <Input
                      value={demissaoText}
                      onChange={(e) => {
                        const v = e.target.value.replace(/\D/g, '').slice(0, 8);
                        const masked = v.replace(/(\d{2})(\d)/, '$1/$2').replace(/(\d{2})(\d)/, '$1/$2');
                        setDemissaoText(masked);
                        if (v.length === 8) {
                          const [dd, mm, yyyy] = masked.split('/');
                          const d = new Date(+yyyy, +mm - 1, +dd);
                          if (!isNaN(d.getTime()) && +dd >= 1 && +dd <= 31 && +mm >= 1 && +mm <= 12) {
                            setFormData({ ...formData, data_demissao: d });
                          }
                        } else {
                          setFormData({ ...formData, data_demissao: undefined });
                        }
                      }}
                      className="h-9 flex-1"
                      placeholder="dd/mm/aaaa"
                    />
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button variant="outline" size="icon" className="h-9 w-9 shrink-0">
                          <CalendarIcon className="h-4 w-4" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="start">
                        <Calendar
                          mode="single"
                          selected={formData.data_demissao}
                          onSelect={(date) => {
                            setFormData({ ...formData, data_demissao: date });
                            if (date) setDemissaoText(format(date, 'dd/MM/yyyy'));
                          }}
                          locale={ptBR}
                          className="pointer-events-auto"
                        />
                      </PopoverContent>
                    </Popover>
                  </div>

                  <Label className="text-right text-sm">Motivo de Demissão</Label>
                  <div className="flex items-center gap-2">
                    <Select
                      value={formData.motivo_demissao}
                      onValueChange={(value) =>
                        setFormData({ ...formData, motivo_demissao: value })
                      }
                      disabled={!formData.data_demissao}
                    >
                      <SelectTrigger
                        className={cn(
                          'h-9 flex-1 max-w-xs',
                          !formData.data_demissao && 'bg-muted/50'
                        )}
                      >
                        <SelectValue placeholder="Selecione..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="pedido">Pedido de demissão</SelectItem>
                        <SelectItem value="justa_causa">Justa causa</SelectItem>
                        <SelectItem value="sem_justa_causa">
                          Sem justa causa
                        </SelectItem>
                        <SelectItem value="acordo">Acordo mútuo</SelectItem>
                      </SelectContent>
                    </Select>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-9 w-9 shrink-0"
                      disabled={!formData.data_demissao}
                    >
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>

                  <Label className="text-right text-sm">CTPS</Label>
                  <Input
                    value={formData.ctps}
                    onChange={(e) =>
                      setFormData({ ...formData, ctps: e.target.value })
                    }
                    className="h-9 max-w-xs"
                    placeholder="Número da CTPS"
                  />

                  <Label className="text-right text-sm self-start pt-2">
                    Observações
                  </Label>
                  <Textarea
                    value={formData.observacoes}
                    onChange={(e) =>
                      setFormData({ ...formData, observacoes: e.target.value })
                    }
                    className="min-h-[80px]"
                    placeholder="Observações adicionais..."
                  />

                  <Label className="text-right text-sm flex items-center justify-end gap-1">
                    <Globe className="w-3.5 h-3.5" />
                    Nível Portal
                  </Label>
                  <Select
                    value={formData.portal_nivel}
                    onValueChange={(value) =>
                      setFormData({ ...formData, portal_nivel: value })
                    }
                  >
                    <SelectTrigger className="h-9 max-w-xs">
                      <SelectValue placeholder="Selecione..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="nenhum">Sem Acesso</SelectItem>
                      <SelectItem value="leitura">Somente Leitura</SelectItem>
                      <SelectItem value="completo">Acesso Completo</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </TabsContent>

              {/* ABA DADOS ADICIONAIS */}
              <TabsContent value="dados-adicionais" className="p-6 mt-0">
                <TabDadosAdicionais formData={formData} setFormData={setFormData} />
              </TabsContent>

              {/* ABA BIOMETRIAS */}
              <TabsContent value="biometrias" className="p-6 mt-0">
                <div className="max-w-md mx-auto space-y-6">
                  <div className="flex flex-col items-center gap-4">
                    <div className="w-[160px] h-[200px] rounded-xl border-2 border-dashed border-muted-foreground/30 bg-muted/30 flex items-center justify-center overflow-hidden">
                      {formData.foto_base64 ? (
                        <img src={formData.foto_base64} alt="Foto biométrica" className="w-full h-full object-cover" />
                      ) : (
                        <Camera className="w-16 h-16 text-muted-foreground/30" />
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between p-4 rounded-lg border bg-muted/20">
                    <div className="flex items-center gap-3">
                      {formData.foto_base64 && formData.facial_enabled ? (
                        <ShieldCheck className="w-6 h-6 text-primary" />
                      ) : (
                        <ShieldOff className="w-6 h-6 text-muted-foreground/50" />
                      )}
                      <div>
                        <p className="font-medium text-sm text-foreground">
                          {formData.foto_base64 ? (formData.facial_enabled ? 'Biometria Facial Ativa' : 'Biometria Facial Desativada') : 'Sem foto cadastrada'}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formData.foto_base64 ? 'A foto será usada para validação no quiosque' : 'Adicione uma foto na seção de identificação acima'}
                        </p>
                      </div>
                    </div>
                    <Switch
                      checked={formData.facial_enabled}
                      onCheckedChange={(checked) => {
                        if (checked && !lgpdConsentRegistered) {
                          // LGPD Art. 11 — exibir termo de consentimento antes de ativar
                          setLgpdConsentDialogOpen(true);
                        } else {
                          setFormData({ ...formData, facial_enabled: checked });
                          if (!checked) setLgpdConsentRegistered(false);
                        }
                      }}
                      disabled={!formData.foto_base64}
                    />
                  </div>
                  {lgpdConsentRegistered && (
                    <div className="flex items-center gap-2 p-3 rounded-lg border border-primary/30 bg-primary/5">
                      <ShieldAlert className="w-4 h-4 text-primary shrink-0" />
                      <p className="text-xs text-primary font-medium">
                        Consentimento LGPD registrado — Dados biométricos tratados com base legal (Art. 11, Lei 13.709/2018)
                      </p>
                    </div>
                  )}
                  {id && activeOrganizationId && lgpdConsentRegistered && formData.facial_enabled && formData.foto_base64 && (
                    <BiometricReferenceCapture organizationId={activeOrganizationId} employeeId={id} employeeName={formData.nome} />
                  )}
                  {!formData.foto_base64 && (
                    <p className="text-center text-sm text-muted-foreground">
                      Para ativar a biometria facial, adicione uma foto do funcionário na seção "Dados de Identificação".
                    </p>
                  )}

                  {/* Características Biométricas Auxiliares */}
                  <div className="border rounded-lg p-4 space-y-4 bg-muted/20">
                    <div>
                      <p className="text-sm font-semibold text-foreground">Características Biométricas Auxiliares</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Usadas como filtros de pré-seleção no reconhecimento sem IA
                      </p>
                    </div>
                    <div className="grid grid-cols-1 gap-3">
                      <div className="space-y-1.5">
                        <Label className="text-sm">Cor de cabelo predominante</Label>
                        <Select
                          value={formData.cor_cabelo || 'nao_informado'}
                          onValueChange={(v) => setFormData({ ...formData, cor_cabelo: v === 'nao_informado' ? '' : v })}
                        >
                          <SelectTrigger className="h-9">
                            <SelectValue placeholder="Selecione..." />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="nao_informado">Não informado</SelectItem>
                            <SelectItem value="preto">Preto</SelectItem>
                            <SelectItem value="castanho">Castanho</SelectItem>
                            <SelectItem value="loiro">Loiro</SelectItem>
                            <SelectItem value="grisalho">Grisalho / Branco</SelectItem>
                            <SelectItem value="ruivo">Ruivo</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="flex items-center justify-between py-1">
                        <div>
                          <p className="text-sm font-medium text-foreground">Usa óculos</p>
                          <p className="text-xs text-muted-foreground">Óculos de grau ou solar habitualmente</p>
                        </div>
                        <Switch
                          checked={formData.usa_oculos}
                          onCheckedChange={(v) => setFormData({ ...formData, usa_oculos: v })}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </TabsContent>

              {/* ABA CENTRAL */}
              <TabsContent value="central" className="p-6 mt-0">
                <TabCentral employeeId={id} formData={formData} companies={companies} schedules={schedules} />
              </TabsContent>

              {/* ABA EQUIPAMENTOS */}
              <TabsContent value="equipamentos" className="p-6 mt-0">
                <TabEquipamentos employeeId={id} />
              </TabsContent>

              {/* ABA AFASTAMENTOS */}
              <TabsContent value="afastamentos" className="p-6 mt-0">
                <TabAfastamentos employeeId={id} />
              </TabsContent>

              {/* ABA ARQUIVOS */}
              <TabsContent value="arquivos" className="p-6 mt-0">
                <TabArquivos employeeId={id} />
              </TabsContent>
            </Tabs>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between mt-6 pt-4 border-t">
            <p className="text-sm text-destructive">* Preenchimento obrigatório</p>
            <div className="flex gap-3">
              <Button type="submit" className="px-8" disabled={loading}>
                {loading && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                Salvar
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => navigate('/cadastros/funcionarios')}
              >
                Cancelar
              </Button>
            </div>
          </div>
        </form>

        {/* Diálogo de Consentimento LGPD — Art. 11, Lei 13.709/2018 */}
        <Dialog open={lgpdConsentDialogOpen} onOpenChange={setLgpdConsentDialogOpen}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <ShieldAlert className="h-5 w-5 text-primary" />
                Termo de Consentimento — LGPD
              </DialogTitle>
              <DialogDescription>
                Dados biométricos são dados sensíveis conforme Art. 11 da Lei 13.709/2018
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2 text-sm text-foreground">
              <div className="bg-muted/40 rounded-lg p-4 space-y-2 text-xs leading-relaxed border">
                <p className="font-semibold text-foreground">TERMO DE CONSENTIMENTO PARA TRATAMENTO DE DADOS BIOMÉTRICOS</p>
                <p>
                  Nos termos da <strong>Lei Geral de Proteção de Dados (Lei 13.709/2018 — LGPD)</strong>, especificamente do <strong>Art. 11</strong>, que classifica dados biométricos como dados pessoais sensíveis, confirmo que:
                </p>
                <ul className="list-disc list-inside space-y-1">
                  <li>O funcionário <strong>{formData.nome}</strong> foi informado sobre o tratamento de sua imagem biométrica;</li>
                  <li>O funcionário <strong>consentiu expressamente</strong> com o uso de reconhecimento facial para registro de ponto;</li>
                  <li>Os dados serão usados <strong>exclusivamente</strong> para controle de jornada (base legal: execução de contrato de trabalho);</li>
                  <li>O armazenamento é seguro, criptografado e com acesso restrito;</li>
                  <li>O funcionário tem direito de revogar este consentimento a qualquer momento.</li>
                </ul>
                <p className="text-muted-foreground">
                  Ao confirmar, o administrador declara que o consentimento foi obtido e este registro será gravado permanentemente no log de auditoria com data, hora e usuário responsável.
                </p>
              </div>
            </div>

            <DialogFooter className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setLgpdConsentDialogOpen(false);
                  setFormData(prev => ({ ...prev, facial_enabled: false }));
                }}
              >
                Cancelar
              </Button>
              <Button
              onClick={async () => {
                try {
                  if (!id || !activeOrganizationId) {
                    throw new Error('Funcionário ou organização ativa não identificado.');
                  }
                  const agora = new Date().toISOString();

                  // Hash do texto do termo (SHA-256 via Web Crypto)
                  const textoTermo = 'TERMO_CONSENTIMENTO_BIOMETRICO_v1.0_LGPD_Art11_Lei13709_2018';
                  const encoder = new TextEncoder();
                  const hashBuffer = await crypto.subtle.digest('SHA-256', encoder.encode(textoTermo));
                  const hashTermo = Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, '0')).join('');

                  // 1. Registrar na tabela biometric_consents (LGPD Art. 11)
                  const { error: consentError } = await supabase
                    .from('biometric_consents')
                    .insert({
                      organization_id: activeOrganizationId,
                      employee_id: id,
                      versao_termo: '1.0',
                      data_aceite: agora,
                      ip: null, // IP obtido via API externa é opcional aqui
                      hash_termo: hashTermo,
                      admin_id: user?.id ?? null,
                      admin_email: user?.email ?? null,
                    } as any);
                  if (consentError) throw consentError;

                  // 2. Registrar no audit_log para rastreabilidade completa
                  const { error: auditError } = await supabase
                    .from('audit_logs')
                    .insert({
                      organization_id: activeOrganizationId,
                      action: 'LGPD_CONSENT_FACIAL',
                      entity_type: 'employee',
                      entity_id: id,
                      user_id: user?.id ?? null,
                      details: {
                        funcionario_nome: formData.nome,
                        consentido_em: agora,
                        admin_email: user?.email ?? 'desconhecido',
                        base_legal: 'Art. 11 LGPD — Lei 13.709/2018',
                        finalidade: 'Controle de jornada via reconhecimento facial',
                        versao_termo: '1.0',
                        hash_termo: hashTermo,
                      },
                    } as any);
                  if (auditError) throw auditError;

                  setLgpdConsentRegistered(true);
                  setFormData(prev => ({ ...prev, facial_enabled: true }));
                  setLgpdConsentDialogOpen(false);
                  toast({
                    title: 'Consentimento LGPD registrado',
                    description: 'Termo gravado na tabela de consentimentos biométricos e no log de auditoria.',
                  });
                } catch (error: any) {
                  console.error('Erro ao registrar consentimento LGPD:', error);
                  toast({
                    title: 'Consentimento não registrado',
                    description: error?.message || 'Não foi possível gravar o termo.',
                    variant: 'destructive',
                  });
                }}}
              >
                Confirmar Consentimento
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </AppLayout>
  );
}
