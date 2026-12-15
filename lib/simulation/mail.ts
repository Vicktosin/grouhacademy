import { z } from "zod";

import { AiUnavailableError, generateObject } from "@/lib/ai";
import type { Incident } from "@/lib/simulation/profile";
import type { InterviewAttempt } from "@/lib/simulation/interview";
import type { Persona, Personas, RoleProfile, SimCompany, TaskBrief } from "@/lib/simulation/role";
import { inSentence } from "@/lib/simulation/tracks";

// The simulated mailbox's messages. Each has a templateKey, so a trigger can
// run any number of times and the learner gets each message once. Mail never
// leaves Sabirole: senders and the learner are all on *.sim.sabirole.com.

export type MailDraft = {
  templateKey: string;
  from: Persona;
  subject: string;
  body: string;
  taskId?: string;
  replyExpected?: boolean;
};

const first = (persona: Persona) => persona.name.split(" ")[0];
const sign = (persona: Persona, company: SimCompany) => `\n\n${persona.name}\n${persona.role}, ${company.name}`;

export function applicationMails(company: SimCompany, role: RoleProfile, personas: Personas, you: string): MailDraft[] {
  return [
    {
      templateKey: "application:received",
      from: personas.hr,
      subject: `We received your application: ${role.title}`,
      body: `Hi ${you},\n\nThanks for applying for ${role.title}. We've read your application and we'd like to meet you.${sign(personas.hr, company)}`,
    },
    {
      templateKey: "interview:invite",
      from: personas.hr,
      subject: `Interview invitation: ${role.title}`,
      body: `Hi ${you},\n\nYou're invited to interview with ${first(personas.manager)} from ${role.team}. ${role.interviewFormat}\n\nTake your time and use real examples. Join it from My Office whenever you're ready.${sign(personas.hr, company)}`,
    },
  ];
}

export function hiringMails(company: SimCompany, role: RoleProfile, personas: Personas, you: string, staffId: string, simEmail: string, attempt: InterviewAttempt): MailDraft[] {
  const p = company.profile;
  const mails: MailDraft[] = [
    {
      templateKey: "offer",
      from: personas.hr,
      subject: `Your offer: ${role.title}`,
      body: `Dear ${you},\n\nWe're delighted to offer you the role of ${role.title} in ${role.team}. Your manager will be ${personas.manager.name}.\n\nYour staff ID is ${staffId} and your work email is ${simEmail}.${attempt.outcome === "HIRED_WITH_PLAN" ? "\n\nYou'll start with a short development plan your manager will share with you, so you build confidence in the areas we discussed." : ""}\n\nWelcome aboard.${sign(personas.hr, company)}`,
    },
    {
      templateKey: "welcome:hr",
      from: personas.hr,
      subject: `Welcome to ${company.name}: your handbook`,
      body: `Hi ${you},\n\nWelcome! A few things about how we work:\n\n${p.values.map((value) => `• ${value}`).join("\n")}\n\n${p.workStyle}\n\nEvery day, post a short standup on your board: what you did, what you're doing, and anything blocking you.${sign(personas.hr, company)}`,
    },
    {
      templateKey: "welcome:manager",
      from: personas.manager,
      subject: "Your first week",
      replyExpected: true,
      body: `Hi ${you},\n\nGreat to have you in ${role.team}. This week:\n\n${role.weekly.slice(0, 3).map((item) => `• ${item}`).join("\n")}\n\nYour tasks are on the board, each with a brief from me. The bar here: ${role.competencies.filter((item) => item.weight > 1).map((item) => inSentence(item.name)).join(", ") || "clear, finished work"}.\n\nReply and tell me two things you want to get better at while you're here.${sign(personas.manager, company)}`,
    },
    {
      templateKey: "welcome:it",
      from: personas.it,
      subject: "Your setup checklist",
      body: `Hi ${you},\n\nYour accounts are ready. Your work email is ${simEmail}. Tools for your role:\n\n${role.tools.map((tool) => `☐ ${tool}`).join("\n") || "☐ The Practice Lab"}\n\nYou'll do your hands-on work in the Practice Lab. Shout if anything doesn't work.${sign(personas.it, company)}`,
    },
    {
      templateKey: "welcome:buddy",
      from: personas.buddy,
      subject: "Hey, I'm your work buddy",
      body: `Hi ${you}!\n\nI'm ${first(personas.buddy)}, I've been here a while. Tip from me: ${p.vocabulary.slice(0, 3).join(", ")}: you'll hear these words every day. Ask me anything, no question is too small.${sign(personas.buddy, company)}`,
    },
  ];
  if (attempt.outcome === "HIRED_WITH_PLAN") {
    mails.push({
      templateKey: "development-plan",
      from: personas.manager,
      subject: "Your development plan",
      body: `Hi ${you},\n\nFrom your interview, here's what we'll work on first:\n\n${[...attempt.improvements, ...attempt.coaching].slice(0, 5).map((item) => `• ${item}`).join("\n")}\n\nI'll check in on these as you work. Your work and learning carry on as normal.${sign(personas.manager, company)}`,
    });
  }
  return mails;
}

