export interface ScaleVersionEntry {
  version: number;
  timestamp: string;
  reason?: string;
  dias: string[];
}

export interface VersionedScaleSnapshot {
  employeeId: string;
  year: number;
  month: number;
  days: string[];
  version: number;
  history: ScaleVersionEntry[];
}

export function createVersionedScaleSnapshot(
  scale: { employeeId: string; year: number; month: number; days: string[] },
  meta: { reason?: string } = {},
): VersionedScaleSnapshot {
  const timestamp = new Date().toISOString();
  return {
    employeeId: scale.employeeId,
    year: scale.year,
    month: scale.month,
    days: [...scale.days],
    version: 1,
    history: [{ version: 1, timestamp, reason: meta.reason || 'criação', dias: [...scale.days] }],
  };
}

export function applyScaleVersion(
  snapshot: VersionedScaleSnapshot,
  nextScale: { employeeId: string; year: number; month: number; days: string[] },
  meta: { reason?: string } = {},
): VersionedScaleSnapshot {
  const nextVersion = snapshot.version + 1;
  const timestamp = new Date().toISOString();
  return {
    employeeId: nextScale.employeeId,
    year: nextScale.year,
    month: nextScale.month,
    days: [...nextScale.days],
    version: nextVersion,
    history: [
      ...snapshot.history,
      { version: nextVersion, timestamp, reason: meta.reason || 'atualização', dias: [...nextScale.days] },
    ],
  };
}
