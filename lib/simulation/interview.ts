import { z } from "zod";

import { AiUnavailableError, generateObject } from "@/lib/ai";
import { groupForTrack } from "@/lib/simulation/profile";
import { buildRoleProfile, hash, type SimCompany } from "@/lib/simulation/role";
import { competenciesFor, inSentence, taskCompetencies } from "@/lib/simulation/tracks";

// The hiring interview for the simulated role: five typed (or spoken)
// answers, marked in one AI call against the company's interview style and
// the track's competencies. A paying learner is never rejected: a low score
// means "hired with a development plan", with feedback, coaching tasks and
// a retry.

export const HIRE_SCORE = 60;
export const MAX_INTERVIEW_ATTEMPTS = 3;
export const ANSWER_LIMIT = 2500;

export type InterviewQuestion = { id: string; text: string; kind: "motivation" | "skill" | "values" | "case"; competencies: string[] };

export type InterviewAttempt = {
  at: string;
  answers: string[];
  score: number;
  questionScores: { score: number; feedback: string }[];
  competencyScores: Record<string, number>;
  strengths: string[];
  improvements: string[];
  coaching: string[];
  outcome: "HIRED" | "HIRED_WITH_PLAN";
  source: "ai" | "rules";
};

export type InterviewRecord = { questions: InterviewQuestion[]; attempts: InterviewAttempt[] };

export function interviewQuestions(company: SimCompany, trackName: string): InterviewQuestion[] {
  const p = company.profile;
  const competencies = competenciesFor(trackName).filter((item) => item.key !== "communication");
  const role = buildRoleProfile(company, trackName);
  // The two skills they'd probe: weighted ones first.
  const weighted = [...competencies].sort((a, b) => (role.competencies.find((c) => c.key === b.key)?.weight ?? 1) - (role.competencies.find((c) => c.key === a.key)?.weight ?? 1));
  const [first, second] = weighted;
  const value = p.values[hash(company.slug + trackName) % Math.max(1, p.values.length)] ?? "ownership";
  const caseText = p.caseQuestions[groupForTrack(trackName)] ?? `Tell us how you'd solve a real problem for ${company.name}'s ${p.customers[0] ?? "customers"}.`;
  const customer = p.customers[0] ?? "customers";
  return [
    { id: "q1", kind: "motivation", competencies: ["communication"], text: `Why ${company.name}, and why the ${role.title.replace(/,.*$/, "")} role? Tell us what you know about what we do for ${customer}.` },
    first && { id: "q2", kind: "skill", competencies: [first.key], text: `${first.name} matters a lot here. Walk us through how you'd approach it on ${p.products[0] ?? "our product"}, with an example from your own work or learning.` },
    second && { id: "q3", kind: "skill", competencies: [second.key], text: `How do you make sure your work meets a high bar for ${inSentence(second.name)}? What do you check before you call it done?` },
    { id: "q4", kind: "values", competencies: ["communication"], text: `We value "${value.split(":")[0]}". Tell us about a time you showed it, and what happened.` },
    { id: "q5", kind: "case", competencies: taskCompetencies(trackName, caseText, caseText, 2).map((item) => item.key), text: caseText },
  ].filter((item): item is InterviewQuestion => Boolean(item));
}

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

/** Per-competency scores (0-100) from per-question scores (0-10). */
export function competencyScoresFrom(questions: InterviewQuestion[], scores: number[]) {
  const totals: Record<string, { sum: number; count: number }> = {};
  questions.forEach((question, index) => {
    for (const key of question.competencies) {
      totals[key] ??= { sum: 0, count: 0 };
      totals[key].sum += (scores[index] ?? 0) * 10;
      totals[key].count++;
    }
  });
  return Object.fromEntries(Object.entries(totals).map(([key, value]) => [key, Math.round(value.sum / value.count)]));
}

export function outcomeFor(score: number): InterviewAttempt["outcome"] {
  return score >= HIRE_SCORE ? "HIRED" : "HIRED_WITH_PLAN";
}

/** Without AI: marks on effort (length and specifics), so interviews always work. */
export function gradeByRules(company: SimCompany, trackName: string, questions: InterviewQuestion[], answers: string[]): InterviewAttempt {
  const vocab = company.profile.vocabulary.map((word) => word.toLowerCase());
  const questionScores = questions.map((_, index) => {
    const answer = answers[index] ?? "";
    const count = words(answer);
    const specific = vocab.filter((word) => answer.toLowerCase().includes(word)).length;
    const score = Math.min(10, (count >= 80 ? 6 : count >= 40 ? 5 : count >= 15 ? 3 : count > 0 ? 1 : 0) + Math.min(2, specific) + (/for example|for instance|i would|first,|then/i.test(answer) ? 2 : 0));
    return {
      score,
      feedback: count < 15 ? "Too short to judge: answer with a specific example and the steps you'd take." : score >= 7 ? "Clear and specific." : `Add specifics: what you'd do first, and how it helps ${company.name}'s customers.`,
    };
  });
  const score = Math.round((questionScores.reduce((sum, item) => sum + item.score, 0) / (questions.length * 10)) * 100);
  return finish(company, trackName, questions, answers, { score, questionScores, strengths: score >= 60 ? ["You gave complete answers to most questions."] : [], improvements: ["Use specific examples: the situation, what you did, and the result.", `Show you know ${company.name}'s customers and products.`], coaching: [] }, "rules");
}

