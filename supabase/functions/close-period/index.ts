import { indexJourneyDays, type JourneyDay } from "../_shared/journey-days.ts";
import { z } from "npm:zod@4.6.6";
import { calculateTimecard } from "../_shared/timecard-calculation.ts";
import { validateOvertimeRuleVersions } from "../_shared/overtime-rules.ts";
import type {
  AttendanceOccurrence,
  Employee,
  EmployeeScheduleAssignment,
  EmployeeScheduleDayOverride,
  EscalaMensal,
  Holiday,
  Punch,
  Schedule,
  TimecardEdits,
} from "../_shared/domain-types.ts";
import { monthBounds } from "../_shared/period-bounds.ts";
import { workdayKey, zonedCalendarDate } from "../_shared/workday.ts";
import { readAllPages } from "../_shared/paginated-read.ts";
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
    const parsed = z.object({
      action: z.enum([
        "status",
        "reference-date",
        "close",
        "reopen",
        "journey-list",
        "bank-statement",
        "journey-save",
      ]),
      organizationId: z.guid(),
      employeeId: z.guid().optional(),
      day: z.object({
        employeeId: z.guid(),
        date: z.string(),
        revision: z.number().int().nonnegative(),
        rest: z.enum(["none", "dsr", "holiday_rest"]),
        credit50: z.number().int().nonnegative(),
        credit70: z.number().int().nonnegative(),
        credit100: z.number().int().nonnegative(),
        used: z.number().int().nonnegative(),
        reason: z.string().max(500),
      }).optional(),
      companyId: z.guid().optional(),
      closureId: z.guid().optional(),
      startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      reason: z.string().max(2000).optional(),
    }).safeParse(await req.json());
    if (!parsed.success) {
      throw new HttpError(
        400,
        "Confira os dados do fechamento.",
        "VALIDATION_ERROR",
      );
    }
    const body = parsed.data;
    if (!body.organizationId || !body.action) {
      throw new HttpError(400, "Organização e ação são obrigatórias.");
    }
    const access = await authorizeUser(
      req,
      body.organizationId,
      body.action === "reference-date"
        ? ["owner", "admin", "manager", "operator", "auditor"]
        : ["owner", "admin", "manager"],
    );
    const supabase = serviceClient();

    if (body.action === "reference-date") {
      const { data: organization, error } = await supabase.from("organizations")
        .select("timezone").eq("id", body.organizationId).single();
      if (error) throw error;
      const timezone = organization.timezone || "America/Sao_Paulo";
      const generatedAt = new Date().toISOString();
      return json(req, {
        timezone,
        asOfDate: zonedCalendarDate(generatedAt, timezone),
        generatedAt,
      });
    }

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
    const scope = {
      p_org: body.organizationId,
      p_company: body.companyId,
      p_start: startsOn,
      p_end: endsOn,
    };
    if (body.action === "bank-statement") {
      if (!body.employeeId) {
        throw new HttpError(400, "Funcionário obrigatório.");
      }
      const { data, error } = await supabase.rpc("hour_bank_statement", {
        ...scope,
        p_employee: body.employeeId,
      });
      if (error) throw new HttpError(400, error.message);
      return json(req, data);
    }
    if (body.action === "journey-list" || body.action === "journey-save") {
      if (!body.employeeId) {
        throw new HttpError(400, "Funcionário obrigatório.");
      }
      if (body.action === "journey-list") {
        const { data, error } = await supabase.rpc("journey_days", {
          ...scope,
          p_employee: body.employeeId,
        });
        if (error) throw error;
        return json(req, data);
      }
      const day = body.day;
      if (
        !day || validateDate(day.date, "Data do lançamento") < startsOn ||
        day.date > endsOn ||
        !["none", "dsr", "holiday_rest"].includes(day.rest) ||
        !day.reason?.trim() || day.reason.trim().length > 500 ||
        ![day.revision, day.credit50, day.credit70, day.credit100, day.used]
          .every((n) => Number.isSafeInteger(n) && n >= 0) ||
        day.credit50 + day.credit70 + day.credit100 > 1440 || day.used > 1440
      ) {
        throw new HttpError(
          422,
          "Confira a data, os minutos e a justificativa do lançamento.",
        );
      }
    }
    if (body.action !== "close" && body.action !== "journey-save") {
      throw new HttpError(400, "Ação desconhecida.");
    }
    const year = Number(startsOn.slice(0, 4));
    const month = Number(startsOn.slice(5, 7));
    const expectedPeriod = monthBounds(year, month);
    if (
      startsOn !== expectedPeriod.startsOn || endsOn !== expectedPeriod.endsOn
    ) {
      throw new HttpError(
        422,
        "O fechamento deve abranger uma competência mensal completa.",
      );
    }

    const { data: sourceEvidenceRevision, error: revisionError } =
      await supabase.rpc(
        "closure_evidence_revision",
        { p_org: body.organizationId },
      );
    if (revisionError) throw revisionError;
    if (
      typeof sourceEvidenceRevision !== "string" ||
      !/^(0|[1-9][0-9]*)$/.test(sourceEvidenceRevision)
    ) {
      throw new HttpError(
        503,
        "Não foi possível verificar as evidências do fechamento.",
      );
    }

    const employees = await readAllPages((from, to) =>
      supabase
        .from("employees")
        .select(
          "id, nome, matricula, numero_folha, horario_id, empresa_id, cpf, ativo, facial_enabled, data_admissao, data_demissao, created_at, updated_at",
        )
        .eq("organization_id", body.organizationId)
        .eq("empresa_id", body.companyId)
        .or(`data_admissao.is.null,data_admissao.lte.${endsOn}`)
        .or(`data_demissao.is.null,data_demissao.gte.${startsOn}`)
        .or(`ativo.eq.true,data_demissao.gte.${startsOn}`)
        .order("id").range(from, to)
    );
    if (!employees?.length) {
      throw new HttpError(422, "Empresa sem funcionários ativos.");
    }

    const employeeIds = employees.map((employee) => employee.id);
    const scheduleIds = [
      ...new Set(employees.map((employee) => employee.horario_id)),
    ];
    const startInclusive = new Date(`${startsOn}T00:00:00Z`);
    startInclusive.setUTCDate(startInclusive.getUTCDate() - 2);
    const endExclusive = new Date(`${endsOn}T00:00:00Z`);
    endExclusive.setUTCDate(endExclusive.getUTCDate() + 2);
    const [
      { data: journeyDays, error: journeyError },
      { data: fiscalPunches, error: fiscalPunchError },
      { data: punches, error: punchesError },
      { data: occurrences, error: occurrencesError },
      { data: schedules, error: schedulesError },
      { data: scheduleVersions, error: scheduleVersionsError },
      { data: holidays, error: holidaysError },
      { data: edits, error: editsError },
      { data: company, error: companyError },
      { data: organization, error: organizationError },
    ] = await Promise.all([
      supabase.rpc("journey_days", scope),
      supabase.rpc("closure_punch_evidence", scope),
      readAllPages((from, to) =>
        supabase.from("punches")
          .select(
            "id, employee_id, timestamp, type, nsr, hash, hash_anterior, received_at, source, device_id, status, synced, created_at",
          )
          .eq("organization_id", body.organizationId)
          .eq("empresa_id", body.companyId)
          .eq("status", "ATIVO")
          .gte("timestamp", startInclusive.toISOString())
          .lt("timestamp", endExclusive.toISOString())
          .order("timestamp").order("id").range(from, to)
      ).then((data) => ({ data, error: null })),
      readAllPages((from, to) =>
        supabase.from("attendance_occurrences")
          .select(
            "id, employee_id, occurrence_type, starts_on, ends_on, minutes_credit, reason, status, decided_at, evidence",
          )
          .eq("organization_id", body.organizationId)
          .in("employee_id", employeeIds)
          .lte("starts_on", endsOn)
          .gte("ends_on", startsOn).order("id").range(from, to)
      ).then((data) => ({ data, error: null })),
      readAllPages((from, to) =>
        supabase.from("schedules")
          .select(
            "id, numero, descricao, tipo, config, horas_extras_config, empresa_id, desativado, created_at",
          )
          .eq("organization_id", body.organizationId).order("id").range(
            from,
            to,
          )
      ).then((data) => ({ data, error: null })),
      readAllPages((from, to) =>
        supabase.from("schedule_versions")
          .select(
            "schedule_id, valid_from, valid_to, timezone, workday_cutoff, rules",
          )
          .eq("organization_id", body.organizationId)
          .in("schedule_id", scheduleIds)
          .lte("valid_from", endsOn)
          .or(`valid_to.is.null,valid_to.gte.${startsOn}`).order("id").range(
            from,
            to,
          )
      ).then((data) => ({ data, error: null })),
      readAllPages((from, to) =>
        supabase.from("holidays")
          .select("id, data, descricao, empresa_id")
          .eq("organization_id", body.organizationId)
          .gte("data", startsOn)
          .lte("data", endsOn).order("id").range(from, to)
      ).then((data) => ({ data, error: null })),
      readAllPages((from, to) =>
        supabase.from("timecard_edits")
          .select(
            "employee_id, year, month, manual_edits, flag_overrides, justificativas, updated_at",
          )
          .eq("organization_id", body.organizationId)
          .in("employee_id", employeeIds)
          .eq("year", year).eq("month", month).order("id").range(from, to)
      ).then((data) => ({ data, error: null })),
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
    const evidenceError = journeyError || fiscalPunchError || punchesError ||
      occurrencesError || schedulesError ||
      scheduleVersionsError ||
      holidaysError || editsError || companyError || organizationError;
    if (evidenceError) throw evidenceError;
    if (
      body.action === "close" &&
      (occurrences || []).some((occurrence) => occurrence.status === "pending")
    ) {
      throw new HttpError(
        409,
        "Resolva todas as ocorrências pendentes antes do fechamento.",
      );
    }

    const [assignments, dayOverrides, monthlyScales, rawOvertimeRules] =
      await Promise.all([
        readAllPages((from, to) =>
          supabase.from("employee_schedule_assignments").select("*")
            .eq("organization_id", body.organizationId).in(
              "employee_id",
              employeeIds,
            ).eq("status", "active")
            .lte("valid_from", endsOn).or(
              `valid_to.is.null,valid_to.gte.${startsOn}`,
            ).order("id").range(from, to)
        ),
        readAllPages((from, to) =>
          supabase.from("employee_schedule_day_overrides").select("*")
            .eq("organization_id", body.organizationId).in(
              "employee_id",
              employeeIds,
            ).eq("status", "active")
            .gte("work_date", startsOn).lte("work_date", endsOn).order("id")
            .range(from, to)
        ),
        readAllPages((from, to) =>
          supabase.from("escalas_mensais").select("*")
            .eq("organization_id", body.organizationId).in(
              "employee_id",
              employeeIds,
            )
            .eq("ano", year).eq("mes", month).order("id").range(from, to)
        ),
        readAllPages((from, to) =>
          supabase.from("overtime_rule_versions")
            .select(
              "id, organization_id, revision, effective_from, weekday_percent, saturday_percent, sunday_percent, holiday_percent, day_off_percent",
            )
            .eq("organization_id", body.organizationId).lte(
              "effective_from",
              endsOn,
            )
            .order("revision").range(from, to)
        ),
      ]);
    const overtimeRules = validateOvertimeRuleVersions(
      rawOvertimeRules,
      body.organizationId,
    );
    const timezone = organization.timezone || "America/Sao_Paulo";
    const generatedAt = new Date().toISOString();
    const asOfDate = zonedCalendarDate(generatedAt, timezone);
    if (body.action === "close" && endsOn >= asOfDate) {
      throw new HttpError(
        409,
        "A competência só pode ser fechada após o último dia, no fuso da organização.",
      );
    }
    // Preserve only source fields needed to reproduce the calculation in snapshots.
    const calculationOccurrences = (occurrences || []).map((occurrence) => {
      const evidence = occurrence.evidence;
      const source =
        evidence && typeof evidence === "object" && !Array.isArray(evidence)
          ? evidence as Record<string, unknown>
          : {};
      const safeEvidence = Object.fromEntries(
        ["legacyTable", "legacyId", "justificationType", "creditPolicy"]
          .filter((key) => typeof source[key] === "string")
          .map((key) => [key, source[key]]),
      );
      return { ...occurrence, evidence: safeEvidence };
    });
    const periodPunches = (punches || []).filter((punch) => {
      const day = workdayKey(punch.timestamp, timezone);
      return day >= startsOn && day <= endsOn;
    });
    const cardsByEmployee = Object.fromEntries(
      await Promise.all(employees.map(async (employee) => {
        const rawEdit = (edits || []).find((edit) =>
          edit.employee_id === employee.id
        );
        const timecardEdits = rawEdit
          ? {
            employee_id: employee.id,
            year,
            month,
            manualEdits: rawEdit.manual_edits || [],
            flagOverrides: rawEdit.flag_overrides || [],
            justificativas: rawEdit.justificativas || [],
            updatedAt: rawEdit.updated_at,
          } as TimecardEdits
          : null;
        const result = await calculateTimecard({
          employee: employee as Employee,
          schedule: (schedules || []).find((schedule) =>
            schedule.id === employee.horario_id
          ) as Schedule | undefined,
          year,
          month,
          timezone,
          asOfDate,
          punches: periodPunches.filter((punch) =>
            punch.employee_id === employee.id
          ) as Punch[],
          holidays: (holidays || []).filter((holiday) =>
            !holiday.empresa_id || holiday.empresa_id === body.companyId
          ) as Holiday[],
          occurrences: calculationOccurrences.filter((occurrence) =>
            occurrence.employee_id === employee.id &&
            occurrence.status === "approved"
          ) as AttendanceOccurrence[],
          assignments: assignments.filter((item) =>
            item.employee_id === employee.id
          ) as EmployeeScheduleAssignment[],
          dayOverrides: dayOverrides.filter((item) =>
            item.employee_id === employee.id
          ) as EmployeeScheduleDayOverride[],
          schedules: schedules as Schedule[],
          timecardEdits,
          escalaMensal: monthlyScales.find((item) =>
            item.employee_id === employee.id
          ) as EscalaMensal || null,
          allMonthlySchedules: (schedules || []).filter((schedule) =>
            schedule.tipo === "MENSAL" && schedule.empresa_id === body.companyId
          ) as Schedule[],
          overtimeRules,
        });
        return [employee.id, result];
      })),
    );

    if (body.action === "journey-save") {
      const day = body.day!;
      const card = cardsByEmployee[body.employeeId!];
      const employee = employees.find((item) => item.id === body.employeeId);
      if (
        !card || !employee ||
        (employee.data_admissao && day.date < employee.data_admissao) ||
        (employee.data_demissao && day.date > employee.data_demissao)
      ) {
        throw new HttpError(422, "Vínculo indisponível na data informada.");
      }
      try {
        indexJourneyDays([{ ...day, employeeId: body.employeeId! }], card.rows);
      } catch (cause) {
        throw new HttpError(
          422,
          cause instanceof Error ? cause.message : "Lançamento inválido.",
        );
      }
      const { data, error } = await supabase.rpc("save_journey_day_checked", {
        p_org: body.organizationId,
        p_company: body.companyId,
        p_employee: body.employeeId,
        p_date: day.date,
        p_expected: day.revision,
        p_rest: day.rest,
        p_credit50: day.credit50,
        p_credit70: day.credit70,
        p_credit100: day.credit100,
        p_used: day.used,
        p_reason: day.reason,
        p_actor: access.userId,
        p_source_revision: sourceEvidenceRevision,
      });
      if (error) throw new HttpError(409, error.message);
      return json(req, { revision: data });
    }
    const confirmed = journeyDays as JourneyDay[];
    const contracts = new Map(
      employees.map((employee) => [employee.id, employee]),
    );
    if (
      confirmed.some((day) => {
        const employee = contracts.get(day.employeeId);
        return !employee ||
          (employee.data_admissao && day.date < employee.data_admissao) ||
          (employee.data_demissao && day.date > employee.data_demissao);
      })
    ) {
      throw new HttpError(409, "Lançamento de jornada sem vínculo no período.");
    }
    if (
      (fiscalPunches as { employee_id: string }[]).some((punch) =>
        !contracts.has(punch.employee_id)
      )
    ) {
      throw new HttpError(
        409,
        "Há marcações de vínculo ausente no fechamento.",
      );
    }
    try {
      for (const employee of employees) {
        indexJourneyDays(
          confirmed.filter((day) => day.employeeId === employee.id),
          cardsByEmployee[employee.id].rows,
        );
      }
    } catch (cause) {
      throw new HttpError(
        422,
        cause instanceof Error
          ? cause.message
          : "Lançamento de jornada inválido.",
      );
    }

    const snapshot = {
      version: 3,
      journeyDays: confirmed,
      calculationSource: "server-shared-engine-v1",
      sourceEvidenceRevision,
      organization: {
        id: organization.id,
        name: organization.nome,
        timezone,
      },
      company: {
        id: company.id,
        name: company.nome,
        document: company.cnpj,
      },
      period: { startsOn, endsOn },
      generatedAt,
      asOfDate,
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
        punches: (fiscalPunches as { employee_id: string }[]).filter((punch) =>
          punch.employee_id === employee.id
        ),
        occurrences: calculationOccurrences
          .filter((occurrence) => occurrence.employee_id === employee.id),
        edits: (edits || []).filter((edit) => edit.employee_id === employee.id),
      })),
    };
    const rulesSnapshot = {
      schedules: schedules || [],
      scheduleVersions: scheduleVersions || [],
      holidays: holidays || [],
      companyConfiguration: company.rep_config || {},
      assignments,
      dayOverrides,
      monthlyScales,
      overtimeRuleVersions: overtimeRules,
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
