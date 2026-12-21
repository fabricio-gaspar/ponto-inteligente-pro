import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { webcrypto } from 'node:crypto';
import { calculateTimecard } from '../../supabase/functions/_shared/timecard-calculation.ts';
import { zonedCalendarDate } from '../../supabase/functions/_shared/workday.ts';
import { HttpError } from '../../supabase/functions/_shared/http.ts';
import { aej } from '../../supabase/functions/_shared/fiscal-preview/formats.ts';

const mocks = vi.hoisted(() => ({ authorize: vi.fn(), client: vi.fn(), rpc: vi.fn(), selections: [], tables: {} }));
vi.mock('../../supabase/functions/_shared/access.ts', () => ({ authorizeUser: mocks.authorize, serviceClient: mocks.client }));
let handler;
const org = '20000000-0000-4000-8000-000000000001';
const company = '30000000-0000-4000-8000-000000000001';
const employee = '40000000-0000-4000-8000-000000000001';
function query(table) {
  let one = false;
  const chain = {};
  for (const method of ['eq', 'in', 'or', 'gte', 'lte', 'lt', 'order', 'range']) chain[method] = () => chain;
  chain.select = (fields) => { mocks.selections.push({ table, fields }); return chain; };
  chain.single = () => { one = true; return chain; };
  chain.then = (resolve) => Promise.resolve({ data: one ? mocks.tables[table]?.[0] : mocks.tables[table] || [], error: null }).then(resolve);
  return chain;
}
beforeAll(async () => {
  vi.stubGlobal('crypto', webcrypto);
  vi.stubGlobal('Deno', { env: { get: () => undefined }, serve: (callback) => { handler = callback; } });
  await import('../../supabase/functions/close-period/index.ts');
});
beforeEach(() => {
  vi.clearAllMocks();
  mocks.selections = [];
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-01T12:00:00Z'));
  mocks.authorize.mockResolvedValue({ userId: 'manager' });
  mocks.rpc.mockImplementation(async (name) => ({ data: name === 'closure_evidence_revision' ? '1' : name === 'journey_days' || name === 'closure_punch_evidence' ? [] : { id: 'closure' }, error: null }));
  mocks.client.mockReturnValue({ from: query, rpc: mocks.rpc });
  mocks.tables = {
    employees: [{ id: employee, nome: 'Synthetic', cpf: '12345678901', data_admissao: '2026-11-01', data_demissao: null, empresa_id: company, horario_id: 'schedule', ativo: true }],
    companies: [{ id: company, nome: 'Synthetic', cnpj: '00000000000000', rep_config: {} }],
    organizations: [{ id: org, nome: 'Synthetic', timezone: 'America/Sao_Paulo' }],
    schedules: [{ id: 'schedule', tipo: 'SEMANAL', config: { dias: [{ dia: 1, carga: '08:00', is_extra: false }] } }],
    punches: [{ id: 'in', employee_id: employee, timestamp: '2026-11-30T11:00:00Z' }, { id: 'out', employee_id: employee, timestamp: '2026-11-30T19:00:00Z' }],
  };
});
afterEach(() => vi.useRealTimers());
function request(extra = {}) {
  return new Request('http://localhost/close-period', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'close', organizationId: org, companyId: company, startsOn: '2026-11-01', endsOn: '2026-11-30', ...extra }) });
}
describe('fechamento calculado no servidor', () => {
  it('aplica a versão vigente da organização e congela as regras usadas', async () => {
    const rule = { id: 'rule', organization_id: org, revision: 1, effective_from: '2026-11-15', weekday_percent: 100, saturday_percent: 70, sunday_percent: 100, holiday_percent: 100, day_off_percent: 100 };
    mocks.tables.overtime_rule_versions = [rule];
    mocks.tables.punches[1].timestamp = '2026-11-30T22:00:00Z';
    expect((await handler(request())).status).toBe(201);
    const call = mocks.rpc.mock.calls.find(([name]) => name === 'close_period_secure')[1];
    const row = call.p_snapshot.employees[0].rows.find((item) => item.dateObj === '2026-11-30');
    expect([row.ex50, row.ex70, row.ex100]).toEqual(['', '', '03:00']);
    expect(call.p_rules_snapshot.overtimeRuleVersions).toEqual([rule]);
    expect(mocks.selections.some(({ table }) => table === 'overtime_rule_versions')).toBe(true);
  });
  it('não fecha com uma regra proveniente de outra organização', async () => {
    mocks.tables.overtime_rule_versions = [{ id: 'other', organization_id: 'another-org', revision: 1, effective_from: '2026-11-15', weekday_percent: 100, saturday_percent: 70, sunday_percent: 100, holiday_percent: 100, day_off_percent: 100 }];
    expect((await handler(request())).status).toBe(500);
    expect(mocks.rpc.mock.calls.some(([name]) => name === 'close_period_secure')).toBe(false);
  });
  it('ignora totais fabricados pelo cliente e calcula a partir das marcações autorizadas', async () => {
    const response = await handler(request({ timecards: [{ employeeId: employee, rows: [], summary: { normais: '999:00' } }] }));
    expect(response.status).toBe(201);
    const snapshot = mocks.rpc.mock.calls.find(([name]) => name === 'close_period_secure')[1].p_snapshot;
    expect(snapshot.version).toBe(3);
    expect(snapshot.journeyDays).toEqual([]);
    expect(snapshot.calculationSource).toBe('server-shared-engine-v1');
    expect(snapshot.employees[0].rows.find((row) => row.dateObj === '2026-11-30').normais).toBe('08:00');
    expect(snapshot.employees[0].summary.normais).toBe('08:00');
  });
  it('fornece data de referência autenticada com o fuso da organização', async () => {
    vi.setSystemTime(new Date('2026-12-01T02:59:00Z'));
    const response = await handler(request({ action: 'reference-date' }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ asOfDate: '2026-11-30', timezone: 'America/Sao_Paulo' });
    expect(mocks.authorize.mock.calls[0][2]).toEqual(['owner', 'admin', 'manager', 'operator', 'auditor']);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('não fornece referência a usuário não autorizado', async () => {
    mocks.authorize.mockRejectedValue(new HttpError(403, 'Sem permissão.'));
    expect((await handler(request({ action: 'reference-date' }))).status).toBe(403);
    expect(mocks.client).not.toHaveBeenCalled();
  });
  it('rejeita mês corrente sem aceitar data de referência forjada pelo cliente', async () => {
    vi.setSystemTime(new Date('2026-11-15T12:00:00Z'));
    const response = await handler(request({ asOfDate: '2030-01-01' }));
    expect(response.status).toBe(409);
    expect(mocks.rpc.mock.calls.some(([name]) => name === 'close_period_secure')).toBe(false);
  });
  it('considera a virada do dia no fuso da organização', async () => {
    vi.setSystemTime(new Date('2026-12-01T02:59:00Z'));
    expect((await handler(request())).status).toBe(409);
    vi.setSystemTime(new Date('2026-12-01T03:00:00Z'));
    expect((await handler(request())).status).toBe(201);
    const snapshot = mocks.rpc.mock.calls.find(([name]) => name === 'close_period_secure')[1].p_snapshot;
    expect(snapshot.asOfDate).toBe('2026-12-01');
    expect(snapshot.generatedAt).toBe('2026-12-01T03:00:00.000Z');
  });
  it('coincide com a prévia para a mesma data e as mesmas evidências', async () => {
    expect((await handler(request())).status).toBe(201);
    const snapshot = mocks.rpc.mock.calls.find(([name]) => name === 'close_period_secure')[1].p_snapshot;
    const asOfDate = zonedCalendarDate(snapshot.generatedAt, 'America/Sao_Paulo');
    const preview = await calculateTimecard({
      employee: mocks.tables.employees[0], schedule: mocks.tables.schedules[0], year: 2026, month: 11,
      timezone: 'America/Sao_Paulo', asOfDate, punches: mocks.tables.punches,
      holidays: [], occurrences: [], assignments: [], dayOverrides: [], schedules: mocks.tables.schedules,
      timecardEdits: null, escalaMensal: null, allMonthlySchedules: [],
    });
    expect(snapshot.employees[0].rows).toEqual(preview.rows);
    expect(snapshot.employees[0].summary).toEqual(preview.summary);
  });
  it('mantém a falta injustificada no cálculo congelado', async () => {
    mocks.tables.punches = [];
    mocks.tables.attendance_occurrences = [{ employee_id: employee, status: 'approved', occurrence_type: 'leave', starts_on: '2026-11-30', ends_on: '2026-11-30', minutes_credit: 0, reason: 'FALTA_INJUSTIFICADA', evidence: { legacyTable: 'employee_leaves', legacyId: 'leave', medicalDetail: 'sensitive' } }];
    expect((await handler(request())).status).toBe(201);
    const snapshot = mocks.rpc.mock.calls.find(([name]) => name === 'close_period_secure')[1].p_snapshot;
    expect(snapshot.employees[0].rows.find((row) => row.dateObj === '2026-11-30').faltas).toBe('08:00');
    expect(mocks.selections.find(item => item.table === 'attendance_occurrences').fields).toContain('evidence');
    expect(JSON.stringify(snapshot)).not.toContain('sensitive');
  });
  it.each([['none', 0, '08:00'], ['full', 0, ''], ['partial', 90, '06:30']])('respeita abono %s no fechamento', async (policy, minutes, missing) => {
    mocks.tables.punches = [];
    mocks.tables.attendance_occurrences = [{ employee_id: employee, status: 'approved', occurrence_type: 'justification', starts_on: '2026-11-30', ends_on: '2026-11-30', minutes_credit: minutes, reason: 'Teste', evidence: { creditPolicy: policy, medicalDetail: 'sensitive' } }];
    expect((await handler(request())).status).toBe(201);
    const snapshot = mocks.rpc.mock.calls.find(([name]) => name === 'close_period_secure')[1].p_snapshot;
    expect(snapshot.employees[0].rows.find((row) => row.dateObj === '2026-11-30').faltas).toBe(missing);
    expect(JSON.stringify(snapshot)).not.toContain('sensitive');
  });
  it('não aciona o banco quando o usuário não tem autorização', async () => {
    mocks.authorize.mockRejectedValue(new HttpError(403, 'Sem permissão.'));
    expect((await handler(request())).status).toBe(403);
    expect(mocks.client).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('obtém revisão antes de ler evidências e a inclui no fechamento', async () => {
    expect((await handler(request())).status).toBe(201);
    const calls = mocks.rpc.mock.calls;
    expect(calls.findIndex(([name]) => name === 'closure_evidence_revision')).toBeLessThan(calls.findIndex(([name]) => name === 'journey_days'));
    expect(calls.find(([name]) => name === 'close_period_secure')[1].p_snapshot.sourceEvidenceRevision).toBe('1');
  });
  it('impede fechamento se o servidor não obtiver a revisão das evidências', async () => {
    mocks.rpc.mockImplementation(async (name) => name === 'closure_evidence_revision' ? { data: null, error: { message: 'indisponível' } } : { data: [], error: null });
    expect((await handler(request())).status).toBe(500);
    expect(mocks.rpc.mock.calls.some(([name]) => name === 'close_period_secure')).toBe(false);
  });
  it('não fecha competência parcial', async () => {
    const response = await handler(request({ endsOn: '2026-11-29' }));
    expect(response.status).toBe(422);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('congela o CPF e a vigência para a prévia interna do AEJ', async () => {
    mocks.tables.punches = [];
    expect((await handler(request())).status).toBe(201);
    const snapshot = mocks.rpc.mock.calls.find(([name]) => name === 'close_period_secure')[1].p_snapshot;
    expect(snapshot.employees[0]).toMatchObject({ cpf: '12345678901', admittedOn: '2026-11-01', departedOn: null });
    const header = { company: {name: 'Teste', document: '12345678901'}, developer: {name: 'Teste', document: '12345678901'}, start: '2026-11-01', end: '2026-11-30', generated: '2026-12-01T08:00:00-0300', inpi: 'BR 51 2026 123456-7', email: 'qa@example.test', version: '1.0' };
    expect(new TextDecoder('iso-8859-1').decode(aej(header, snapshot.employees, 'America/Sao_Paulo'))).toContain('12345678901|Synthetic');
  });
  it('não congela ocorrências ainda pendentes', async () => {
    mocks.tables.attendance_occurrences = [{ employee_id: employee, status: 'pending' }];
    expect((await handler(request())).status).toBe(409);
    expect(mocks.rpc.mock.calls.some(([name]) => name === 'close_period_secure')).toBe(false);
  });
  it('rejeita créditos de jornada maiores que as horas extras calculadas', async () => {
    mocks.rpc.mockImplementation(async (name) => ({ data: name === 'closure_evidence_revision' ? '1' : name === 'journey_days' ? [{employeeId: employee, date: '2026-11-30', revision: 1, rest: 'none', credit50: 120, credit70: 0, credit100: 0, used: 0, reason: 'Teste'}] : name === 'closure_punch_evidence' ? [] : {id: 'closure'}, error: null }));
    expect((await handler(request())).status).toBe(422);
    expect(mocks.rpc.mock.calls.some(([name]) => name === 'close_period_secure')).toBe(false);
  });
});
