export const BIOMETRIC_TERM_VERSION = "2.0";
export const BIOMETRIC_TERM =
  "Autorizo, de forma livre e expressa, o tratamento da minha imagem facial para identificação no registro de jornada. Posso recusar ou revogar este consentimento e solicitar à empresa uma forma alternativa de registro. Os dados devem ser utilizados exclusivamente para esta finalidade, com acesso restrito e pelo prazo necessário às obrigações legais. Para exercer meus direitos de acesso, correção ou revogação, devo contatar o responsável pelo tratamento de dados da minha empresa.";
export function employeeMayConfirm(
  confirmed: unknown,
  passwordValid: boolean,
): boolean {
  return confirmed === true && passwordValid;
}
export function portalLevelAllowed(level: unknown): boolean {
  return typeof level === "string" &&
    ["leitura", "completo"].includes(level.trim().toLowerCase());
}

export function invitationIsConfirmed(value: unknown): boolean {
  return value === true;
}
export function shouldClearPortalSession(
  status: number,
  code: string,
  action: string,
): boolean {
  return [
    "INVALID_PORTAL_SESSION",
    "PORTAL_AUTH_REQUIRED",
    "PORTAL_ACCESS_REVOKED",
  ].includes(code) ||
    (status === 403 && code === "PLAN_REQUIRED" &&
      action !== "consentir-biometria");
}

export function biometricTermVersionMatches(
  version: string | undefined,
): boolean {
  return version === undefined || version === BIOMETRIC_TERM_VERSION;
}

export function portalSessionAllows(scope: unknown, action: string): boolean {
  if (scope === "portal") return true;
  return scope === "kiosk_biometric" &&
    ["logout", "alterar-senha", "consentimento", "consentir-biometria"]
      .includes(action);
}
