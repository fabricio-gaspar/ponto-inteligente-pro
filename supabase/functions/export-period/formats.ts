import {
  indexJourneyDays,
  type JourneyDay,
  minutes,
} from "../_shared/journey-days.ts";
// MTE layouts of 31 July 2026. All positions refer to Latin-1 bytes.
export function latin1(text: string) {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    const n = text.charCodeAt(i);
    if (n > 255) throw Error("Caractere incompatível com ISO-8859-1.");
    bytes[i] = n;
  }
  return bytes;
}

function field(value: string, max: number) {
  if (
    !value?.trim() || value.length > max || value.includes("|") ||
    Array.from(value, (c) => c.charCodeAt(0)).some((code) =>
      code < 32 || (code >= 127 && code <= 159)
    )
  ) {
    throw Error("Campo fiscal ausente, longo ou com separador inválido.");
  }
  latin1(value);
  return value;
}

export function crc16(text: string) {
  let crc = 0;
  for (const byte of latin1(text)) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc >>> 1) ^ ((crc & 1) ? 0x8408 : 0);
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export function fiscalTime(instant: string, zone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZoneName: "longOffset",
  })
    .formatToParts(new Date(instant));
  const p = Object.fromEntries(parts.map((v) => [v.type, v.value]));
  const offset = p.timeZoneName === "GMT"
    ? "+0000"
    : p.timeZoneName.replace("GMT", "").replace(":", "");
  return p.year + "-" + p.month + "-" + p.day + "T" + p.hour + ":" + p.minute +
    ":00" + offset;
}

export interface Identity {
  name: string;
  document: string;
}
export interface FiscalHeader {
  company: Identity;
  developer: Identity;
  inpi: string;
  email: string;
  version: string;
  start: string;
  end: string;
  generated: string;
  caepf?: string;
  cno?: string;
}

function identity(id: string) {
  const doc = id.replace(/[./ -]/g, "").toUpperCase();
  if (/^[0-9]{11}$/.test(doc)) return ["2", doc];
  if (/^[A-Z0-9]{12}[0-9]{2}$/.test(doc)) return ["1", doc];
  throw Error("CPF ou CNPJ fiscal inválido.");
}

function validated(h: FiscalHeader) {
  const inpi = h.inpi.replace(/^BR\s*/i, "").replace(/[\s-]/g, "");
  if (!/^\d{1,17}$/.test(inpi)) {
    throw Error("Informe o registro do programa no INPI.");
  }
  if (
    (h.caepf && !/^\d{14}$/.test(h.caepf)) || (h.cno && !/^\d{12}$/.test(h.cno))
  ) throw Error("CNO ou CAEPF inválido.");
  field(h.company.name, 150);
  return {
    inpi,
    company: identity(h.company.document),
    developer: identity(h.developer.document),
  };
}

const signature = "ASSINATURA_DIGITAL_EM_ARQUIVO_P7S".padEnd(100);
function finish(lines: string[]) {
  return latin1([...lines, signature, ""].join("\r\n"));
}

export function afdFilename(h: FiscalHeader) {
  const { inpi, company } = validated(h);
  return "AFD" + inpi + company[1] + "REP_P.txt";
}

export function afd(h: FiscalHeader, records: (string | null)[]) {
  const { inpi, company, developer } = validated(h);
  if (h.cno && h.caepf) {
    throw Error("Selecione um único cadastro de obra ou atividade para o AFD.");
  }
  const header = "0000000001" + company[0] + company[1].padEnd(14) +
    (h.cno || h.caepf || "").padEnd(14) +
    h.company.name.padEnd(150) + inpi.padEnd(17) + h.start + h.end +
    h.generated + "004" + developer[0] + developer[1].padEnd(14) +
    " ".repeat(30);
  const lines = [header + crc16(header)];
  let last = 0;
  const counts = Array<number>(6).fill(0);
  for (const record of records) {
    if (!record) {
      throw Error(
        "O período inclui registro sem evidência fiscal original ou identificação do responsável.",
      );
    }
    const type = Number(record[9]);
    const widths: Record<number, number> = {
      2: 327,
      4: 69,
      5: 114,
      6: 36,
      7: 137,
    };
    if (
      (type === 6 && !["02", "07", "08"].includes(record.slice(34))) ||
      record.length !== widths[type] || !/^\d{9}/.test(record) ||
      (type === 7 && !/^[a-f0-9]{64}$/i.test(record.slice(73))) ||
      /[\r\n]/.test(record)
    ) {
      throw Error("Registro fiscal inválido.");
    }
    const nsr = Number(record.slice(0, 9));
    if (nsr <= last) throw Error("Ordem de NSR inválida.");
    last = nsr;
    counts[type - 2]++;
    lines.push(type <= 5 ? record + crc16(record) : record);
  }
  lines.push(
    "999999999" + counts.map((n) => String(n).padStart(9, "0")).join("") + "9",
  );
  return finish(lines);
}

