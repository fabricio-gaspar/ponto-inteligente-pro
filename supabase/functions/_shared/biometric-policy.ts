type Policy = {
  biometriaObrigatoria?: unknown;
  biometriaAtiva?: unknown;
  validacaoBiometrica?: unknown;
  livenessMinConfidence?: unknown;
  faceMatchThreshold?: unknown;
};

export function requiresBiometrics(policy: Policy) {
  return policy.biometriaObrigatoria === true ||
    policy.validacaoBiometrica === true || policy.biometriaAtiva === true;
}

// Preserve valid thresholds used by the deployed server, including numeric strings.
function threshold(value: unknown) {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) && n > 0 && n <= 100
    ? n
    : 90;
}

export function biometricThresholds(policy: Policy) {
  return {
    livenessMinConfidence: threshold(policy.livenessMinConfidence),
    faceMatchThreshold: threshold(policy.faceMatchThreshold),
  };
}
