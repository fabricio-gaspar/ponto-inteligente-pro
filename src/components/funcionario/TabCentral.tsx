import React, { useCallback, useEffect, useState } from 'react';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { supabase } from '@/integrations/supabase/client';
import { Building2, Clock, Briefcase, Shield } from 'lucide-react';
import { useOrganization } from '@/contexts/OrganizationContext';

interface TabCentralProps {
  employeeId?: string;
  formData: Record<string, any>;
  companies: { id: string; nome: string }[];
  schedules: { id: string; descricao: string }[];
}

export function TabCentral({ employeeId, formData, companies, schedules }: TabCentralProps) {
  const [periodoEncerrado, setPeriodoEncerrado] = useState<string>('');
  const { activeOrganizationId, activeRole } = useOrganization();

  const loadCentralData = useCallback(async () => {
    if (!employeeId || !activeOrganizationId) return;

    // Get last signed period
    const { data: assinaturas } = await supabase
      .from('assinaturas')
      .select('mes, ano')
      .eq('organization_id', activeOrganizationId)
      .eq('employee_id', employeeId)
      .order('ano', { ascending: false })
      .order('mes', { ascending: false })
      .limit(1);

    if (assinaturas && assinaturas.length > 0) {
      const meses = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
      setPeriodoEncerrado(`${meses[assinaturas[0].mes - 1]}/${assinaturas[0].ano}`);
    } else {
      setPeriodoEncerrado('Nenhum período encerrado');
    }

  }, [activeOrganizationId, employeeId]);

  useEffect(() => {
    void loadCentralData();
  }, [loadCentralData]);

  const empresa = companies.find(c => c.id === formData.empresa_id);
  const horario = schedules.find(s => s.id === formData.horario_id);

  const roleLabels: Record<string, string> = {
    admin: 'Administrador',
    gestor: 'Gestor',
    operador: 'Operador',
    owner: 'Proprietário',
    manager: 'Gestor',
    operator: 'Operador',
    auditor: 'Auditor',
    platform_admin: 'Administrador da plataforma',
  };

  const roleBadgeVariant = (role: string) => {
    if (role === 'admin') return 'default';
    if (role === 'gestor' || role === 'manager') return 'secondary';
    return 'outline';
  };

  if (!employeeId) {
    return (
      <div className="text-center py-12 text-muted-foreground">
        <p>Salve o funcionário primeiro para acessar a Central.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Período Encerrado */}
      <div>
        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-4 pb-2 border-b">
          Período Encerrado
        </h3>
        <div className="grid grid-cols-[160px_1fr] gap-y-3 gap-x-4 items-center max-w-2xl">
          <Label className="text-right text-sm">Último Período</Label>
          <Input value={periodoEncerrado} readOnly disabled className="h-9 max-w-[200px] bg-muted/50" />
        </div>
      </div>

      {/* Nível de Permissão */}
      <div>
        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-4 pb-2 border-b">
          Nível de Permissão
        </h3>
        <div className="grid grid-cols-[160px_1fr] gap-y-3 gap-x-4 items-center max-w-2xl">
          <Label className="text-right text-sm">Perfil do Usuário</Label>
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-muted-foreground" />
            {activeRole ? (
              <Badge variant={roleBadgeVariant(activeRole)}>
                {roleLabels[activeRole] || activeRole}
              </Badge>
            ) : (
              <span className="text-sm text-muted-foreground">Carregando...</span>
            )}
          </div>
        </div>
      </div>

      {/* Perfil */}
      <div>
        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-4 pb-2 border-b">
          Perfil do Funcionário
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="flex items-center gap-3 p-4 rounded-lg border bg-muted/20">
            <Building2 className="h-5 w-5 text-primary" />
            <div>
              <p className="text-xs text-muted-foreground">Empresa</p>
              <p className="text-sm font-medium">{empresa?.nome || '—'}</p>
            </div>
          </div>
          <div className="flex items-center gap-3 p-4 rounded-lg border bg-muted/20">
            <Briefcase className="h-5 w-5 text-primary" />
            <div>
              <p className="text-xs text-muted-foreground">Departamento</p>
              <p className="text-sm font-medium">{formData.departamento || '—'}</p>
            </div>
          </div>
          <div className="flex items-center gap-3 p-4 rounded-lg border bg-muted/20">
            <Clock className="h-5 w-5 text-primary" />
            <div>
              <p className="text-xs text-muted-foreground">Horário</p>
              <p className="text-sm font-medium">{horario?.descricao || '—'}</p>
            </div>
          </div>
          <div className="flex items-center gap-3 p-4 rounded-lg border bg-muted/20">
            <Shield className="h-5 w-5 text-primary" />
            <div>
              <p className="text-xs text-muted-foreground">Status</p>
              <Badge variant={formData.ativo ? 'default' : 'destructive'}>
                {formData.ativo ? 'Ativo' : 'Inativo'}
              </Badge>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
