export interface AwsFaceMatch {
  faceId: string;
  similarity: number;
}

export interface AwsFaceEnrollment {
  faceId: string;
  employeeId: string;
}

/** Fail closed on unknown, weak, or ambiguous faces from an AWS collection. */
export function chooseAwsFace(
  matches: AwsFaceMatch[],
  enrollments: AwsFaceEnrollment[],
  threshold: number,
  margin: number,
): AwsFaceEnrollment | null {
  if (
    !Number.isFinite(threshold) || threshold < 80 || threshold > 100 ||
    !Number.isFinite(margin) || margin < 0 || margin > 100
  ) return null;
  const byFace = new Map(enrollments.map((item) => [item.faceId, item]));
  if (byFace.size !== enrollments.length) return null;
  if (
    matches.some((item) =>
      !item.faceId || !Number.isFinite(item.similarity) ||
      item.similarity < 0 || item.similarity > 100
    )
  ) return null;
  const sorted = [...matches].sort((a, b) => b.similarity - a.similarity);
  const best = sorted[0];
  if (!best || best.similarity < threshold) return null;
  const enrollment = byFace.get(best.faceId);
  if (!enrollment) return null;
  const otherPerson = sorted.find((item) => {
    const other = byFace.get(item.faceId);
    return !other || other.employeeId !== enrollment.employeeId;
  });
  if (otherPerson && best.similarity - otherPerson.similarity < margin) {
    return null;
  }
  return enrollment;
}
