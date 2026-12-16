import { describe, expect, it } from 'vitest';
import { selectFacialCandidate } from '../../supabase/functions/_shared/facial-identification';

describe('identificação facial no quiosque', () => {
  it('identifica apenas o candidato mais forte acima do limite e com margem', () => {
    expect(selectFacialCandidate([
      { employeeId: 'a', score: 0.72 },
      { employeeId: 'b', score: 0.84 },
    ], 0.68, 0.05)?.employeeId).toBe('b');
  });

  it('recusa semelhança insuficiente ou dois rostos muito parecidos', () => {
    expect(selectFacialCandidate([{ employeeId: 'a', score: 0.67 }], 0.68, 0.05)).toBeNull();
    expect(selectFacialCandidate([
      { employeeId: 'a', score: 0.80 },
      { employeeId: 'b', score: 0.78 },
    ], 0.68, 0.05)).toBeNull();
  });

  it('recusa pontuações inválidas, candidatos duplicados e limites inseguros', () => {
    expect(selectFacialCandidate([{ employeeId: 'a', score: NaN }], 0.68, 0.05)).toBeNull();
    expect(selectFacialCandidate([
      { employeeId: 'a', score: 0.9 },
      { employeeId: 'a', score: 0.8 },
    ], 0.68, 0.05)).toBeNull();
    expect(selectFacialCandidate([{ employeeId: 'a', score: 0.9 }], 0.3, 0.05)).toBeNull();
  });
});