export type ClockRow = {
  dateObj: string;
  punchCount?: number;
  contractTimes?: string[];
  cargaDiaria: number;
  e1: string;
  s1: string;
  e2: string;
  s2: string;
  e3: string;
  s3: string;
  additionalPunches?: string[];
  normais: string;
  faltas: string;
  ex50: string;
  ex70: string;
  ex100: string;
  folga: boolean;
};
type RawPunch = {
  id: string;
  timestamp: string;
  nsr: number;
  status: string;
  motivo_cancelamento?: string;
};
export type ClosedEmployee = {
  employeeId: string;
  registration: string;
  journeyDays?: JourneyDay[];
  payrollCode?: string;
  admittedOn?: string;
  departedOn?: string;
  name: string;
  cpf?: string;
  rows: ClockRow[];
  punches: RawPunch[];
  edits?: Array<
    {
      manual_edits?: Array<
        { dateObj: string; field: string; value: string; reason?: string }
      >;
    }
  >;
  summary: Record<string, string>;
};
function workday(dh: string) {
  const date = new Date(dh.slice(0, 10) + "T00:00:00Z");
  if (Number(dh.slice(11, 13)) < 6) date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

export function reconcilePunchCounts(emp: ClosedEmployee, zone: string) {
  const counts = new Map<string, number>();
  for (const punch of emp.punches) {
    if (punch.status !== "ATIVO") continue;
    const day = workday(fiscalTime(punch.timestamp, zone));
    if (
      (emp.admittedOn && day < emp.admittedOn) ||
      (emp.departedOn && day > emp.departedOn)
    ) throw Error("Há marcação fora da vigência do vínculo.");
    counts.set(day, (counts.get(day) || 0) + 1);
  }
  for (const row of emp.rows) {
    if (row.punchCount !== (counts.get(row.dateObj) || 0)) {
      throw Error(
        "Quantidade de batidas do cartão diverge da evidência original.",
      );
    }
    counts.delete(row.dateObj);
  }
  if (counts.size) {
    throw Error("Fechamento sem cartão para todas as marcações.");
  }
}

function manualTime(workday: string, clock: string, zone: string) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(clock)) {
    throw Error("Horário manual inválido.");
  }
  const day = new Date(workday + "T00:00:00Z");
  if (Number(clock.slice(0, 2)) < 6) day.setUTCDate(day.getUTCDate() + 1);
  const local = day.toISOString().slice(0, 10) + "T" + clock + ":00";
  const utc = Date.parse(local + "Z");
  const offsets = new Set(
    [-86400000, 0, 86400000].map((delta) =>
      fiscalTime(new Date(utc + delta).toISOString(), zone).slice(-5)
    ),
  );
  const candidates = [...offsets].filter((offset) =>
    fiscalTime(new Date(local + offset).toISOString(), zone) === local + offset
  );
  if (candidates.length !== 1) {
    throw Error("Horário manual ambíguo ou inexistente no fuso da empresa.");
  }
  return local + candidates[0];
}

