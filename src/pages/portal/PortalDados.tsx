import React, { useEffect, useState } from 'react';
import { usePortal } from '@/contexts/PortalContext';
import { User, Building2, Clock, Briefcase, MapPin, Phone, Mail } from 'lucide-react';
import { Loader2 } from 'lucide-react';

export default function PortalDados() {
  const { employee, portalFetch } = usePortal();
  const [dados, setDados] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!employee) return;
    portalFetch('dados', { employee_id: employee.id })
      .then(setDados)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [employee]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-8 h-8 animate-spin text-[hsl(200,98%,39%)]" />
      </div>
    );
  }

  if (!dados) {
    return <p className="text-center text-[hsl(215,20%,50%)] py-20">Não foi possível carregar seus dados.</p>;
  }

  const sections = [
    {
      title: 'Identificação',
      icon: User,
      fields: [
        { label: 'Nome', value: dados.nome },
        { label: 'CPF', value: dados.cpf },
        { label: 'Matrícula', value: dados.matricula },
        { label: 'Nº Identificador', value: dados.numero_identificador },
        { label: 'PIS/PASEP', value: dados.pis_pasep },
        { label: 'CTPS', value: dados.ctps },
      ],
    },
    {
      title: 'Vínculo',
      icon: Building2,
      fields: [
        { label: 'Empresa', value: dados.empresa_nome },
        { label: 'Departamento', value: dados.departamento },
        { label: 'Função', value: dados.funcao },
        { label: 'Horário', value: dados.horario_descricao },
        { label: 'Data Admissão', value: dados.data_admissao ? new Date(dados.data_admissao + 'T00:00:00').toLocaleDateString('pt-BR') : '' },
        { label: 'Estrutura', value: dados.estrutura },
      ],
    },
    {
      title: 'Contato',
      icon: Phone,
      fields: [
        { label: 'Telefone', value: dados.telefone },
        { label: 'Celular', value: dados.celular },
        { label: 'E-mail', value: dados.email },
        { label: 'Endereço', value: dados.endereco },
        { label: 'Bairro', value: dados.bairro },
        { label: 'Cidade/UF', value: [dados.cidade, dados.estado].filter(Boolean).join(' / ') },
        { label: 'CEP', value: dados.cep },
      ],
    },
  ];

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <h1 className="text-xl font-bold">Meus Dados</h1>

      {sections.map((section) => (
        <div
          key={section.title}
          className="bg-[hsl(220,25%,15%)] border border-[hsl(215,20%,22%)] rounded-2xl overflow-hidden"
        >
          <div className="flex items-center gap-2 px-5 py-3 border-b border-[hsl(215,20%,22%)] bg-[hsl(220,25%,13%)]">
            <section.icon className="w-4 h-4 text-[hsl(200,98%,50%)]" />
            <h2 className="text-sm font-semibold uppercase tracking-wide text-[hsl(215,20%,60%)]">
              {section.title}
            </h2>
          </div>
          <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3">
            {section.fields.map((f) =>
              f.value ? (
                <div key={f.label}>
                  <p className="text-[10px] uppercase tracking-wider text-[hsl(215,20%,45%)] font-medium">
                    {f.label}
                  </p>
                  <p className="text-sm mt-0.5">{f.value}</p>
                </div>
              ) : null
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
