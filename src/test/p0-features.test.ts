import { describe, expect, it } from 'vitest';
import { buildSignedBiometricProof, verifySignedBiometricProof } from '@/services/biometricProof';
import { mergeLeaveAndAbsenceEntries } from '@/services/leaveService';
import { createVersionedScaleSnapshot, applyScaleVersion } from '@/services/scaleVersioning';
import { isPunchImmutableForPeriod } from '@/services/immutability';

describe('P0 commercial safeguards', () => {
  it('assina e valida prova biométrica de forma determinística', async () => {
    const proof = await buildSignedBiometricProof({ employeeId: 'emp-1', timestamp: '2026-07-27T10:00:00Z', punchType: 'ENTRADA' });

    expect(proof).toMatch(/^[a-f0-9]{64}$/);
    expect(await verifySignedBiometricProof({ employeeId: 'emp-1', timestamp: '2026-07-27T10:00:00Z', punchType: 'ENTRADA' }, proof)).toBe(true);
    expect(await verifySignedBiometricProof({ employeeId: 'emp-1', timestamp: '2026-07-27T10:01:00Z', punchType: 'ENTRADA' }, proof)).toBe(false);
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
