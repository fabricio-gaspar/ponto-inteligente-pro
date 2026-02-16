import React from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const formatCEP = (value: string) => {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  return digits.replace(/(\d{5})(\d)/, '$1-$2');
};

const formatPhone = (value: string) => {
  const digits = value.replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 10) {
    return digits.replace(/(\d{2})(\d)/, '($1) $2').replace(/(\d{4})(\d)/, '$1-$2');
  }
  return digits.replace(/(\d{2})(\d)/, '($1) $2').replace(/(\d{5})(\d)/, '$1-$2');
};

interface TabDadosAdicionaisProps {
  formData: Record<string, any>;
  setFormData: (data: Record<string, any>) => void;
}

export function TabDadosAdicionais({ formData, setFormData }: TabDadosAdicionaisProps) {
  const update = (field: string, value: string) => {
    setFormData({ ...formData, [field]: value });
  };

  return (
    <div className="space-y-6">
      {/* Matrícula existente */}
      <div>
        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-4 pb-2 border-b">
          Identificação
        </h3>
        <div className="grid grid-cols-[160px_1fr] gap-y-3 gap-x-4 items-center max-w-2xl">
          <Label className="text-right text-sm">Matrícula</Label>
          <Input
            value={formData.matricula || ''}
            onChange={(e) => update('matricula', e.target.value)}
            className="h-9 max-w-[180px]"
            placeholder="Número da matrícula"
          />
        </div>
      </div>

      {/* Dados Pessoais */}
      <div>
        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-4 pb-2 border-b">
          Dados Pessoais
        </h3>
        <div className="grid grid-cols-[160px_1fr] gap-y-3 gap-x-4 items-center max-w-2xl">
          <Label className="text-right text-sm">Data Nascimento</Label>
          <Input
            type="date"
            value={formData.data_nascimento || ''}
            onChange={(e) => update('data_nascimento', e.target.value)}
            className="h-9 max-w-[180px]"
          />

          <Label className="text-right text-sm">Sexo</Label>
          <Select value={formData.sexo || ''} onValueChange={(v) => update('sexo', v)}>
            <SelectTrigger className="h-9 max-w-[180px]">
              <SelectValue placeholder="Selecione..." />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="M">Masculino</SelectItem>
              <SelectItem value="F">Feminino</SelectItem>
            </SelectContent>
          </Select>

          <Label className="text-right text-sm">Estado Civil</Label>
          <Select value={formData.estado_civil || ''} onValueChange={(v) => update('estado_civil', v)}>
            <SelectTrigger className="h-9 max-w-[200px]">
              <SelectValue placeholder="Selecione..." />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Solteiro(a)">Solteiro(a)</SelectItem>
              <SelectItem value="Casado(a)">Casado(a)</SelectItem>
              <SelectItem value="Divorciado(a)">Divorciado(a)</SelectItem>
              <SelectItem value="Viúvo(a)">Viúvo(a)</SelectItem>
              <SelectItem value="União Estável">União Estável</SelectItem>
            </SelectContent>
          </Select>

          <Label className="text-right text-sm">Escolaridade</Label>
          <Select value={formData.escolaridade || ''} onValueChange={(v) => update('escolaridade', v)}>
            <SelectTrigger className="h-9 max-w-[250px]">
              <SelectValue placeholder="Selecione..." />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Fundamental Incompleto">Fundamental Incompleto</SelectItem>
              <SelectItem value="Fundamental Completo">Fundamental Completo</SelectItem>
              <SelectItem value="Médio Incompleto">Médio Incompleto</SelectItem>
              <SelectItem value="Médio Completo">Médio Completo</SelectItem>
              <SelectItem value="Superior Incompleto">Superior Incompleto</SelectItem>
              <SelectItem value="Superior Completo">Superior Completo</SelectItem>
              <SelectItem value="Pós-Graduação">Pós-Graduação</SelectItem>
              <SelectItem value="Mestrado">Mestrado</SelectItem>
              <SelectItem value="Doutorado">Doutorado</SelectItem>
            </SelectContent>
          </Select>

          <Label className="text-right text-sm">Nacionalidade</Label>
          <Input
            value={formData.nacionalidade || ''}
            onChange={(e) => update('nacionalidade', e.target.value)}
            className="h-9 max-w-[250px]"
            placeholder="Brasileiro(a)"
          />

          <Label className="text-right text-sm">Naturalidade</Label>
          <Input
            value={formData.naturalidade || ''}
            onChange={(e) => update('naturalidade', e.target.value)}
            className="h-9 max-w-[250px]"
            placeholder="Cidade/Estado"
          />

          <Label className="text-right text-sm">Nome da Mãe</Label>
          <Input
            value={formData.nome_mae || ''}
            onChange={(e) => update('nome_mae', e.target.value)}
            className="h-9"
          />

          <Label className="text-right text-sm">Nome do Pai</Label>
          <Input
            value={formData.nome_pai || ''}
            onChange={(e) => update('nome_pai', e.target.value)}
            className="h-9"
          />
        </div>
      </div>

      {/* Documentos */}
      <div>
        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-4 pb-2 border-b">
          Documentos
        </h3>
        <div className="grid grid-cols-[160px_1fr] gap-y-3 gap-x-4 items-center max-w-2xl">
          <Label className="text-right text-sm">RG</Label>
          <Input
            value={formData.rg || ''}
            onChange={(e) => update('rg', e.target.value)}
            className="h-9 max-w-[180px]"
          />

          <Label className="text-right text-sm">Órgão Emissor</Label>
          <Input
            value={formData.rg_orgao || ''}
            onChange={(e) => update('rg_orgao', e.target.value)}
            className="h-9 max-w-[120px]"
            placeholder="SSP/UF"
          />

          <Label className="text-right text-sm">Título de Eleitor</Label>
          <Input
            value={formData.titulo_eleitor || ''}
            onChange={(e) => update('titulo_eleitor', e.target.value)}
            className="h-9 max-w-[180px]"
          />

          <Label className="text-right text-sm">Reservista</Label>
          <Input
            value={formData.reservista || ''}
            onChange={(e) => update('reservista', e.target.value)}
            className="h-9 max-w-[180px]"
          />
        </div>
      </div>

      {/* Endereço */}
      <div>
        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-4 pb-2 border-b">
          Endereço
        </h3>
        <div className="grid grid-cols-[160px_1fr] gap-y-3 gap-x-4 items-center max-w-2xl">
          <Label className="text-right text-sm">CEP</Label>
          <Input
            value={formData.cep || ''}
            onChange={(e) => update('cep', formatCEP(e.target.value))}
            className="h-9 max-w-[140px]"
            placeholder="00000-000"
          />

          <Label className="text-right text-sm">Endereço</Label>
          <Input
            value={formData.endereco || ''}
            onChange={(e) => update('endereco', e.target.value)}
            className="h-9"
            placeholder="Rua, número, complemento"
          />

          <Label className="text-right text-sm">Bairro</Label>
          <Input
            value={formData.bairro || ''}
            onChange={(e) => update('bairro', e.target.value)}
            className="h-9 max-w-[250px]"
          />

          <Label className="text-right text-sm">Cidade</Label>
          <Input
            value={formData.cidade || ''}
            onChange={(e) => update('cidade', e.target.value)}
            className="h-9 max-w-[250px]"
          />

          <Label className="text-right text-sm">Estado (UF)</Label>
          <Input
            value={formData.estado_uf || ''}
            onChange={(e) => update('estado_uf', e.target.value.toUpperCase().slice(0, 2))}
            className="h-9 max-w-[80px]"
            placeholder="UF"
          />

          <Label className="text-right text-sm">Telefone</Label>
          <Input
            value={formData.telefone || ''}
            onChange={(e) => update('telefone', formatPhone(e.target.value))}
            className="h-9 max-w-[180px]"
            placeholder="(00) 0000-0000"
          />

          <Label className="text-right text-sm">Celular</Label>
          <Input
            value={formData.celular || ''}
            onChange={(e) => update('celular', formatPhone(e.target.value))}
            className="h-9 max-w-[180px]"
            placeholder="(00) 00000-0000"
          />

          <Label className="text-right text-sm">Email</Label>
          <Input
            type="email"
            value={formData.email_pessoal || ''}
            onChange={(e) => update('email_pessoal', e.target.value)}
            className="h-9"
            placeholder="email@exemplo.com"
          />
        </div>
      </div>

      {/* Dados Bancários */}
      <div>
        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-4 pb-2 border-b">
          Dados Bancários
        </h3>
        <div className="grid grid-cols-[160px_1fr] gap-y-3 gap-x-4 items-center max-w-2xl">
          <Label className="text-right text-sm">Banco</Label>
          <Input
            value={formData.banco || ''}
            onChange={(e) => update('banco', e.target.value)}
            className="h-9 max-w-[250px]"
            placeholder="Nome do banco"
          />

          <Label className="text-right text-sm">Agência</Label>
          <Input
            value={formData.agencia || ''}
            onChange={(e) => update('agencia', e.target.value)}
            className="h-9 max-w-[140px]"
          />

          <Label className="text-right text-sm">Conta</Label>
          <Input
            value={formData.conta || ''}
            onChange={(e) => update('conta', e.target.value)}
            className="h-9 max-w-[180px]"
          />

          <Label className="text-right text-sm">Chave PIX</Label>
          <Input
            value={formData.pix || ''}
            onChange={(e) => update('pix', e.target.value)}
            className="h-9"
            placeholder="CPF, email, telefone ou chave aleatória"
          />
        </div>
      </div>
    </div>
  );
}
