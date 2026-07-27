export interface LeaveEntry {
  id: string;
  kind: 'afastamento' | 'abono';
  type: string;
  employeeId: string;
  startDate: string;
  endDate?: string | null;
  motivo?: string | null;
  hours?: number | null;
}

export function mergeLeaveAndAbsenceEntries(
  leaves: Array<Pick<LeaveEntry, 'id' | 'type' | 'employeeId' | 'startDate' | 'endDate' | 'motivo'>>,
  abonos: Array<Pick<LeaveEntry, 'id' | 'type' | 'employeeId' | 'startDate' | 'endDate' | 'motivo' | 'hours'>>,
): LeaveEntry[] {
  const normalizedLeaves: LeaveEntry[] = leaves.map((item) => ({
    ...item,
    kind: 'afastamento',
    endDate: item.endDate ?? null,
    motivo: item.motivo ?? null,
    hours: null,
  }));

  const normalizedAbonos: LeaveEntry[] = abonos.map((item) => ({
    ...item,
    kind: 'abono',
    endDate: item.endDate ?? null,
    motivo: item.motivo ?? null,
    hours: item.hours ?? null,
  }));

  return [...normalizedLeaves, ...normalizedAbonos].sort((a, b) => a.startDate.localeCompare(b.startDate));
}
