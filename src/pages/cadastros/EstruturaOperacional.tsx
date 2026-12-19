import { useCallback, useEffect, useMemo, useState } from 'react';
import { BriefcaseBusiness, MapPin, Plus, Power, UsersRound, WalletCards } from 'lucide-react';
import { AppLayout } from '@/components/layout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useOrganization } from '@/contexts/OrganizationContext';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { useOrganizationCompanies } from '@/hooks/useOrganizationCompanies';
import { getEmployeesLight } from '@/services/databaseService';
import type { Employee } from '@/types';
import { validateWorkSiteLocation } from '@/lib/workSiteValidation';

type ResourceType = 'customers' | 'cost_centers' | 'projects' | 'work_sites';

interface OperationalResource {
  id: string;
  code?: string;
  name: string;
  active: boolean;
  company_id?: string | null;
  customer_id?: string | null;
  document?: string | null;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  radius_meters?: number;
}

interface EmployeeAssignment {
  id: string;
  employee_id: string;
  cost_center_id: string | null;
  project_id: string | null;
  work_site_id: string | null;
  valid_from: string;
  valid_to: string | null;
}

const RESOURCE_CONFIG: Record<ResourceType, {
  label: string;
  singular: string;
  icon: typeof UsersRound;
}> = {
  customers: { label: 'Clientes', singular: 'cliente', icon: UsersRound },
  cost_centers: { label: 'Centros de custo', singular: 'centro de custo', icon: WalletCards },
  projects: { label: 'Projetos', singular: 'projeto', icon: BriefcaseBusiness },
  work_sites: { label: 'Postos de trabalho', singular: 'posto', icon: MapPin },
};

const emptyForm = {
  code: '',
  name: '',
  companyId: '',
  customerId: '',
  document: '',
  address: '',
  latitude: '',
  longitude: '',
  radiusMeters: '100',
};

