import { HttpError } from "../_shared/http.ts";

export interface ResetOperations {
  verify(): Promise<boolean>;
  prepare(): Promise<string | null>;
  update(target: string): Promise<boolean>;
  audit(target: string, success: boolean): Promise<boolean>;
}

export async function executePasswordReset(operations: ResetOperations) {
  if (!await operations.verify()) {
    throw new HttpError(403, "Senha Master incorreta.");
  }
  const target = await operations.prepare();
  if (!target) {
    throw new HttpError(
      403,
      "Não foi possível autorizar esta conta. Confirme o vínculo e as permissões.",
    );
  }
  let success: boolean;
  try {
    success = await operations.update(target);
  } catch {
    success = false;
  }
  let auditRecorded: boolean;
  try {
    auditRecorded = await operations.audit(target, success);
  } catch {
    auditRecorded = false;
  }
  if (!success) {
    throw new HttpError(500, "Não foi possível alterar a senha do cliente.");
  }
  return { success: true, auditRecorded };
}
