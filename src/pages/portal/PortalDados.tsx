import React, { useEffect, useState } from 'react';
import { usePortal } from '@/contexts/PortalContext';
import { User, Building2, Phone, Loader2, LockKeyhole, AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type PortalData = Record<string, string | null | undefined>;

export default function PortalDados() {
  const { employee, portalFetch, markPasswordChanged } = usePortal();
  const [dados, setDados] = useState<PortalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordMessage, setPasswordMessage] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  useEffect(() => {
    if (!employee) return;
    portalFetch('dados', { employee_id: employee.id })
      .then((data) => setDados(data as PortalData))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [employee, portalFetch]);

  const handlePasswordChange = async () => {
    setPasswordMessage('');
    if (newPassword.length < 10 || newPassword !== confirmPassword) {
      setPasswordMessage('Use ao menos 10 caracteres e confirme a mesma senha.');
      return;
    }
    setChangingPassword(true);
    try {
      await portalFetch('alterar-senha', {
        senha: currentPassword,
        novaSenha: newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordMessage('Senha alterada com segurança.');
      markPasswordChanged();
    } catch (cause) {
      setPasswordMessage(cause instanceof Error ? cause.message : 'Falha ao alterar senha.');
    } finally {
      setChangingPassword(false);
    }
  };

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

      <div className="bg-[hsl(220,25%,15%)] border border-[hsl(215,20%,22%)] rounded-2xl overflow-hidden">
        <div className="flex items-center gap-2 px-5 py-3 border-b border-[hsl(215,20%,22%)] bg-[hsl(220,25%,13%)]">
          <LockKeyhole className="w-4 h-4 text-[hsl(200,98%,50%)]" />
          <h2 className="text-sm font-semibold uppercase tracking-wide text-[hsl(215,20%,60%)]">
            Segurança do acesso
          </h2>
        </div>
        <div className="space-y-3 p-5">
          {employee?.must_change_password && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              Troque a senha inicial antes de utilizar o portal regularmente.
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-3">
            <Input
              type="password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              placeholder="Senha atual"
            />
            <Input
              type="password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              placeholder="Nova senha"
            />
            <Input
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              placeholder="Confirmar nova senha"
            />
          </div>
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-[hsl(215,20%,55%)]">{passwordMessage}</p>
            <Button
              onClick={() => void handlePasswordChange()}
              disabled={changingPassword || !currentPassword || !newPassword}
            >
              {changingPassword && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Alterar senha
            </Button>
          </div>
        </div>
      </div>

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
