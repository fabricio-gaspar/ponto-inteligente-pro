import { authorizeUser, serviceClient } from "../_shared/access.ts";
import {
  errorResponse,
  handlePreflight,
  HttpError,
  json,
  requirePost,
} from "../_shared/http.ts";

interface ClientTimecard {
  employeeId: string;
  scheduleId?: string;
  rows: Array<Record<string, unknown>>;
  summary: Record<string, unknown>;
}

interface ClosePeriodRequest {
  action: "status" | "close" | "reopen";
  organizationId: string;
  companyId?: string;
  startsOn?: string;
  endsOn?: string;
  closureId?: string;
  reason?: string;
  timecards?: ClientTimecard[];
}

function canonicalize(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(",")}]`;
  const object = value as Record<string, unknown>;
  return `{${
    Object.keys(object).sort().map((key) =>
      `${JSON.stringify(key)}:${canonicalize(object[key])}`
    ).join(",")
  }}`;
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function validateDate(value: string | undefined, field: string): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new HttpError(400, `${field} inválida.`);
  }
  return value;
}

Deno.serve(async (req) => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;
  try {
    requirePost(req);
    const body = await req.json() as ClosePeriodRequest;
    if (!body.organizationId || !body.action) {
      throw new HttpError(400, "Organização e ação são obrigatórias.");
    }
    const access = await authorizeUser(req, body.organizationId, [
      "owner",
      "admin",
      "manager",
    ]);
    const supabase = serviceClient();

    if (body.action === "status") {
      if (!body.companyId) throw new HttpError(400, "Empresa obrigatória.");
      const startsOn = validateDate(body.startsOn, "Data inicial");
      const endsOn = validateDate(body.endsOn, "Data final");
      const { data, error } = await supabase.from("period_closures")
        .select(
          "id, status, starts_on, ends_on, snapshot_hash, closed_at, reopened_at, reopen_reason",
        )
        .eq("organization_id", body.organizationId)
        .eq("company_id", body.companyId)
        .lte("starts_on", endsOn)
        .gte("ends_on", startsOn)
        .order("closed_at", { ascending: false });
      if (error) throw error;
      return json(req, data || []);
    }

    if (body.action === "reopen") {
      if (!body.closureId) throw new HttpError(400, "Fechamento obrigatório.");
      const { data, error } = await supabase.rpc("reopen_period_secure", {
        p_organization_id: body.organizationId,
        p_closure_id: body.closureId,
        p_reason: body.reason || "",
        p_actor: access.userId,
      });
      if (error) throw new HttpError(409, error.message);
      return json(req, { closure: data });
    }

    if (!body.companyId) throw new HttpError(400, "Empresa obrigatória.");
    const startsOn = validateDate(body.startsOn, "Data inicial");
    const endsOn = validateDate(body.endsOn, "Data final");
    if (endsOn < startsOn) throw new HttpError(400, "Período inválido.");
    const timecards = body.timecards || [];

    const { data: employees, error: employeesError, count } = await supabase
      .from("employees")
      .select(
        "id, nome, cpf, matricula, numero_folha, horario_id, data_admissao, data_demissao",
        { count: "exact" },
      )
      .eq("organization_id", body.organizationId)
      .eq("empresa_id", body.companyId)
      .or(`data_admissao.is.null,data_admissao.lte.${endsOn}`)
      .or(`data_demissao.is.null,data_demissao.gte.${startsOn}`)
      .or(`ativo.eq.true,data_demissao.gte.${startsOn}`)
      .order("id");
    if (employeesError) throw employeesError;
    if (count !== employees?.length) {
      throw new HttpError(
        409,
        "Consulta de funcionários incompleta para este período.",
      );
    }
    if (!employees?.length) {
      throw new HttpError(422, "Empresa sem funcionários no período.");
    }

    const expectedIds = new Set(employees.map((employee) => employee.id));
    const suppliedIds = new Set(
      timecards.map((timecard) => timecard.employeeId),
    );
    if (
      timecards.length !== expectedIds.size ||
      suppliedIds.size !== expectedIds.size ||
      [...expectedIds].some((id) => !suppliedIds.has(id))
    ) {
      throw new HttpError(
        422,
        "O fechamento deve conter o cartão de todos os funcionários do período.",
        "INCOMPLETE_TIMECARDS",
      );
    }
    for (const timecard of timecards) {
      if (!Array.isArray(timecard.rows) || !timecard.summary) {
        throw new HttpError(422, "Cartão calculado inválido.");
      }
      if (
        timecard.rows.some((row) =>
          typeof row.dateObj !== "string" ||
          row.dateObj < startsOn ||
          row.dateObj > endsOn
        )
      ) {
        throw new HttpError(422, "Cartão contém dias fora do período.");
      }
    }

    const employeeIds = [...expectedIds];
    const scheduleIds = [
      ...new Set(employees.map((employee) => employee.horario_id)),
    ];
    const [
      { data: punches, error: punchesError },
      { data: occurrences, error: occurrencesError },
      { data: schedules, error: schedulesError },
      { data: scheduleVersions, error: scheduleVersionsError },
      { data: holidays, error: holidaysError },
      { data: edits, error: editsError },
      { data: company, error: companyError },
      { data: organization, error: organizationError },
    ] = await Promise.all([
      supabase.rpc("closure_punch_evidence", {
        p_org: body.organizationId,
        p_company: body.companyId,
        p_start: startsOn,
        p_end: endsOn,
      }),
      supabase.from("attendance_occurrences")
        .select(
          "id, employee_id, occurrence_type, starts_on, ends_on, minutes_credit, reason, status, decided_at",
        )
        .eq("organization_id", body.organizationId)
        .in("employee_id", employeeIds)
        .lte("starts_on", endsOn)
        .gte("ends_on", startsOn),
      supabase.from("schedules")
        .select("id, numero, descricao, tipo, config, horas_extras_config")
        .eq("organization_id", body.organizationId)
        .in("id", scheduleIds),
      supabase.from("schedule_versions")
        .select(
          "schedule_id, valid_from, valid_to, timezone, workday_cutoff, rules",
        )
        .eq("organization_id", body.organizationId)
        .in("schedule_id", scheduleIds)
        .lte("valid_from", endsOn)
        .or(`valid_to.is.null,valid_to.gte.${startsOn}`),
      supabase.from("holidays")
        .select("id, data, descricao, empresa_id")
        .eq("organization_id", body.organizationId)
        .gte("data", startsOn)
        .lte("data", endsOn),
      supabase.from("timecard_edits")
        .select(
          "employee_id, year, month, manual_edits, flag_overrides, justificativas, updated_at",
        )
        .eq("organization_id", body.organizationId)
        .in("employee_id", employeeIds),
      supabase.from("companies")
        .select("id, nome, cnpj, rep_config")
        .eq("id", body.companyId)
        .eq("organization_id", body.organizationId)
        .single(),
      supabase.from("organizations")
        .select("id, nome, timezone")
        .eq("id", body.organizationId)
        .single(),
    ]);
    const evidenceError = punchesError || occurrencesError || schedulesError ||
      scheduleVersionsError ||
      holidaysError || editsError || companyError || organizationError;
    if (evidenceError) throw evidenceError;
    if (
      (occurrences || []).some((occurrence) => occurrence.status === "pending")
    ) {
      throw new HttpError(
        409,
        "Resolva todas as ocorrências pendentes antes do fechamento.",
      );
    }

    if (
      (punches || []).some((p: { employee_id: string }) =>
        !expectedIds.has(p.employee_id)
      )
    ) {
      throw new HttpError(
        409,
        "Há marcações de vínculo ausente no fechamento. Confira a lotação e as datas do contrato.",
      );
    }
    const cardsByEmployee = Object.fromEntries(
      timecards.map((timecard) => [timecard.employeeId, timecard]),
    );
    const snapshot = {
      version: 2,
      organization: {
        id: organization.id,
        name: organization.nome,
        timezone: organization.timezone,
      },
      company: {
        id: company.id,
        name: company.nome,
        document: company.cnpj,
      },
      period: { startsOn, endsOn },
      generatedAt: new Date().toISOString(),
      employees: employees.map((employee) => ({
        employeeId: employee.id,
        name: employee.nome,
        registration: employee.matricula,
        payrollCode: employee.numero_folha,
        cpf: employee.cpf,
        admittedOn: employee.data_admissao,
        departedOn: employee.data_demissao,
        scheduleId: employee.horario_id,
        rows: cardsByEmployee[employee.id].rows,
        summary: cardsByEmployee[employee.id].summary,
        punches: (punches || []).filter((punch: { employee_id: string }) =>
          punch.employee_id === employee.id
        ),
        occurrences: (occurrences || [])
          .filter((occurrence) => occurrence.employee_id === employee.id),
        edits: (edits || []).filter((edit) => edit.employee_id === employee.id),
      })),
    };
    const rulesSnapshot = {
      schedules: schedules || [],
      scheduleVersions: scheduleVersions || [],
      holidays: holidays || [],
      companyConfiguration: company.rep_config || {},
    };
    const snapshotHash = await sha256(canonicalize({
      snapshot,
      rulesSnapshot,
    }));

    const { data: closure, error: closureError } = await supabase.rpc(
      "close_period_secure",
      {
        p_organization_id: body.organizationId,
        p_company_id: body.companyId,
        p_starts_on: startsOn,
        p_ends_on: endsOn,
        p_snapshot: snapshot,
        p_snapshot_hash: snapshotHash,
        p_rules_snapshot: rulesSnapshot,
        p_actor: access.userId,
      },
    );
    if (closureError) throw new HttpError(409, closureError.message);
    return json(req, { closure, snapshotHash }, 201);
  } catch (cause) {
    return errorResponse(req, cause);
  }
});