export default function EstruturaOperacional() {
  const [activeType, setActiveType] = useState<ResourceType>('cost_centers');
  const [resources, setResources] = useState<Record<ResourceType, OperationalResource[]>>({
    customers: [],
    cost_centers: [],
    projects: [],
    work_sites: [],
  });
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [employees, setEmployees] = useState<Array<Omit<Employee, 'foto_base64'>>>([]);
  const [assignments, setAssignments] = useState<EmployeeAssignment[]>([]);
  const [assignmentForm, setAssignmentForm] = useState({
    employeeId: '',
    costCenterId: '',
    projectId: '',
    workSiteId: '',
    validFrom: new Date().toISOString().slice(0, 10),
    validTo: '',
  });
  const { activeOrganizationId } = useOrganization();
  const { companies } = useOrganizationCompanies();
  const { toast } = useToast();
  const db = supabase as any;

  const load = useCallback(async () => {
    if (!activeOrganizationId) return;
    const types = Object.keys(RESOURCE_CONFIG) as ResourceType[];
    const results = await Promise.all(types.map((type) =>
      db.from(type).select('*')
        .eq('organization_id', activeOrganizationId)
        .order('name')));
    const next: Record<ResourceType, OperationalResource[]> = {
      customers: [],
      cost_centers: [],
      projects: [],
      work_sites: [],
    };
    results.forEach((result, index) => {
      if (result.error) throw result.error;
      next[types[index]] = result.data || [];
    });
    const [employeeRows, assignmentResult] = await Promise.all([
      getEmployeesLight(),
      db.from('employee_assignments').select('*')
        .eq('organization_id', activeOrganizationId)
        .order('valid_from', { ascending: false }),
    ]);
    if (assignmentResult.error) throw assignmentResult.error;
    setResources(next);
    setEmployees(employeeRows);
    setAssignments(assignmentResult.data || []);
  }, [activeOrganizationId, db]);

  useEffect(() => {
    void load().catch((cause) => toast({
      title: 'Falha ao carregar estrutura',
      description: cause instanceof Error ? cause.message : undefined,
      variant: 'destructive',
    }));
  }, [load, toast]);

  const activeItems = useMemo(
    () => resources[activeType],
    [activeType, resources],
  );

  const save = async () => {
    if (!activeOrganizationId || !form.name.trim()) return;
    if (activeType !== 'work_sites' && !form.code.trim()) {
      toast({ title: 'Informe o código', variant: 'destructive' });
      return;
    }
    let location;
    try {
      location = activeType === 'work_sites'
        ? validateWorkSiteLocation(form.latitude, form.longitude, form.radiusMeters)
        : null;
    } catch (cause) {
      toast({ title: 'Localização inválida', description: cause instanceof Error ? cause.message : 'Confira os dados informados.', variant: 'destructive' });
      return;
    }
    setSaving(true);
    const base = {
      organization_id: activeOrganizationId,
      name: form.name.trim(),
      ...(activeType !== 'work_sites' ? { code: form.code.trim() } : {}),
    };
    const payload = activeType === 'customers'
      ? { ...base, document: form.document.trim() || null }
      : activeType === 'projects'
        ? {
            ...base,
            company_id: form.companyId || null,
            customer_id: form.customerId || null,
          }
        : activeType === 'cost_centers'
          ? { ...base, company_id: form.companyId || null }
          : {
              ...base,
              company_id: form.companyId || null,
              address: form.address.trim() || null,
              latitude: location?.latitude ?? null,
              longitude: location?.longitude ?? null,
              radius_meters: location?.radiusMeters,
            };
    try {
      const { error } = await db.from(activeType).insert(payload);
      if (error) throw error;
      setForm(emptyForm);
      toast({ title: `${RESOURCE_CONFIG[activeType].singular} cadastrado` });
      try {
        await load();
      } catch {
        toast({ title: 'Cadastro salvo, mas a lista não foi atualizada', description: 'Recarregue a página para consultar.', variant: 'destructive' });
      }
    } catch (error) {
      toast({ title: 'Cadastro não concluído', description: error instanceof Error ? error.message : 'Confira os dados e tente novamente.', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (item: OperationalResource) => {
    const { error } = await db.from(activeType)
      .update({ active: !item.active, updated_at: new Date().toISOString() })
      .eq('organization_id', activeOrganizationId)
      .eq('id', item.id);
    if (error) {
      toast({ title: 'Alteração não concluída', description: error.message, variant: 'destructive' });
      return;
    }
    await load();
  };

  const saveAssignment = async () => {
    if (
      !activeOrganizationId || !assignmentForm.employeeId
      || (!assignmentForm.costCenterId
        && !assignmentForm.projectId
        && !assignmentForm.workSiteId)
    ) {
      toast({
        title: 'Informe o funcionário e ao menos uma dimensão',
        variant: 'destructive',
      });
      return;
    }
    const { error } = await db.from('employee_assignments').insert({
      organization_id: activeOrganizationId,
      employee_id: assignmentForm.employeeId,
      cost_center_id: assignmentForm.costCenterId || null,
      project_id: assignmentForm.projectId || null,
      work_site_id: assignmentForm.workSiteId || null,
      valid_from: assignmentForm.validFrom,
      valid_to: assignmentForm.validTo || null,
    });
    if (error) {
      toast({
        title: 'Alocação não concluída',
        description: error.message,
        variant: 'destructive',
      });
      return;
    }
    await load();
    toast({ title: 'Alocação registrada com vigência' });
  };

  const endAssignment = async (assignment: EmployeeAssignment) => {
    const today = new Date().toISOString().slice(0, 10);
    const { error } = await db.from('employee_assignments')
      .update({ valid_to: today })
      .eq('organization_id', activeOrganizationId)
      .eq('id', assignment.id);
    if (error) {
      toast({ title: 'Encerramento não concluído', description: error.message, variant: 'destructive' });
      return;
    }
    await load();
  };

  const resourceName = (type: ResourceType, id: string | null) =>
    id ? resources[type].find((item) => item.id === id)?.name || '—' : '—';

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold">Estrutura operacional</h1>
          <p className="text-muted-foreground">
            Dimensões para alocação, custos, projetos e locais autorizados
          </p>
        </div>

        <Tabs
          value={activeType}
          onValueChange={(value) => {
            setActiveType(value as ResourceType);
            setForm(emptyForm);
          }}
        >
          <TabsList className="flex h-auto flex-wrap justify-start">
            {(Object.entries(RESOURCE_CONFIG) as Array<
              [ResourceType, (typeof RESOURCE_CONFIG)[ResourceType]]
            >).map(([type, config]) => (
              <TabsTrigger key={type} value={type}>{config.label}</TabsTrigger>
            ))}
          </TabsList>

          {(Object.keys(RESOURCE_CONFIG) as ResourceType[]).map((type) => (
            <TabsContent key={type} value={type} className="space-y-5">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <Plus className="h-5 w-5" />
                    Novo {RESOURCE_CONFIG[type].singular}
                  </CardTitle>
                </CardHeader>
                <CardContent className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                  {type !== 'work_sites' && (
                    <Field label="Código">
                      <Input value={form.code} onChange={(event) =>
                        setForm((current) => ({ ...current, code: event.target.value }))} />
                    </Field>
                  )}
                  <Field label="Nome">
                    <Input value={form.name} onChange={(event) =>
                      setForm((current) => ({ ...current, name: event.target.value }))} />
                  </Field>
                  {type === 'customers' && (
                    <Field label="CPF/CNPJ">
                      <Input value={form.document} onChange={(event) =>
                        setForm((current) => ({ ...current, document: event.target.value }))} />
                    </Field>
                  )}
                  {type !== 'customers' && (
                    <Field label="Estabelecimento">
                      <Select value={form.companyId} onValueChange={(companyId) =>
                        setForm((current) => ({ ...current, companyId }))}>
                        <SelectTrigger><SelectValue placeholder="Todos" /></SelectTrigger>
                        <SelectContent>
                          {companies.map((company) => (
                            <SelectItem key={company.id} value={company.id}>
                              {company.nome}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                  )}
                  {type === 'projects' && (
                    <Field label="Cliente">
                      <Select value={form.customerId} onValueChange={(customerId) =>
                        setForm((current) => ({ ...current, customerId }))}>
                        <SelectTrigger><SelectValue placeholder="Sem cliente" /></SelectTrigger>
                        <SelectContent>
                          {resources.customers.filter((item) => item.active).map((item) => (
                            <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                  )}
                  {type === 'work_sites' && (
                    <>
                      <Field label="Endereço">
                        <Input value={form.address} onChange={(event) =>
                          setForm((current) => ({ ...current, address: event.target.value }))} />
                      </Field>
                      <Field label="Latitude">
                        <Input type="number" step="0.000001" value={form.latitude} onChange={(event) =>
                          setForm((current) => ({ ...current, latitude: event.target.value }))} />
                      </Field>
                      <Field label="Longitude">
                        <Input type="number" step="0.000001" value={form.longitude} onChange={(event) =>
                          setForm((current) => ({ ...current, longitude: event.target.value }))} />
                      </Field>
                      <Field label="Raio (m)">
                        <Input type="number" min={10} value={form.radiusMeters} onChange={(event) =>
                          setForm((current) => ({ ...current, radiusMeters: event.target.value }))} />
                      </Field>
                    </>
                  )}
                  <div className="flex items-end">
                    <Button disabled={saving || !form.name.trim()} onClick={save}>
                      <Plus className="mr-2 h-4 w-4" />
                      {saving ? 'Salvando…' : 'Cadastrar'}
                    </Button>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="space-y-2 pt-6">
                  {activeItems.length === 0 ? (
                    <p className="py-8 text-center text-sm text-muted-foreground">
                      Nenhum cadastro nesta categoria.
                    </p>
                  ) : activeItems.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-4 rounded-lg border p-3"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-medium">{item.name}</span>
                          <Badge variant={item.active ? 'secondary' : 'outline'}>
                            {item.active ? 'Ativo' : 'Inativo'}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {item.code ? `Código ${item.code}` : item.address || 'Sem endereço'}
                        </p>
                      </div>
                      <Button size="sm" variant="outline" onClick={() => void toggleActive(item)}>
                        <Power className="mr-2 h-4 w-4" />
                        {item.active ? 'Desativar' : 'Reativar'}
                      </Button>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </TabsContent>
          ))}
        </Tabs>

        <Card>
          <CardHeader>
            <CardTitle>Alocações por vigência</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              <Field label="Funcionário">
                <Select
                  value={assignmentForm.employeeId}
                  onValueChange={(employeeId) =>
                    setAssignmentForm((current) => ({ ...current, employeeId }))}
                >
                  <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                  <SelectContent>
                    {employees.filter((employee) => employee.ativo).map((employee) => (
                      <SelectItem key={employee.id} value={employee.id}>
                        {employee.matricula} — {employee.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <ResourceSelect
                label="Centro de custo"
                value={assignmentForm.costCenterId}
                items={resources.cost_centers}
                onChange={(costCenterId) =>
                  setAssignmentForm((current) => ({ ...current, costCenterId }))}
              />
              <ResourceSelect
                label="Projeto"
                value={assignmentForm.projectId}
                items={resources.projects}
                onChange={(projectId) =>
                  setAssignmentForm((current) => ({ ...current, projectId }))}
              />
              <ResourceSelect
                label="Posto de trabalho"
                value={assignmentForm.workSiteId}
                items={resources.work_sites}
                onChange={(workSiteId) =>
                  setAssignmentForm((current) => ({ ...current, workSiteId }))}
              />
              <Field label="Início da vigência">
                <Input
                  type="date"
                  value={assignmentForm.validFrom}
                  onChange={(event) => setAssignmentForm((current) => ({
                    ...current,
                    validFrom: event.target.value,
                  }))}
                />
              </Field>
              <Field label="Fim da vigência (opcional)">
                <Input
                  type="date"
                  value={assignmentForm.validTo}
                  onChange={(event) => setAssignmentForm((current) => ({
                    ...current,
                    validTo: event.target.value,
                  }))}
                />
              </Field>
            </div>
            <Button onClick={saveAssignment}>
              <Plus className="mr-2 h-4 w-4" />Registrar alocação
            </Button>

            <div className="space-y-2">
              {assignments.map((assignment) => (
                <div
                  key={assignment.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
                >
                  <div>
                    <p className="font-medium">
                      {employees.find((employee) => employee.id === assignment.employee_id)?.nome
                        || 'Funcionário'}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {resourceName('cost_centers', assignment.cost_center_id)} •{' '}
                      {resourceName('projects', assignment.project_id)} •{' '}
                      {resourceName('work_sites', assignment.work_site_id)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {assignment.valid_from} até {assignment.valid_to || 'vigente'}
                    </p>
                  </div>
                  {!assignment.valid_to && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void endAssignment(assignment)}
                    >
                      Encerrar hoje
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}

function ResourceSelect({
  label,
  value,
  items,
  onChange,
}: {
  label: string;
  value: string;
  items: OperationalResource[];
  onChange: (value: string) => void;
}) {
  return (
    <Field label={label}>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger><SelectValue placeholder="Não atribuído" /></SelectTrigger>
        <SelectContent>
          {items.filter((item) => item.active).map((item) => (
            <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      {children}
    </div>
  );
}
