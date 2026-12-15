import type { RoleCompetency } from "@/lib/simulation/role";

// The competency readiness report: per competency, the evidence so far
// against the real job's bar, in honest words.

export type Evidence = { competencyKey: string; source: string; taskId: string | null; score: number };

export type ReadinessLevel = "READY" | "CLOSE" | "BUILDING";

export type CompetencyReadiness = {
  key: string;
  name: string;
  bar: string;
  weight: number;
  average: number | null;
  evidenceCount: number;
  level: ReadinessLevel;
  label: string;
  taskIds: string[];
};

export const READY_AT = 75;
export const CLOSE_AT = 60;

export function readinessFor(competency: RoleCompetency, evidence: Evidence[]): CompetencyReadiness {
  const mine = evidence.filter((item) => item.competencyKey === competency.key);
  // Task work counts double the interview: it's real evidence.
  const weighted = mine.map((item) => ({ score: item.score, weight: item.source === "interview" ? 1 : 2 }));
  const total = weighted.reduce((sum, item) => sum + item.weight, 0);
  const average = total ? Math.round(weighted.reduce((sum, item) => sum + item.score * item.weight, 0) / total) : null;
  const taskEvidence = mine.filter((item) => item.source !== "interview").length;
  let level: ReadinessLevel = "BUILDING";
  let label = "Still building: no graded work yet.";
  if (average !== null) {
    if (average >= READY_AT && taskEvidence >= 2) {
      level = "READY";
      label = "Ready to apply.";
    } else if (average >= CLOSE_AT) {
      level = "CLOSE";
      label = taskEvidence < 2 ? `Close: needs ${2 - taskEvidence} more piece${2 - taskEvidence === 1 ? "" : "s"} of graded work.` : `Close: needs ${READY_AT - average} more points on average.`;
    } else {
      label = `Still building: averaging ${average}, the bar is ${READY_AT}.`;
    }
  }
  return {
    key: competency.key,
    name: competency.name,
    bar: competency.companyBar,
    weight: competency.weight,
    average,
    evidenceCount: mine.length,
    level,
    label,
    taskIds: [...new Set(mine.map((item) => item.taskId).filter((id): id is string => Boolean(id)))],
  };
}

export function readinessReport(competencies: RoleCompetency[], evidence: Evidence[]) {
  const rows = competencies.map((competency) => readinessFor(competency, evidence));
  const scored = rows.filter((row) => row.average !== null);
  const weightTotal = scored.reduce((sum, row) => sum + row.weight, 0);
  const overall = weightTotal ? Math.round(scored.reduce((sum, row) => sum + (row.average ?? 0) * row.weight, 0) / weightTotal) : null;
  const ready = rows.filter((row) => row.level === "READY").length;
  const summary = overall === null
    ? "Still building: finish and submit your first tasks to see where you stand."
    : ready === rows.length
      ? "Ready to apply: you have evidence at the bar in every competency."
      : ready >= Math.ceil(rows.length / 2)
        ? `Close: ready in ${ready} of ${rows.length} competencies.`
        : `Still building: ready in ${ready} of ${rows.length} competencies.`;
  return { rows, overall, ready, summary };
}

/** A task's percentage, from its score and max score (null when not graded). */
export function taskPercent(score: number | null, maxScore: number) {
  if (score === null || !maxScore) return null;
  return Math.max(0, Math.min(100, Math.round((score / maxScore) * 100)));
}
