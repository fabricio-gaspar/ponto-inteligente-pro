import { authorizeUser, serviceClient } from "../_shared/access.ts";
import {
  errorResponse,
  handlePreflight,
  HttpError,
  json,
  requirePost,
} from "../_shared/http.ts";
import {
  aej,
  afd,
  afdFilename,
  type ClosedEmployee,
  type FiscalHeader,
  fiscalTime,
  reconcilePunchCounts,
} from "./formats.ts";
import type { JourneyDay } from "../_shared/journey-days.ts";
import { payrollBatch } from "./payroll.ts";

function metadata(key: string) {
  const v = Deno.env.get(key);
  if (!v) {
    throw new HttpError(
      409,
      "Configure " + key + " para gerar o arquivo fiscal.",
    );
  }
  return v;
}
function bytes64(bytes: Uint8Array) {
  const parts = [];
  for (let i = 0; i < bytes.length; i += 8192) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + 8192)));
  }
  return btoa(parts.join(""));
}

Deno.serve(async (req) => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;
  try {
    requirePost(req);
    const b = await req.json();
    if (
      !b.companyId || !b.organizationId ||
      !["afd", "aej", "contmatic"].includes(b.format) ||
      !/^20\d\d-(0[1-9]|1[0-2])$/.test(b.month)
    ) {
      throw new HttpError(
        400,
        "Informe estabelecimento, competência e formato.",
      );
    }
    await authorizeUser(req, b.organizationId, ["owner", "admin", "manager"]);
    if (b.format === "afd" || b.format === "aej") {
      throw new HttpError(
        409,
        "Exportação fiscal indisponível: os leiautes e as assinaturas ainda exigem validação independente e certificado aplicável.",
      );
    }
    const db = serviceClient();
    const start = b.month + "-01";
    const end = new Date(
      Date.UTC(Number(b.month.slice(0, 4)), Number(b.month.slice(5)), 0),
    ).toISOString().slice(0, 10);
    const { data: company, error: companyError } = await db.from("companies")
      .select("id,nome,cnpj,rep_config").eq("organization_id", b.organizationId)
      .eq("id", b.companyId).single();
    if (companyError || !company) {
      throw new HttpError(404, "Estabelecimento indisponível.");
    }
    let employees: ClosedEmployee[] = [];
    let identity = { document: company.cnpj, name: company.nome };
    let zone: string;
    let snapshotHash = "";
    let notice: string | undefined;
    let fiscalConfig = company.rep_config || {};
    if (b.format === "afd") {
      const org = await db.from("organizations").select("timezone").eq(
        "id",
        b.organizationId,
      ).single();
      if (org.error || !org.data) {
        throw new HttpError(503, "Fuso do estabelecimento indisponível.");
      }
      zone = org.data.timezone;
    } else {
      const closure = await db.from("period_closures").select(
        "snapshot,snapshot_hash,rules_snapshot",
      )
        .eq("organization_id", b.organizationId).eq("company_id", b.companyId)
        .eq("starts_on", start).eq("ends_on", end).eq("status", "closed")
        .maybeSingle();
      if (closure.error) throw closure.error;
      const snap = closure.data?.snapshot;
      if (
        !snap || ![2, 3].includes(snap.version) ||
        snap.company?.id !== b.companyId ||
        snap.organization?.id !== b.organizationId ||
        snap.period?.startsOn !== start || snap.period?.endsOn !== end ||
        !snap.employees?.length
      ) {
        throw new HttpError(
          409,
          "É necessário um fechamento mensal com o cadastro e os horários preservados no fechamento.",
        );
      }
      if (snap.version === 3 && !Array.isArray(snap.journeyDays)) {
        throw new HttpError(
          409,
          "Fechamento sem lançamentos de jornada preservados.",
        );
      }
      if (snap.version === 2) {
        notice =
          "Fechamento anterior ao registro diário de DSR e banco. A exportação usa os dados históricos disponíveis.";
      }
      const daysByEmployee = new Map<string, JourneyDay[]>();
      for (
        const day
          of (snap.version === 3 ? snap.journeyDays : []) as JourneyDay[]
      ) {
        if (!daysByEmployee.has(day.employeeId)) {
          daysByEmployee.set(day.employeeId, []);
        }
        daysByEmployee.get(day.employeeId)!.push(day);
      }
      employees = (snap.employees as ClosedEmployee[]).map((employee) => ({
        ...employee,
        journeyDays: daysByEmployee.get(employee.employeeId) || [],
      }));
      if (
        [...daysByEmployee.keys()].some((id) =>
          !employees.some((employee) => employee.employeeId === id)
        )
      ) {
        throw new HttpError(
          409,
          "Lançamento de jornada sem vínculo no fechamento.",
        );
      }
      try {
        for (const e of employees) {
          reconcilePunchCounts(e, snap.organization.timezone);
        }
      } catch (cause) {
        throw new HttpError(
          409,
          cause instanceof Error
            ? cause.message
            : "Divergência nas marcações do fechamento.",
        );
      }
      const days = Number(end.slice(-2));
      for (const employee of employees) {
        const dates = new Set(employee.rows.map((row) => row.dateObj));
        if (
          employee.rows.length !== days ||
          Array.from(
            { length: days },
            (_, i) => b.month + "-" + String(i + 1).padStart(2, "0"),
          ).some((date) => !dates.has(date))
        ) {
          throw new HttpError(
            409,
            "O cartão fechado não cobre todos os dias da competência.",
          );
        }
      }
      identity = snap.company;
      zone = snap.organization.timezone;
      snapshotHash = closure.data!.snapshot_hash;
      fiscalConfig = closure.data!.rules_snapshot?.companyConfiguration || {};
    }
    let file: string, bytes: Uint8Array;
    try {
      if (b.format === "contmatic") {
        const batch = {
          version: 1,
          companyId: b.companyId,
          document: identity.document,
          name: identity.name,
          month: b.month,
          snapshotHash,
          entries: payrollBatch(employees, b.events),
        };
        bytes = new TextEncoder().encode(JSON.stringify(batch, null, 2));
        file = "Apontamentos-" + b.companyId + "-" + b.month + ".json";
      } else {
        const header: FiscalHeader = {
          company: identity,
          developer: {
            name: metadata("FISCAL_DEVELOPER_NAME"),
            document: metadata("FISCAL_DEVELOPER_DOCUMENT"),
          },
          inpi: metadata("FISCAL_INPI"),
          email: b.format === "aej" ? metadata("FISCAL_DEVELOPER_EMAIL") : "",
          version: b.format === "aej" ? metadata("FISCAL_PTRP_VERSION") : "",
          start,
          end,
          generated: fiscalTime(new Date().toISOString(), zone),
          cno: fiscalConfig.cno,
          caepf: fiscalConfig.caepf,
        };
        if (b.format === "afd") {
          const records = await db.rpc("afd_punch_period", {
            p_org: b.organizationId,
            p_company: b.companyId,
            p_start: start,
            p_end: end,
          });
          if (records.error) {
            throw Error("Não foi possível ler as evidências de marcação.");
          }
          bytes = afd(header, records.data);
          file = afdFilename(header);
        } else {
          bytes = aej(header, employees, zone);
          file = "PREVIA-AEJ-" + b.companyId + "-" + b.month + ".txt";
        }
      }
    } catch (e) {
      throw new HttpError(
        422,
        e instanceof Error ? e.message : "Evidência incompleta.",
      );
    }
    return json(req, { filename: file, base64: bytes64(bytes), notice });
  } catch (e) {
    return errorResponse(req, e);
  }
});