function finish(company: SimCompany, trackName: string, questions: InterviewQuestion[], answers: string[], graded: { score: number; questionScores: { score: number; feedback: string }[]; strengths: string[]; improvements: string[]; coaching: string[] }, source: "ai" | "rules"): InterviewAttempt {
  const score = Math.max(0, Math.min(100, Math.round(graded.score)));
  const competencyScores = competencyScoresFrom(questions, graded.questionScores.map((item) => item.score));
  const names = new Map(competenciesFor(trackName).map((item) => [item.key, item.name]));
  const weakest = Object.entries(competencyScores).sort((a, b) => a[1] - b[1]).slice(0, 3);
  const coaching = graded.coaching.length
    ? graded.coaching
    : weakest.map(([key]) => `Coaching: practise ${inSentence(names.get(key) ?? key)} with one of your first tasks, then explain your approach to your manager in the mailbox.`);
  return {
    at: new Date().toISOString(),
    answers,
    score,
    questionScores: graded.questionScores.map((item) => ({ score: Math.max(0, Math.min(10, Math.round(item.score))), feedback: item.feedback.slice(0, 600) })),
    competencyScores,
    strengths: graded.strengths.slice(0, 3),
    improvements: graded.improvements.slice(0, 3),
    coaching: outcomeFor(score) === "HIRED_WITH_PLAN" ? coaching.slice(0, 3) : [],
    outcome: outcomeFor(score),
    source,
  };
}

const gradeSchema = z.object({
  score: z.number().min(0).max(100),
  questions: z.array(z.object({ score: z.number().min(0).max(10), feedback: z.string() })),
  strengths: z.array(z.string()).max(3),
  improvements: z.array(z.string()).max(3),
  coaching: z.array(z.string()).max(3),
});

export async function gradeInterviewAnswers(company: SimCompany, trackName: string, levelName: string, questions: InterviewQuestion[], answers: string[]): Promise<InterviewAttempt> {
  const p = company.profile;
  const role = buildRoleProfile(company, trackName);
  try {
    const graded = await generateObject({
      task: "simulation interview",
      effort: "low",
      maxTokens: 2500,
      schema: gradeSchema,
      system: [
        `You are a hiring manager at ${company.name} interviewing for "${role.title}" (${levelName} level, an early-career candidate in a training simulation).`,
        `${company.name}: ${p.description}`,
        `How ${company.name} interviews: ${p.interviewStyle} They probe: ${p.interviewProbes.join("; ")}. Values: ${p.values.join("; ")}.`,
        `Competencies for this role, with what the real job expects: ${role.competencies.map((item) => `${item.name} (${item.bar}${item.weight > 1 ? "; weighted higher here" : ""})`).join("; ")}.`,
        "Mark each answer 0-10 against that bar for an entry-level candidate, then an overall 0-100. 60+ means ready to start the job; below 60 means they start with a development plan.",
        `Feedback is specific and kind, in ${company.name}'s plain style, and refers to the answer. Coaching items are concrete practice tasks for the weakest areas (empty if the score is 60+).`,
        "Never mention AI, Sabirole or that this is a simulation.",
      ].join("\n"),
      prompt: questions.map((question, index) => `Q${index + 1} (${question.kind}): ${question.text}\nAnswer: ${(answers[index] ?? "").trim() || "(no answer)"}`).join("\n\n"),
    });
    const questionScores = questions.map((_, index) => graded.questions[index] ?? { score: 0, feedback: "No answer given." });
    return finish(company, trackName, questions, answers, { score: graded.score, questionScores, strengths: graded.strengths, improvements: graded.improvements, coaching: graded.coaching }, "ai");
  } catch (error) {
    if (!(error instanceof AiUnavailableError)) console.error("simulation interview grading failed", error);
    return gradeByRules(company, trackName, questions, answers);
  }
}

export function parseInterview(value: unknown): InterviewRecord | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Partial<InterviewRecord>;
  return Array.isArray(record.questions) && Array.isArray(record.attempts) ? (record as InterviewRecord) : null;
}
