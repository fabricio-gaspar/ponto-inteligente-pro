import React, { useEffect, useRef, useState } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useOrganization } from '@/contexts/OrganizationContext';
import { useToast } from '@/hooks/use-toast';
import {
  getOvertimeReferenceDate, listOvertimeRuleVersions, scheduleOvertimeRule,
  type OvertimePercentages,
} from '@/services/overtimeRuleService';
import {
  DEFAULT_OVERTIME_PERCENTAGES, effectiveOvertimeRule, isCalendarDate,
  type OvertimePercent, type OvertimeRuleVersion,
} from '../../../supabase/functions/_shared/overtime-rules.ts';

const DAY_TYPES: { key: keyof OvertimePercentages; label: string }[] = [
  { key: 'weekday_percent', label: 'Dias úteis' },
  { key: 'saturday_percent', label: 'Sábados' },
  { key: 'sunday_percent', label: 'Domingos' },
  { key: 'holiday_percent', label: 'Feriados' },
  { key: 'day_off_percent', label: 'Folgas' },
];

function nextDay(date: string): string {
  const result = new Date(`${date}T00:00:00Z`);
  result.setUTCDate(result.getUTCDate() + 1);
  return result.toISOString().slice(0, 10);
}

function displayDate(date: string): string {
  const [year, month, day] = date.split('-');
  return `${day}/${month}/${year}`;
}

