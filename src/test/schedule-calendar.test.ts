import { describe, expect, it } from 'vitest';
import type {
  EmployeeScheduleAssignment,
  EmployeeScheduleDayOverride,
  Schedule,
} from '@/types';
import {
  buildSchedulePreview,
  analyzeSchedulePreview,
  effectiveScheduleForDate,
  resolveScheduleDayConfig,
} from '@/services/scheduleCalendar';
import { getScheduleTemplate } from '@/services/scheduleTemplates';

function scheduleFromTemplate(templateId: string): Schedule {
  const template = getScheduleTemplate(templateId);
  if (!template) throw new Error('Template não encontrado');
  return {
    id: template.id,
    numero: '1',
    descricao: template.label,
    tipo: template.type,
    desativado: false,
    config: template.type === 'MENSAL'
      ? {
        tipos_dia: [],
        escala_padrao: Array(31).fill(''),
        horario_padrao: template.monthlyDefault,
      }
      : {
        dias: template.weeklyDays || template.cycleDays || [],
        data_base: template.dataBase,
      },
    created_at: '2026-01-01T00:00:00Z',
  };
}

describe('calendário e vigência de horários', () => {
  it('calcula a carga específica de cada dia semanal', () => {
    const schedule = scheduleFromTemplate('semanal-44-horas');
    const friday = resolveScheduleDayConfig(schedule, new Date('2026-07-31T12:00:00'));
    const saturday = resolveScheduleDayConfig(schedule, new Date('2026-08-01T12:00:00'));
    expect(friday?.carga).toBe('08:00');
    expect(saturday?.carga).toBe('04:00');
  });

  it('alterna trabalho e folga em ciclo 12x36 pela data-base', () => {
    const schedule = scheduleFromTemplate('ciclo-12x36-diurno');
    schedule.config = { ...schedule.config, data_base: '29/07/2026' };
    const preview = buildSchedulePreview(schedule, '2026-07-29', '2026-08-01');
    expect(preview.map((day) => day.dayOff)).toEqual([false, true, false, true]);
    expect(preview[0].expectedMinutes).toBe(720);
  });

  it('identifica jornada noturna atravessando a meia-noite', () => {
    const schedule = scheduleFromTemplate('ciclo-12x36-noturno');
    schedule.config = { ...schedule.config, data_base: '29/07/2026' };
    const [day] = buildSchedulePreview(schedule, '2026-07-29', '2026-07-29');
    expect(day.crossesMidnight).toBe(true);
    expect(day.expectedMinutes).toBe(720);
  });

  it('prioriza exceção diária, depois vigência, depois horário inicial', () => {
    const assignment = {
      schedule_id: 'schedule-new',
      valid_from: '2026-07-01',
      valid_to: '2026-07-31',
      status: 'active',
    } as EmployeeScheduleAssignment;
    const override = {
      schedule_id: null,
      work_date: '2026-07-15',
      is_day_off: true,
      status: 'active',
    } as EmployeeScheduleDayOverride;
    expect(effectiveScheduleForDate('schedule-old', '2026-07-10', [assignment], [override]))
      .toMatchObject({ scheduleId: 'schedule-new', source: 'assignment', dayOff: false });
    expect(effectiveScheduleForDate('schedule-old', '2026-07-15', [assignment], [override]))
      .toMatchObject({ scheduleId: null, source: 'day_override', dayOff: true });
    expect(effectiveScheduleForDate('schedule-old', '2026-08-10', [assignment], [override]))
      .toMatchObject({ scheduleId: 'schedule-old', source: 'default', dayOff: false });
  });

  it('usa o horário padrão mensal em dias úteis quando o mês ainda não foi distribuído', () => {
    const schedule = scheduleFromTemplate('mensal-padrao-administrativo');
    const preview = buildSchedulePreview(schedule, '2026-07-31', '2026-08-02');
    expect(preview[0].expectedMinutes).toBe(480);
    expect(preview[1].dayOff).toBe(true);
    expect(preview[2].dayOff).toBe(true);
  });

  it('alerta carga semanal acima de 44 horas', () => {
    const schedule = scheduleFromTemplate('semanal-administrativo-40h');
    const preview = buildSchedulePreview(schedule, '2026-07-27', '2026-08-02');
    preview[5] = { ...preview[5], dayOff: false, expectedMinutes: 300 };
    expect(analyzeSchedulePreview(preview).some((warning) => warning.code === 'weekly_load')).toBe(true);
  });
});
