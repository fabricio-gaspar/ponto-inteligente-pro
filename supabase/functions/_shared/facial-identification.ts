export interface FacialCandidateScore {
  employeeId: string;
  score: number;
}

/** Refuse weak or ambiguous matches; callers must still verify liveness. */
export function selectFacialCandidate(
  candidates: FacialCandidateScore[],
  minimumScore: number,
  minimumMargin: number,
): FacialCandidateScore | null {
  if (
    !Number.isFinite(minimumScore) || minimumScore < 0.6 || minimumScore > 1 ||
    !Number.isFinite(minimumMargin) || minimumMargin < 0.05 ||
    minimumMargin > 1 ||
    candidates.length === 0
  ) return null;

  const seen = new Set<string>();
  for (const candidate of candidates) {
    if (
      !candidate.employeeId || seen.has(candidate.employeeId) ||
      !Number.isFinite(candidate.score) || candidate.score < -1 ||
      candidate.score > 1
    ) return null;
    seen.add(candidate.employeeId);
  }
  const sorted = [...candidates].sort((a, b) => b.score - a.score);
  const [best, second] = sorted;
  if (best.score < minimumScore) return null;
  if (second && best.score - second.score < minimumMargin) return null;
  return best;
}