export function taskAssignedMail(company: SimCompany, personas: Personas, you: string, task: { id: string; title: string }, brief: TaskBrief): MailDraft {
  return {
    templateKey: `task:${task.id}:assigned`,
    from: personas.manager,
    taskId: task.id,
    subject: `${brief.priority === "High" ? "[High] " : ""}New task: ${task.title}`,
    body: `Hi ${you},\n\n${brief.businessProblem}\n\nThis affects ${brief.customer}. ${brief.constraints[0] ?? ""}\n\nDone means:\n${brief.deliverable.map((item) => `• ${item}`).join("\n")}\n\nThe full brief is on the task. Any questions, reply here.${sign(personas.manager, company)}`,
  };
}

export function taskFeedbackMail(company: SimCompany, personas: Personas, you: string, task: { id: string; title: string; status: string; submittedAt: string | null; feedback: string | null; scoreLabel: string }): MailDraft {
  const revise = task.status === "Changes requested";
  return {
    templateKey: `task:${task.id}:${revise ? "revise" : "passed"}:${task.submittedAt ?? ""}`,
    from: personas.manager,
    taskId: task.id,
    subject: `${revise ? "Revision needed" : "Approved"}: ${task.title}`,
    body: `Hi ${you},\n\n${revise ? `Thanks for this. It isn't at ${company.name}'s bar yet, so please revise and resubmit.` : `Approved: this meets ${company.name}'s bar. ${task.scoreLabel ? `Score: ${task.scoreLabel}.` : ""}`}\n\n${task.feedback?.trim() ? `Review notes:\n${task.feedback.trim()}` : "No extra notes."}${sign(personas.manager, company)}`,
  };
}

export function incidentMail(company: SimCompany, personas: Personas, you: string, incident: Incident, levelKey: string): MailDraft {
  return {
    templateKey: `incident:${levelKey}`,
    from: personas.manager,
    replyExpected: true,
    subject: `[Urgent] ${incident.title}`,
    body: `${you},\n\n${incident.body}\n\nReply with: what you think is happening, what you'll do in the next hour within your role, and the update you'd send to the people affected.${sign(personas.manager, company)}`,
  };
}

export function levelCompleteMails(company: SimCompany, personas: Personas, you: string, levelKey: string, readinessSummary: string): MailDraft[] {
  return [
    {
      templateKey: `level:${levelKey}:review`,
      from: personas.hr,
      subject: "Your performance review",
      body: `Hi ${you},\n\nYou've completed this level. Here's where your competencies stand:\n\n${readinessSummary}\n\nYour full readiness report is in My Office.${sign(personas.hr, company)}`,
    },
    {
      templateKey: `level:${levelKey}:complete`,
      from: personas.manager,
      subject: "Well done on this level",
      body: `${you}, well done. You worked the way we work here, and you have the evidence to show for it. Keep going.${sign(personas.manager, company)}`,
    },
  ];
}