export function aej(
  h: FiscalHeader,
  employees: ClosedEmployee[],
  zone: string,
) {
  const { inpi, company, developer } = validated(h);
  const groups: string[][] = Array.from({ length: 8 }, () => []);
  const add = (id: number, ...fields: (string | number)[]) =>
    groups[id - 1].push([String(id).padStart(2, "0"), ...fields].join("|"));
  add(
    1,
    ...company,
    h.caepf || "",
    h.cno || "",
    h.company.name,
    h.start,
    h.end,
    h.generated,
    "002",
  );
  add(2, 1, 3, inpi);
  const schedules = new Map<string, string>();
  const cpfs = new Set<string>();
  for (const [index, emp] of employees.entries()) {
    const link = index + 1;
    const dayEvents = indexJourneyDays(emp.journeyDays || [], emp.rows);
    const cpf = emp.cpf?.replace(/[.-]/g, "");
    if (!cpf || !/^\d{11}$/.test(cpf)) {
      throw Error(
        "Fechamento sem CPF histórico. É necessário um fechamento com evidência fiscal.",
      );
    }
    if (cpfs.has(cpf)) {
      throw Error(
        "Mais de um vínculo do mesmo CPF exige a matrícula do eSocial.",
      );
    }
    cpfs.add(cpf);
    add(3, link, cpf, field(emp.name, 150));
    const byDay = new Map<string, { p: RawPunch; dh: string }[]>();
    for (
      const p of [...emp.punches].sort((a, b) =>
        Date.parse(a.timestamp) - Date.parse(b.timestamp) || a.nsr - b.nsr
      )
    ) {
      const dh = fiscalTime(p.timestamp, zone);
      const key = workday(dh);
      if (key < h.start || key > h.end) continue;
      if (!byDay.has(key)) byDay.set(key, []);
      byDay.get(key)!.push({ p, dh });
    }
    for (const row of emp.rows) {
      const marks = byDay.get(row.dateObj) || [];
      byDay.delete(row.dateObj);
      const clocks = [
        row.e1,
        row.s1,
        row.e2,
        row.s2,
        row.e3,
        row.s3,
        ...(row.additionalPunches || []),
      ];
      while (clocks.length && !clocks[clocks.length - 1]) clocks.pop();
      const active = marks.filter((m) => m.p.status === "ATIVO");
      if (
        marks.some(({ p }) =>
          !Number.isSafeInteger(p.nsr) || p.nsr < 1 ||
          !["ATIVO", "CANCELADO"].includes(p.status)
        )
      ) throw Error("Marcação original inválida.");
      let originalIndex = 0;
      for (const { p, dh } of marks) {
        if (p.status === "CANCELADO") {
          add(
            5,
            link,
            dh,
            1,
            "D",
            Math.floor(originalIndex / 2) + 1,
            "O",
            "",
            field(p.motivo_cancelamento || "", 150),
          );
        } else originalIndex++;
      }
      const names = ["e1", "s1", "e2", "s2", "e3", "s3"];
      const edits = (emp.edits || []).flatMap((e) => e.manual_edits || [])
        .filter((e) => e.dateObj === row.dateObj);
      for (let pos = 0; pos < Math.max(clocks.length, active.length); pos++) {
        const original = active[pos]?.dh;
        const value = clocks[pos] || "";
        const changed = value !== (original?.slice(11, 16) || "");
        const edit = edits.find((e) =>
          e.field === names[pos] && e.value === value
        );
        if (changed && !edit?.reason?.trim()) {
          throw Error("Alteração manual sem motivo individual no fechamento.");
        }
        const reason = changed ? field(edit!.reason!, 150) : "";
        const pair = Math.floor(pos / 2) + 1;
        if (changed && original) {
          add(5, link, original, 1, "D", pair, "O", "", reason);
        }
        if (!value) continue;
        const dh = changed ? manualTime(row.dateObj, value, zone) : original!;
        let code = "";
        if (pos === 0) {
          const times = row.contractTimes;
          if (
            !times?.length || times.length % 2 || !times.every((t) =>
              /^([01]\d|2[0-3]):[0-5]\d$/.test(t)
            ) ||
            !Number.isSafeInteger(row.cargaDiaria) || row.cargaDiaria <= 0
          ) {
            throw Error(
              "Falta horário contratual completo no dia " + row.dateObj + ".",
            );
          }
          const key = [row.cargaDiaria, ...times].join("|");
          code = schedules.get(key) || "H" + (schedules.size + 1);
          if (!schedules.has(key)) {
            const pairs = times.map((t) => t.replace(":", ""));
            if (pairs.length === 2) pairs.push("", "");
            add(4, code, row.cargaDiaria, ...pairs);
            schedules.set(key, code);
          }
        }
        add(
          5,
          link,
          dh,
          changed ? "" : 1,
          pos % 2 ? "S" : "E",
          pair,
          changed ? "I" : "O",
          code,
          reason,
        );
      }
      const day = dayEvents.get(row.dateObj);
      if (day) {
        if (day.rest !== "none") {
          add(7, link, day.rest === "dsr" ? 1 : 4, row.dateObj, "", "");
        }
        const credit = day.credit50 + day.credit70 + day.credit100;
        if (credit) add(7, link, 3, row.dateObj, credit, 1);
        if (day.used) add(7, link, 3, row.dateObj, day.used, 2);
      }
      const missing = minutes(row.faltas);
      if (
        (!day || day.rest === "none") && !row.folga && !clocks.some(Boolean) &&
        missing > 0 && missing === row.cargaDiaria
      ) {
        const used = day?.used || 0;
        if (used < missing) {
          add(7, link, 2, row.dateObj, used ? missing - used : "", "");
        }
      }
    }
    if (byDay.size) {
      throw Error("Fechamento sem linha diária para marcação original.");
    }
  }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(h.email)) {
    throw Error("E-mail do desenvolvedor inválido.");
  }
  add(
    8,
    "Ponto Inteligente Pro",
    field(h.version, 8),
    ...developer,
    field(h.developer.name, 150),
    field(h.email, 50),
  );
  return finish([
    ...groups.flat(),
    ["99", ...groups.map((g) => g.length)].join("|"),
  ]);
}
