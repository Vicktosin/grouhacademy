import { getPrisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/route-guards";
import { getAcceptanceFee } from "@/lib/internship-levels";
import { closeFinishedTrial, feeAfterTrial, trialCredit, trialStatus, workspaceAccess } from "@/lib/internship-trial";
import { effectiveLearningMode } from "@/lib/learning-mode-rules";

export type InternshipAccessStatus = {
  hasApplication: boolean;
  /** Has the workspace: the fee is paid, or a trial is running. */
  acceptanceFeePaid: boolean;
  assessmentPassed: boolean;
  programName: string | null;
  acceptanceFeeAmount: number | null;
  currency: string | null;
  premiumTier: "NONE" | "TIER_100K" | "TIER_400K";
  /** Paid but hasn't chosen self-paced or cohort yet (/internship/choose). */
  needsLearningModeChoice: boolean;
  /** On a trial (or it has ended): when it ends and what's left to pay. */
  trial?: { status: "active" | "ended"; endsAt: string; balance: number | null } | null;
};

export async function getInternshipAccessStatus(
  userId: string,
): Promise<InternshipAccessStatus> {
  const prisma = getPrisma();

  const application = await prisma.internshipApplication.findFirst({
    where: { studentId: userId },
    include: {
      program: { select: { name: true } },
      payment: { select: { status: true, currency: true } },
      trial: { select: { status: true, endsAt: true, completedAt: true, refundedAt: true } },
      attempts: { where: { status: "PASSED" }, select: { id: true }, take: 1 },
    },
    orderBy: { createdAt: "desc" },
  });

  if (!application) {
    return {
      hasApplication: false,
      acceptanceFeePaid: false,
      assessmentPassed: false,
      programName: null,
      acceptanceFeeAmount: null,
      currency: null,
      premiumTier: "NONE",
      needsLearningModeChoice: false,
    };
  }

  const feePaid = application.payment?.status === "PAID";
  let trial = feePaid ? null : trialStatus(application.trial);
  if (trial === "active" && (await closeFinishedTrial(application))) trial = "ended";
  const acceptanceFeePaid = feePaid || trial === "active";
  // Only the paywall and a trial show it, so it isn't looked up once the fee
  // is paid (this runs on every internship page's shell request).
  const fee = feePaid ? null : await getAcceptanceFee(application.programId, application.levelId);
  const due = fee === null ? null : feeAfterTrial(fee, await trialCredit(userId));
  return {
    hasApplication: true,
    acceptanceFeePaid,
    programName: application.program.name,
    assessmentPassed: application.attempts.length > 0,
    acceptanceFeeAmount: acceptanceFeePaid ? null : due,
    trial: trial && { status: trial, endsAt: application.trial!.endsAt!.toISOString(), balance: due },
    currency: application.payment?.currency ?? "NGN",
    premiumTier: application.premiumTier,
    needsLearningModeChoice:
      acceptanceFeePaid && application.status !== "REMOVED" && effectiveLearningMode(application) === null,
  };
}

/** Whether the intern has paid for Premium (either tier). */
export async function isPremiumIntern(userId: string) {
  const application = await getPrisma().internshipApplication.findFirst({
    where: { studentId: userId },
    orderBy: { createdAt: "desc" },
    select: { premiumTier: true },
  });
  return Boolean(application && application.premiumTier !== "NONE");
}

export async function hasInternshipWorkspaceAccess(
  userId: string,
): Promise<boolean> {
  const applications = await getPrisma().internshipApplication.findMany({
    where: {
      studentId: userId,
      // An intern an admin removed has no workspace until restored.
      status: { not: "REMOVED" },
      AND: [workspaceAccess()],
    },
    select: { id: true, studentId: true, payment: { select: { status: true } } },
  });
  if (applications.some((application) => application.payment?.status === "PAID")) return true;
  // On a trial: it closes as soon as its weeks' tasks are done.
  for (const application of applications) if (!(await closeFinishedTrial(application))) return true;
  return false;
}

/**
 * Where someone without the workspace belongs (removed, choosing an optional
 * assessment, or yet to apply), or null for an
 * intern with access. The dashboard's pages are files served as they are,
 * so this decides on their behalf: in the shell request (the browser then
 * redirects) and in the dashboard's few server-rendered pages.
 */
export async function internshipWorkspaceRedirect(userId: string): Promise<string | null> {
  if (await hasInternshipWorkspaceAccess(userId)) return null;
  const prisma = getPrisma();
  const removed = await prisma.internshipApplication.count({
    where: { studentId: userId, status: "REMOVED" },
  });
  if (removed) return "/internship/removed";
  const application = await prisma.internshipApplication.findFirst({
    where: { studentId: userId },
    include: {
      // Only attempts at the application's current level: an applicant
      // who moved to a lower level hasn't sat that level's exam yet.
      trial: { select: { status: true, endsAt: true, completedAt: true, refundedAt: true } },
      attempts: {
        where: { status: { in: ["PASSED", "FAILED", "IN_PROGRESS"] } },
        select: { status: true, assessment: { select: { levelId: true } } },
        orderBy: { createdAt: "desc" },
      },
    },
    orderBy: { createdAt: "desc" },
  });
  // Their trial is over: the payment page says so and takes the balance.
  if (trialStatus(application?.trial)) return "/internship/payment";
  const currentAttempt = application?.attempts.find(
    (attempt) => attempt.assessment?.levelId === application.levelId,
  );
  if (currentAttempt && currentAttempt.status !== "IN_PROGRESS")
    return "/internship/results";
  return application?.onboardingAnswers
    ? "/internship/onboarding/assessment-choice"
    : application
      ? "/internship/onboarding"
      : "/internship/onboarding";
}

/**
 * For the internship workspace's APIs: the signed-in intern's id, or the
 * response to send instead (not signed in, or no workspace access). The
 * same rule as the dashboard, so an API answers exactly the people who can
 * open the pages that use it.
 */
export async function requireInternshipWorkspace(): Promise<{ userId: string } | { response: Response }> {
  const userId = await getCurrentUserId();
  if (!userId) {
    return { response: Response.json({ error: "Authentication required." }, { status: 401 }) };
  }
  if (!(await hasInternshipWorkspaceAccess(userId))) {
    return {
      response: Response.json({ error: "This is only for interns with access to the internship workspace." }, { status: 403 }),
    };
  }
  return { userId };
}
