import { describe, expect, it } from 'vitest';
import {
  decryptFaceVector,
  encryptFaceVector,
  validFaceVector,
} from '../../supabase/functions/_shared/uniface-templates';

const vector = [1, ...Array<number>(511).fill(0)];
const secret = '01'.repeat(32);
const context = { organizationId: 'org-a', employeeId: 'person-a', referenceDigest: 'a'.repeat(64), source: 'admin' as const };

describe('proteção das referências faciais', () => {
  it('cifra a referência e só a abre no mesmo funcionário, empresa e finalidade', async () => {
    const first = await encryptFaceVector(vector, secret, context);
    const second = await encryptFaceVector(vector, secret, context);
    expect(first).not.toBe(second);
    expect(first).not.toContain(JSON.stringify(vector));
    expect(await decryptFaceVector(first, secret, context)).toEqual(vector);
    await expect(decryptFaceVector(first, secret, { ...context, organizationId: 'org-b' })).rejects.toThrow();
    await expect(decryptFaceVector(first, secret, { ...context, employeeId: 'person-b' })).rejects.toThrow();
    await expect(decryptFaceVector(first, secret, { ...context, source: 'punch' })).rejects.toThrow();
    await expect(decryptFaceVector(first, '02'.repeat(32), context)).rejects.toThrow();
  });

  it('recusa vetores incompletos, inválidos e sem normalização', () => {
    expect(validFaceVector(vector)).toBe(true);
    expect(validFaceVector([1, 0])).toBe(false);
    expect(validFaceVector(Array<number>(512).fill(0))).toBe(false);
    expect(validFaceVector([NaN, ...Array<number>(511).fill(0)])).toBe(false);
  });
});