export default function ExtrasConfig() {
  const { activeOrganizationId } = useOrganization();
  const organizationRef = useRef(activeOrganizationId);
  organizationRef.current = activeOrganizationId;
  const { toast } = useToast();
  const [loadedOrganization, setLoadedOrganization] = useState<string | null>(null);
  const [reference, setReference] = useState<{ asOfDate: string; timezone: string } | null>(null);
  const [versions, setVersions] = useState<OvertimeRuleVersion[]>([]);
  const [percentages, setPercentages] = useState<OvertimePercentages>({ ...DEFAULT_OVERTIME_PERCENTAGES });
  const [effectiveFrom, setEffectiveFrom] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoadedOrganization(null);
    setLoading(true);
    setError('');
    if (!activeOrganizationId) {
      setLoading(false);
      setError('Selecione uma organização para configurar horas extras.');
      return () => { cancelled = true; };
    }
    const organizationId = activeOrganizationId;
    Promise.all([listOvertimeRuleVersions(organizationId), getOvertimeReferenceDate(organizationId)])
      .then(([rules, current]) => {
        if (!isCalendarDate(current.asOfDate)) throw new Error('A data da organização é inválida.');
        if (cancelled) return;
        const active = effectiveOvertimeRule(rules, current.asOfDate);
        setVersions(rules);
        setReference(current);
        setPercentages(active ? {
          weekday_percent: active.weekday_percent,
          saturday_percent: active.saturday_percent,
          sunday_percent: active.sunday_percent,
          holiday_percent: active.holiday_percent,
          day_off_percent: active.day_off_percent,
        } : { ...DEFAULT_OVERTIME_PERCENTAGES });
        setEffectiveFrom(nextDay(current.asOfDate));
        setLoadedOrganization(organizationId);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'Não foi possível carregar as regras.');
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [activeOrganizationId, reload]);

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!activeOrganizationId || loadedOrganization !== activeOrganizationId || !reference || saving) return;
    if (!isCalendarDate(effectiveFrom) || effectiveFrom <= reference.asOfDate) {
      setError('Escolha uma data posterior à data atual da organização.');
      return;
    }
    const organizationId = activeOrganizationId;
    setSaving(true);
    setError('');
    try {
      await scheduleOvertimeRule(organizationId, effectiveFrom, percentages, versions.reduce((latest, rule) => Math.max(latest, rule.revision), 0));
      if (organizationRef.current !== organizationId) return;
      toast({ title: 'Regra programada', description: `Os percentuais entram em vigor em ${displayDate(effectiveFrom)}.` });
      setReload((value) => value + 1);
    } catch (cause) {
      if (organizationRef.current === organizationId) {
        setError(cause instanceof Error ? cause.message : 'Não foi possível salvar a regra.');
      }
    } finally {
      setSaving(false);
    }
  };

  const active = reference ? effectiveOvertimeRule(versions, reference.asOfDate) : undefined;
  const ready = !!activeOrganizationId && loadedOrganization === activeOrganizationId && !!reference && !loading;

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Cálculo de Extras</h1>
          <p className="text-muted-foreground">Defina uma coluna de 50%, 70% ou 100% para cada tipo de dia da organização.</p>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {loading && <p className="text-muted-foreground" role="status">Carregando regras...</p>}
        {ready && reference && (
          <>
            <Card>
              <CardHeader>
                <CardTitle>Regra em vigor</CardTitle>
                <CardDescription>
                  {active ? `Válida desde ${displayDate(active.effective_from)}.` : 'Nenhuma regra nova foi salva para esta data. São usados os padrões atuais.'}
                  {' '}Data da organização: {displayDate(reference.asOfDate)} ({reference.timezone}).
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                {DAY_TYPES.map(({ key, label }) => (
                  <p key={key} className="text-sm"><span className="text-muted-foreground">{label}:</span> {(active || DEFAULT_OVERTIME_PERCENTAGES)[key]}%</p>
                ))}
              </CardContent>
            </Card>
            <form onSubmit={handleSave}>
              <Card>
                <CardHeader>
                  <CardTitle>Programar regra</CardTitle>
                  <CardDescription>Escolha uma data futura. Dias anteriores e fechamentos existentes mantêm a regra anterior.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  <div className="space-y-2 max-w-xs">
                    <Label htmlFor="overtime-effective-from">Início da vigência</Label>
                    <Input id="overtime-effective-from" type="date" min={nextDay(reference.asOfDate)} value={effectiveFrom} onChange={(event) => setEffectiveFrom(event.target.value)} required />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {DAY_TYPES.map(({ key, label }) => (
                      <div key={key} className="space-y-2">
                        <Label htmlFor={key}>{label}</Label>
                        <Select value={String(percentages[key])} onValueChange={(value) => setPercentages((current) => ({ ...current, [key]: Number(value) as OvertimePercent }))}>
                          <SelectTrigger id={key}><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {[50, 70, 100].map((percent) => <SelectItem key={percent} value={String(percent)}>{percent}%</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                    ))}
                  </div>
                  <p className="text-sm text-muted-foreground">
                    Todas as horas extras de cada tipo de dia vão para a coluna escolhida; esta tela não calcula valores monetários de folha. Na escala, a prioridade é feriado, domingo, sábado, folga e dia útil. Folga marcada manualmente usa a coluna de folga, exceto em feriados; folga planejada usa a coluna de folga, inclusive em fins de semana e feriados.
                    Faixas por horário ou acordo, regras noturnas, intervalos e banco de horas não são configurados aqui.
                    Configurações antigas permanecem guardadas e não são ativadas automaticamente.
                  </p>
                  <Button type="submit" disabled={saving}>{saving ? 'Salvando...' : 'Programar regra'}</Button>
                </CardContent>
              </Card>
            </form>
            {versions.length > 0 && (
              <Card>
                <CardHeader><CardTitle>Histórico e regras programadas</CardTitle></CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    {[...versions].sort((a, b) => b.effective_from.localeCompare(a.effective_from) || b.revision - a.revision).map((rule) => {
                      const superseded = effectiveOvertimeRule(versions, rule.effective_from)?.id !== rule.id;
                      const status = superseded ? 'Substituída' : rule.effective_from > reference.asOfDate ? 'Programada' : rule.id === active?.id ? 'Em vigor' : 'Histórica';
                      return (
                        <div key={rule.id} className="rounded-md border p-3 text-sm">
                          <p className="font-medium">{displayDate(rule.effective_from)} · {status}</p>
                          <p className="text-muted-foreground">{DAY_TYPES.map(({ key, label }) => `${label}: ${rule[key]}%`).join(' · ')}</p>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>
            )}
          </>
        )}
      </div>
    </AppLayout>
  );
}
