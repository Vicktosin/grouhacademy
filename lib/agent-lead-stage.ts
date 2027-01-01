// Where an applicant stands, for the WhatsApp agent (the phone app that
// messages leads). Pure: no database access, so it can be tested alone.

export type AgentStage =
  | "APPLIED" // finished the registration form, nothing after it yet
  | "FAILED"
  | "PASSED_UNPAID"
  | "PAYMENT_STARTED" // opened the payment page but hasn't paid
  | "PAYMENT_FAILED" // tried to pay, but it failed or they cancelled
  | "TRIAL"
  | "TRIAL_ENDED"
  | "PAID";

type PaymentRow = {
  status: string;
  paidAt: Date | null;
  refundedAt: Date | null;
  updatedAt: Date;
};
type TrialRow = PaymentRow & { endsAt: Date | null; completedAt: Date | null };

export type StageInput = {
  createdAt: Date;
  levelId: string;
  payment: PaymentRow | null;
  trial: TrialRow | null;
  /** Newest first. */
  attempts: Array<{
    status: string;
    submittedAt: Date | null;
    createdAt: Date;
    assessment: { levelId: string } | null;
  }>;
};

/** The stage and when it was reached; null for someone the agent leaves alone (a refund). */
export function agentStage(
  app: StageInput,
  now = new Date(),
): { stage: AgentStage; since: Date } | null {
  const { payment, trial } = app;
  if (payment?.refundedAt || trial?.refundedAt) return null;
  if (payment?.status === "PAID")
    return { stage: "PAID", since: payment.paidAt ?? payment.updatedAt };

  if (trial?.status === "PAID") {
    const ended = trial.completedAt ?? (trial.endsAt && trial.endsAt <= now ? trial.endsAt : null);
    return ended
      ? { stage: "TRIAL_ENDED", since: ended }
      : { stage: "TRIAL", since: trial.paidAt ?? trial.updatedAt };
  }

  const started = [payment, trial]
    .filter((row) => row !== null)
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())[0];
  if (started)
    return {
      stage: started.status === "PENDING" ? "PAYMENT_STARTED" : "PAYMENT_FAILED",
      since: started.updatedAt,
    };

  // Only results at the level they are applying for count.
  const results = app.attempts.filter(
    (attempt) =>
      attempt.assessment?.levelId === app.levelId &&
      (attempt.status === "PASSED" || attempt.status === "FAILED"),
  );
  const result = results.find((attempt) => attempt.status === "PASSED") ?? results[0];
  if (result)
    return {
      stage: result.status === "PASSED" ? "PASSED_UNPAID" : "FAILED",
      since: result.submittedAt ?? result.createdAt,
    };
  return { stage: "APPLIED", since: app.createdAt };
}
