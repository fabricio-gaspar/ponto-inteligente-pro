import { describe, expect, it } from 'vitest';
import { biometricThresholds, requiresBiometrics } from '../../supabase/functions/_shared/biometric-policy';
import { comparisonTarget } from '../../supabase/functions/biometric-session/reference-image';

describe('política de biometria do estabelecimento', () => {
  it.each(['biometriaAtiva', 'biometriaObrigatoria', 'validacaoBiometrica'])('respeita %s', key => {
    expect(requiresBiometrics({ [key]: true })).toBe(true);
    expect(requiresBiometrics({ [key]: 'false' })).toBe(false);
  });

  it('preserva os limites utilizados pelo servidor', () => {
    expect(biometricThresholds({ livenessMinConfidence: '97.5', faceMatchThreshold: 98 })).toEqual({
      livenessMinConfidence: 97.5, faceMatchThreshold: 98,
    });
  });

  it.each([undefined, null, '', false, 'x', 0, -1, 101, NaN])('usa o padrão para valor inválido %s', value => {
    expect(biometricThresholds({ livenessMinConfidence: value, faceMatchThreshold: value })).toEqual({
      livenessMinConfidence: 90, faceMatchThreshold: 90,
    });
  });
});

describe('imagem de referência da AWS', () => {
  it('aceita os bytes da captura', () => {
    const Bytes = Uint8Array.of(1, 2, 3);
    expect(comparisonTarget({ Bytes })).toEqual({ Bytes });
  });

  it('preserva bucket, chave e versão devolvidos pelo provedor', () => {
    const S3Object = { Bucket: 'qa', Name: 'teste/referencia', Version: 'v1' };
    expect(comparisonTarget({ Bytes: new Uint8Array(), S3Object })).toEqual({ S3Object });
  });

  it.each([undefined, {}, { Bytes: new Uint8Array() }, { S3Object: { Bucket: 'qa' } }])(
    'exige uma referência utilizável', image => expect(comparisonTarget(image)).toBeNull(),
  );
});
