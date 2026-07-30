import { describe, expect, it } from 'vitest';
import { mergeLeaveAndAbsenceEntries } from '@/services/leaveService';
import { createVersionedScaleSnapshot, applyScaleVersion } from '@/services/scaleVersioning';
import { isPunchImmutableForPeriod } from '@/services/immutability';
import { calcDiff } from '@/services/calculationEngine';
import { workdayKey, workedMinutes } from '@/services/workdayService';

describe('P0 commercial safeguards', () => {
  it('agrupa e calcula jornadas que cruzam a meia-noite', () => {
    expect(calcDiff('22:00', '02:00')).toBe(240);
    expect(workdayKey(
      '2026-07-28T05:00:00-03:00',
      'America/Sao_Paulo',
      6,
    )).toBe('2026-07-27');
    expect(workedMinutes([
      { id: '1', employee_id: 'e', timestamp: '2026-07-27T22:00:00Z', type: 'ENTRADA', hash: '1', synced: true, created_at: '' },
      { id: '2', employee_id: 'e', timestamp: '2026-07-28T02:00:00Z', type: 'SAIDA', hash: '2', synced: true, created_at: '' },
      { id: '3', employee_id: 'e', timestamp: '2026-07-28T03:00:00Z', type: 'ENTRADA', hash: '3', synced: true, created_at: '' },
      { id: '4', employee_id: 'e', timestamp: '2026-07-28T04:00:00Z', type: 'SAIDA', hash: '4', synced: true, created_at: '' },
    ])).toBe(300);
  });

  it('une abonos e afastamentos em uma visão única', () => {
    const merged = mergeLeaveAndAbsenceEntries(
      [{ id: '1', type: 'AFASTAMENTO', employeeId: 'emp-1', startDate: '2026-07-01', endDate: '2026-07-05' }],
      [{ id: '2', type: 'ABONO', employeeId: 'emp-1', startDate: '2026-07-03', endDate: '2026-07-03', hours: 4 }],
    );

    expect(merged).toHaveLength(2);
    expect(merged[0].kind).toBe('afastamento');
    expect(merged[1].kind).toBe('abono');
  });

  it('versiona e aplica snapshots de escala com histórico', () => {
    const snapshot = createVersionedScaleSnapshot({ employeeId: 'emp-1', year: 2026, month: 7, days: ['T1', 'FO'] }, { reason: 'ajuste de turno' });

    expect(snapshot.version).toBe(1);
    expect(snapshot.history).toHaveLength(1);

    const updated = applyScaleVersion(snapshot, { employeeId: 'emp-1', year: 2026, month: 7, days: ['T2', 'FO'] }, { reason: 'troca de escala' });

    expect(updated.version).toBe(2);
    expect(updated.history).toHaveLength(2);
    expect(updated.history[1].reason).toBe('troca de escala');
  });

  it('bloqueia alterações quando o período já foi fechado', () => {
    const locked = isPunchImmutableForPeriod({ locked: true, lockedAt: '2026-07-27T10:00:00Z' });

    expect(locked).toBe(true);
  });
});