// ---------------------------------------------------------------- standups

const blockerSchema = z.object({ reply: z.string() });

/** The manager's answer to a blocker in the standup: one short, practical reply. */
export async function blockerReply(company: SimCompany, manager: Persona, you: string, standup: { today: string; blockers: string }): Promise<string> {
  const fallback = `Thanks for flagging this, ${you}. Write down what you've tried so far, then try the smallest next step you can. If you're still stuck by end of day, put it in the task's submission notes and I'll look at it in review.\n\n${manager.name}`;
  try {
    const answer = await generateObject({
      task: "simulation blocker",
      effort: "low",
      maxTokens: 500,
      schema: blockerSchema,
      system: `You are ${manager.name}, ${manager.role} at ${company.name}. ${company.profile.workStyle} A new team member raised a blocker in standup. Reply in under 90 words: unblock them with one or two concrete next steps (don't do the work for them), in ${company.name}'s plain style, signed with your first name. Never mention AI, Sabirole or that this is a simulation.`,
      prompt: `Today they plan to: ${standup.today}\nBlocker: ${standup.blockers}`,
    });
    return answer.reply.slice(0, 1500) || fallback;
  } catch (error) {
    if (!(error instanceof AiUnavailableError)) console.error("simulation blocker reply failed", error);
    return fallback;
  }
}

// ---------------------------------------------------------------- replies

export const REPLY_LIMIT = 3000;
/** Graded replies per thread; after that, replies are acknowledged only (cost guard). */
export const GRADED_REPLIES_PER_THREAD = 2;

const replySchema = z.object({
  score: z.number().min(0).max(100),
  strengths: z.array(z.string()).max(2),
  improvements: z.array(z.string()).max(2),
  reply: z.string(),
});

export type ReplyGrade = { score: number; strengths: string[]; improvements: string[]; reply: string; source: "ai" | "rules" };

export function gradeReplyByRules(company: SimCompany, from: Persona, body: string): ReplyGrade {
  const count = body.trim().split(/\s+/).filter(Boolean).length;
  const score = count >= 80 ? 75 : count >= 40 ? 65 : count >= 15 ? 50 : 30;
  return {
    score,
    strengths: count >= 40 ? ["A complete reply."] : [],
    improvements: count < 40 ? ["Give more detail: what you'll do, by when, and who you'll update."] : ["Keep it this clear, and end with a next step and a time."],
    reply: `Thanks, noted. ${count < 40 ? "Can you add a bit more detail on your next steps?" : "Keep me posted."}\n\n${from.name}\n${from.role}, ${company.name}`,
    source: "rules",
  };
}

/** Marks a learner's reply as workplace communication, and writes the colleague's answer. */
export async function gradeReply(company: SimCompany, from: Persona, original: { subject: string; body: string }, body: string, you: string): Promise<ReplyGrade> {
  try {
    const graded = await generateObject({
      task: "simulation mail reply",
      effort: "low",
      maxTokens: 900,
      schema: replySchema,
      system: [
        `You are ${from.name}, ${from.role} at ${company.name}. ${company.profile.workStyle}`,
        `Values: ${company.profile.values.join("; ")}.`,
        "An early-career colleague replied to your email. Mark the reply 0-100 as workplace communication for this company: clear, specific, owns next steps, right tone for the reader. 75+ is what you'd expect from a strong new hire.",
        `Then write your short in-character reply to ${you} (under 120 words), signed with your name and role. Never mention AI, Sabirole or that this is a simulation.`,
      ].join("\n"),
      prompt: `Your email (subject: ${original.subject}):\n${original.body.slice(0, 2500)}\n\n${you}'s reply:\n${body}`,
    });
    return { score: Math.round(graded.score), strengths: graded.strengths, improvements: graded.improvements, reply: graded.reply.slice(0, 2000), source: "ai" };
  } catch (error) {
    if (!(error instanceof AiUnavailableError)) console.error("simulation reply grading failed", error);
    return gradeReplyByRules(company, from, body);
  }
}
