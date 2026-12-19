import { describe, expect, it } from 'vitest';
import { validateWorkSiteLocation } from '@/lib/workSiteValidation';

describe('validação de localização do posto', () => {
  it('aceita coordenadas completas ou ambas vazias', () => {
    expect(validateWorkSiteLocation('-23.53', '-47.13', '100')).toEqual({ latitude: -23.53, longitude: -47.13, radiusMeters: 100 });
    expect(validateWorkSiteLocation('', '', '10')).toEqual({ latitude: null, longitude: null, radiusMeters: 10 });
  });
  it.each([
    ['-23', '', '100'], ['', '-47', '100'], ['91', '0', '100'], ['0', '-181', '100'],
    ['inválido', '0', '100'], ['0', '0', ''], ['0', '0', '0'], ['0', '0', '9'],
    ['0', '0', '50001'], ['0', '0', '10.5'],
  ])('recusa valores incompletos ou fora do limite (%s, %s, %s)', (lat, lng, radius) => {
    expect(() => validateWorkSiteLocation(lat, lng, radius)).toThrow();
  });
});
