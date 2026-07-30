import type { ScheduleDayConfig, ScheduleType } from '@/types';

export interface ScheduleCycleDay extends ScheduleDayConfig {
  id: string;
  duracao: number;
  is_folga: boolean;
}

export interface ScheduleTemplate {
  id: string;
  label: string;
  description: string;
  type: ScheduleType;
  weeklyDays?: ScheduleDayConfig[];
  cycleDays?: ScheduleCycleDay[];
  monthlyDefault?: ScheduleDayConfig;
  dataBase?: string;
  notes?: string;
}

const emptyDay = (dia: number): ScheduleDayConfig => ({
  dia,
  entrada1: '',
  saida1: '',
  entrada2: '',
  saida2: '',
  entrada3: '',
  saida3: '',
  tempo_mais_menos: '',
  tolerancia_extra: 5,
  tolerancia_falta: 5,
  almoco_livre: false,
  compensado: false,
  neutro: false,
  fechamento: '0',
  grupo_extra: '',
  somar_t: false,
  carga: '00:00',
  is_extra: true,
});

const workday = (
  dia: number,
  entrada1: string,
  saida1: string,
  entrada2: string,
  saida2: string,
  carga: string,
): ScheduleDayConfig => ({
  ...emptyDay(dia),
  entrada1,
  saida1,
  entrada2,
  saida2,
  carga,
  is_extra: false,
  almoco_livre: true,
});

const cycleDay = (
  index: number,
  isFolga: boolean,
  entrada1: string,
  saida1: string,
  carga: string,
): ScheduleCycleDay => ({
  ...emptyDay(index),
  id: `template-cycle-${index}`,
  dia: index,
  duracao: 1,
  is_folga: isFolga,
  entrada1,
  saida1,
  carga,
  is_extra: isFolga,
});

const weeklyAdministrative = (): ScheduleDayConfig[] => [
  workday(1, '08:00', '12:00', '13:00', '18:00', '09:00'),
  workday(2, '08:00', '12:00', '13:00', '18:00', '09:00'),
  workday(3, '08:00', '12:00', '13:00', '18:00', '09:00'),
  workday(4, '08:00', '12:00', '13:00', '18:00', '09:00'),
  workday(5, '08:00', '12:00', '13:00', '17:00', '08:00'),
  emptyDay(6),
  emptyDay(0),
];

const weeklyAdministrativeFortyHours = (): ScheduleDayConfig[] => [
  workday(1, '08:00', '12:00', '13:00', '17:00', '08:00'),
  workday(2, '08:00', '12:00', '13:00', '17:00', '08:00'),
  workday(3, '08:00', '12:00', '13:00', '17:00', '08:00'),
  workday(4, '08:00', '12:00', '13:00', '17:00', '08:00'),
  workday(5, '08:00', '12:00', '13:00', '17:00', '08:00'),
  emptyDay(6),
  emptyDay(0),
];

const weeklyCommercial = (): ScheduleDayConfig[] => [
  workday(1, '09:00', '12:00', '13:00', '17:20', '07:20'),
  workday(2, '09:00', '12:00', '13:00', '17:20', '07:20'),
  workday(3, '09:00', '12:00', '13:00', '17:20', '07:20'),
  workday(4, '09:00', '12:00', '13:00', '17:20', '07:20'),
  workday(5, '09:00', '12:00', '13:00', '17:20', '07:20'),
  workday(6, '09:00', '12:00', '13:00', '17:20', '07:20'),
  emptyDay(0),
];

const weeklyFortyFourHours = (): ScheduleDayConfig[] => [
  workday(1, '08:00', '12:00', '13:00', '17:00', '08:00'),
  workday(2, '08:00', '12:00', '13:00', '17:00', '08:00'),
  workday(3, '08:00', '12:00', '13:00', '17:00', '08:00'),
  workday(4, '08:00', '12:00', '13:00', '17:00', '08:00'),
  workday(5, '08:00', '12:00', '13:00', '17:00', '08:00'),
  workday(6, '08:00', '12:00', '', '', '04:00'),
  emptyDay(0),
];

const cycleTwelveThirtySix = (night = false): ScheduleCycleDay[] => [
  cycleDay(0, false, night ? '19:00' : '07:00', night ? '07:00' : '19:00', '12:00'),
  cycleDay(1, true, '', '', '00:00'),
];

export const SCHEDULE_TEMPLATES: ScheduleTemplate[] = [
  {
    id: 'semanal-administrativo-5x2',
    label: 'Administrativo · 5x2',
    description: 'Segunda a quinta 08:00–18:00 e sexta até 17:00.',
    type: 'SEMANAL',
    weeklyDays: weeklyAdministrative(),
    notes: 'A compensação acima de 8 horas diárias deve observar contrato e norma coletiva aplicável.',
  },
  {
    id: 'semanal-administrativo-40h',
    label: 'Administrativo · 40h · 5x2',
    description: 'Segunda a sexta, 08:00–12:00 e 13:00–17:00.',
    type: 'SEMANAL',
    weeklyDays: weeklyAdministrativeFortyHours(),
  },
  {
    id: 'semanal-comercial-6x1',
    label: 'Comercial · 6x1',
    description: 'Segunda a sábado, 7h20 por dia (44 horas semanais).',
    type: 'SEMANAL',
    weeklyDays: weeklyCommercial(),
    notes: 'Valide repouso semanal, feriados e a convenção coletiva da categoria.',
  },
  {
    id: 'semanal-44-horas',
    label: '44 horas semanais',
    description: '8 horas de segunda a sexta mais sábado de 4 horas.',
    type: 'SEMANAL',
    weeklyDays: weeklyFortyFourHours(),
  },
  {
    id: 'ciclo-12x36-diurno',
    label: 'Cíclica · 12x36 diurna',
    description: '12 horas trabalhadas e 36 horas de descanso.',
    type: 'CICLICO',
    cycleDays: cycleTwelveThirtySix(),
    dataBase: new Date().toLocaleDateString('pt-BR'),
    notes: 'Confirme a validade da escala e os critérios da convenção coletiva aplicável.',
  },
  {
    id: 'ciclo-12x36-noturno',
    label: 'Cíclica · 12x36 noturna',
    description: 'Turno das 19:00 às 07:00 do dia seguinte.',
    type: 'CICLICO',
    cycleDays: cycleTwelveThirtySix(true),
    dataBase: new Date().toLocaleDateString('pt-BR'),
    notes: 'A jornada atravessa a meia-noite; valide adicional noturno e regras sindicais antes de ativar.',
  },
  {
    id: 'mensal-padrao-administrativo',
    label: 'Mensal · padrão administrativo',
    description: 'Base de 8 horas para montagem individual do mês.',
    type: 'MENSAL',
    monthlyDefault: workday(0, '08:00', '12:00', '13:00', '17:00', '08:00'),
  },
];

export function getScheduleTemplate(id: string): ScheduleTemplate | undefined {
  return SCHEDULE_TEMPLATES.find((template) => template.id === id);
}
