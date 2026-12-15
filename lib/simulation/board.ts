import type { InternshipTaskItem } from "@/lib/internship-data";

// The work board's columns come from each task's real submission status, so
// the board can never disagree with grading. The only thing a learner moves
// by hand is To do -> In progress (stored on UserSimulation.board).

export const COLUMNS = ["TODO", "IN_PROGRESS", "IN_REVIEW", "NEEDS_REVISION", "DONE"] as const;
export type Column = (typeof COLUMNS)[number];

export const COLUMN_LABELS: Record<Column, string> = {
  TODO: "To do",
  IN_PROGRESS: "In progress",
  IN_REVIEW: "In review",
  NEEDS_REVISION: "Needs revision",
  DONE: "Done",
};

type BoardTask = Pick<InternshipTaskItem, "id" | "status" | "officeLife" | "window">;

export function columnFor(task: BoardTask, startedIds: ReadonlySet<string>): Column {
  if (task.status === "Passed") return "DONE";
  if (task.status === "Changes requested") return "NEEDS_REVISION";
  if (task.status === "Submitted" || task.status === "Under review") return "IN_REVIEW";
  if (task.officeLife?.state === "COMPLETED") return "IN_REVIEW";
  if (task.officeLife?.state === "IN_PROGRESS" || startedIds.has(task.id)) return "IN_PROGRESS";
  return "TODO";
}

/** Which tasks belong on the board: open or already worked on (not future or skipped ones). */
export function onBoard(task: Pick<InternshipTaskItem, "window" | "status" | "submittedAt">) {
  if (task.status === "Not included") return false;
  return task.window === "OPEN" || Boolean(task.submittedAt) || task.status === "Missed";
}

export function parseStarted(value: unknown): Set<string> {
  const ids = value && typeof value === "object" && Array.isArray((value as { started?: unknown }).started) ? (value as { started: unknown[] }).started : [];
  return new Set(ids.filter((id): id is string => typeof id === "string").slice(0, 500));
}

/** Learners may only move their own cards between To do and In progress. */
export function canMove(from: Column, to: Column) {
  return (from === "TODO" && to === "IN_PROGRESS") || (from === "IN_PROGRESS" && to === "TODO");
}
