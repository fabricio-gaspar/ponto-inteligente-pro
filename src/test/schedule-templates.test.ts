import { describe, expect, it } from 'vitest';
import { SCHEDULE_TEMPLATES } from '@/services/scheduleTemplates';

describe('templates de horários', () => {
  it('oferece modelos semanais prontos para RH', () => {
    const template = SCHEDULE_TEMPLATES.find((item) => item.id === 'semanal-administrativo-5x2');
    expect(template?.type).toBe('SEMANAL');
    expect(template?.weeklyDays).toHaveLength(7);
    expect(template?.weeklyDays?.find((day) => day.dia === 1)?.carga).toBe('09:00');
    expect(template?.weeklyDays?.find((day) => day.dia === 0)?.is_extra).toBe(true);
  });

  it('representa o ciclo 12x36 noturno atravessando a meia-noite', () => {
    const template = SCHEDULE_TEMPLATES.find((item) => item.id === 'ciclo-12x36-noturno');
    expect(template?.type).toBe('CICLICO');
    expect(template?.cycleDays?.[0]).toMatchObject({
      entrada1: '19:00',
      saida1: '07:00',
      carga: '12:00',
      is_folga: false,
    });
    expect(template?.cycleDays?.[1].is_folga).toBe(true);
  });

  it('mantém os templates semanais em 44 horas', () => {
    const commercial = SCHEDULE_TEMPLATES.find((item) => item.id === 'semanal-comercial-6x1');
    const saturday = SCHEDULE_TEMPLATES.find((item) => item.id === 'semanal-44-horas');
    expect(commercial?.weeklyDays?.filter((day) => !day.is_extra).map((day) => day.carga))
      .toEqual(Array(6).fill('07:20'));
    expect(saturday?.weeklyDays?.find((day) => day.dia === 6)?.carga).toBe('04:00');
  });

  it('oferece uma base mensal sem preencher a escala do mês automaticamente', () => {
    const template = SCHEDULE_TEMPLATES.find((item) => item.id === 'mensal-padrao-administrativo');
    expect(template?.type).toBe('MENSAL');
    expect(template?.monthlyDefault?.carga).toBe('08:00');
    expect(template?.monthlyDefault?.entrada1).toBe('08:00');
  });
});
