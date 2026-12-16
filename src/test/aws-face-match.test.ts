import { describe, expect, it } from 'vitest';
import { chooseAwsFace } from '../../supabase/functions/_shared/aws-face-match';

const enrolled = [
  { faceId: 'face-a', employeeId: 'employee-a' },
  { faceId: 'face-b', employeeId: 'employee-b' },
];

describe('identificação facial da AWS', () => {
  it('aceita apenas uma face conhecida acima do limite e sem concorrência próxima', () => {
    expect(chooseAwsFace([
      { faceId: 'face-a', similarity: 98 },
      { faceId: 'face-b', similarity: 90 },
    ], enrolled, 90, 5)?.employeeId).toBe('employee-a');
  });

  it('recusa face desconhecida, pontuação baixa e candidatos ambíguos', () => {
    expect(chooseAwsFace([{ faceId: 'unknown', similarity: 99 }], enrolled, 90, 5)).toBeNull();
    expect(chooseAwsFace([{ faceId: 'face-a', similarity: 89 }], enrolled, 90, 5)).toBeNull();
    expect(chooseAwsFace([
      { faceId: 'face-a', similarity: 96 },
      { faceId: 'face-b', similarity: 94 },
    ], enrolled, 90, 5)).toBeNull();
  });

  it('recusa limites inseguros e dados de resposta inválidos', () => {
    expect(chooseAwsFace([{ faceId: 'face-a', similarity: 99 }], enrolled, 40, 5)).toBeNull();
    expect(chooseAwsFace([{ faceId: 'face-a', similarity: NaN }], enrolled, 90, 5)).toBeNull();
  });
});
