import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/route-guards";
import { getPrisma } from "@/lib/prisma";
import { getAcceptanceFee, getOpenLevels } from "@/lib/internship-levels";
import { TRIAL, canStartTrial, feeAfterTrial, trialCredit, trialStatus } from "@/lib/internship-trial";

export async function GET() {
  const userId = await getCurrentUserId();
  if (!userId) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
    );
  }

  const prisma = getPrisma();

  try {
    const application = await prisma.internshipApplication.findFirst({
      where: { studentId: userId },
      include: { program: true, payment: true, level: true, trial: true },
      orderBy: { createdAt: "desc" },
    });
    if (!application) {
      return NextResponse.json(
        { error: "No application found." },
        { status: 404 },
      );
    }

    // What's left to pay (a trial's price counts towards the fee), and the
    // trial: one they can start, or the one they're on or have finished.
    const feePaid = application.payment?.status === "PAID";
    const levelFee = (await getAcceptanceFee(application.programId, application.levelId)) ?? 0;
    const status = feePaid ? null : trialStatus(application.trial);
    const payment = {
      acceptanceFee: feePaid ? levelFee : feeAfterTrial(levelFee, await trialCredit(userId)),
      acceptanceFeePaid: feePaid,
      trialOffer: !feePaid && (await canStartTrial(application, levelFee)) ? TRIAL : null,
      trial: status && {
        status,
        endsAt: application.trial!.endsAt,
        finishedTasks: Boolean(application.trial!.completedAt),
        paid: application.trial!.amount,
        weeks: TRIAL.weeks,
      },
    };

    // An application can move to another level before it's paid, so only
    // attempts at its current level count.
    const atThisLevel = {
      applicationId: application.id,
      assessment: { is: { levelId: application.levelId } },
    };
    const passedAttempt = await prisma.assessmentAttempt.findFirst({
      where: { ...atThisLevel, status: "PASSED" },
      orderBy: { createdAt: "desc" },
    });

    const attempt =
      passedAttempt ??
      (await prisma.assessmentAttempt.findFirst({
        where: { ...atThisLevel, status: "FAILED" },
        orderBy: { createdAt: "desc" },
      }));

    if (!attempt) {
      return NextResponse.json({
        programName: application.program.name,
        levelName: application.level.name,
        lowerLevels: [],
        assessmentTaken: false,
        scorePercent: null,
        score: null,
        totalQuestions: null,
        passed: false,
        ...payment,
        answerReview: [],
      });
    }

    if (!attempt.assessmentId) {
      return NextResponse.json(
        { error: "Assessment questions are unavailable for this result." },
        { status: 500 },
      );
    }

    const [questions, answers] = await Promise.all([
      prisma.assessmentQuestion.findMany({
        where: { assessmentId: attempt.assessmentId },
        orderBy: { order: "asc" },
        include: {
          options: {
            select: { id: true, optionText: true, isCorrect: true },
            orderBy: { order: "asc" },
          },
        },
      }),
      prisma.assessmentAnswer.findMany({
        where: { attemptId: attempt.id, section: "objective" },
        select: { questionId: true, answer: true },
      }),
    ]);

    const answersByQuestionId = new Map(
      answers.map((answer) => [answer.questionId, answer.answer]),
    );
    const answerReview = questions.map((question) => {
      const selectedOptionId = answersByQuestionId.get(question.id) ?? null;
      const selectedOption =
        question.options.find((option) => option.id === selectedOptionId) ??
        null;
      const correctOption =
        question.options.find((option) => option.isCorrect) ?? null;

      return {
        questionId: question.id,
        question: question.prompt,
        selectedAnswer: selectedOption?.optionText ?? "Not answered",
        correctAnswer: correctOption?.optionText ?? "Not available",
        isCorrect: Boolean(selectedOption?.isCorrect),
      };
    });

    // After a fail, applicants may switch to a lower level that's open.
    const lowerLevels = passedAttempt
      ? []
      : (
          (await getOpenLevels([application.programId])).get(
            application.programId,
          ) ?? []
        )
          .filter((level) => level.rank < application.level.rank)
          .map(({ id, name, acceptanceFee }) => ({ id, name, acceptanceFee }));

    return NextResponse.json({
      programName: application.program.name,
      levelName: application.level.name,
      lowerLevels,
      assessmentTaken: true,
      scorePercent: attempt.scorePercent,
      score: attempt.score,
      totalQuestions: attempt.totalQuestions,
      passed: Boolean(passedAttempt),
      ...payment,
      answerReview,
    });
  } catch (error) {
    console.error("Failed to load assessment result:", error);
    return NextResponse.json(
      { error: "Unable to load your result." },
      { status: 500 },
    );
  }
}
