import { executePasswordReset, type ResetOperations } from "./workflow.ts";

Deno.test("senha incorreta impede consulta e alteração", async () => {
  let touched = false;
  const ops: ResetOperations = {
    verify: () => Promise.resolve(false),
    prepare: () => {
      touched = true;
      return Promise.resolve("id");
    },
    update: () => {
      touched = true;
      return Promise.resolve(true);
    },
    audit: () => Promise.resolve(true),
  };
  try {
    await executePasswordReset(ops);
    throw new Error("Autorização indevida");
  } catch (e) {
    if (!(e instanceof Error) || e.message !== "Senha Master incorreta.") {
      throw e;
    }
  }
  if (touched) {
    throw new Error("Alteração foi executada sem confirmar o proprietário.");
  }
});

Deno.test("conta sem vínculo não tem senha alterada", async () => {
  let changed = false;
  try {
    await executePasswordReset({
      verify: () => Promise.resolve(true),
      prepare: () => Promise.resolve(null),
      update: () => {
        changed = true;
        return Promise.resolve(true);
      },
      audit: () => Promise.resolve(true),
    });
    throw new Error("Autorização indevida");
  } catch (e) {
    if (
      !(e instanceof Error) ||
      !e.message.startsWith("Não foi possível autorizar")
    ) throw e;
  }
  if (changed) throw new Error("Conta não autorizada foi alterada.");
});

Deno.test("falha na alteração é registrada e não é sucesso", async () => {
  let status: boolean | null = null;
  try {
    await executePasswordReset({
      verify: () => Promise.resolve(true),
      prepare: () => Promise.resolve("cliente"),
      update: () => Promise.resolve(false),
      audit: (_target, success) => {
        status = success;
        return Promise.resolve(true);
      },
    });
    throw new Error("Sucesso incorreto");
  } catch (e) {
    if (
      !(e instanceof Error) ||
      e.message !== "Não foi possível alterar a senha do cliente."
    ) throw e;
  }
  if (status !== false) throw new Error("A falha não foi registrada.");
});

Deno.test("sucesso só é retornado após alteração", async () => {
  const calls: string[] = [];
  const result = await executePasswordReset({
    verify: () => {
      calls.push("verify");
      return Promise.resolve(true);
    },
    prepare: () => {
      calls.push("prepare");
      return Promise.resolve("cliente");
    },
    update: (id) => {
      calls.push("update:" + id);
      return Promise.resolve(true);
    },
    audit: (id, ok) => {
      calls.push("audit:" + id + ":" + ok);
      return Promise.resolve(true);
    },
  });
  if (
    !result.success || !result.auditRecorded ||
    calls.join(",") !== "verify,prepare,update:cliente,audit:cliente:true"
  ) throw new Error("Fluxo inválido");
});
