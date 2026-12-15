import { castFor } from "@/lib/office-life/story";
import { groupForTrack, simDomain, type CompanyProfile } from "@/lib/simulation/profile";
import { competenciesFor, inSentence, taskCompetencies, trackFamily, type Competency, type TrackFamily } from "@/lib/simulation/tracks";

// Role profiles (company x track), personas and task briefs. Pure functions:
// everything comes from the company profile and the track's competencies,
// so ten companies x nine tracks needs no hand-written curricula.

export type SimCompany = { slug: string; name: string; region: string; sector: string; tagline: string; accentColor: string; profile: CompanyProfile };

/** Small, stable hash: the same task always gets the same scenario. */
export function hash(text: string) {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  return value >>> 0;
}
const pick = <T,>(items: readonly T[], seed: string): T | undefined => (items.length ? items[hash(seed) % items.length] : undefined);

const ROLE_NOUN: Record<TrackFamily, string> = {
  frontend: "Frontend Developer",
  backend: "Backend Engineer",
  wordpress: "WordPress Developer",
  marketing: "Marketing",
  content: "AI Content Creator",
  automation: "Automation Specialist",
  assistant: "Virtual Assistant",
  security: "Cybersecurity Analyst",
  general: "Associate",
};

function roleNoun(trackName: string) {
  const family = trackFamily(trackName);
  // "Digital Marketing Intern", "Social Media Marketing Intern".
  return family === "marketing" ? trackName.replace(/\s+/g, " ").trim() : ROLE_NOUN[family];
}

function seniority(levelRank?: number) {
  if (!levelRank || levelRank <= 2) return "Intern";
  if (levelRank === 3) return "Junior";
  if (levelRank === 4) return "Associate";
  return "Professional";
}

export function roleTitle(company: Pick<SimCompany, "name">, trackName: string, levelRank?: number) {
  const level = seniority(levelRank);
  const noun = roleNoun(trackName);
  return level === "Intern" ? `${noun} Intern, ${company.name}` : `${level} ${noun}, ${company.name}`;
}

export type RoleCompetency = { key: string; name: string; bar: string; companyBar: string; weight: number };

export type RoleProfile = {
  title: string;
  team: string;
  summary: string;
  weekly: string[];
  tools: string[];
  competencies: RoleCompetency[];
  sampleTasks: string[];
  sampleWeek: { day: string; item: string }[];
  interviewFormat: string;
  readinessBar: string;
};

export type RoleOverrides = Partial<Pick<RoleProfile, "summary" | "weekly" | "tools" | "sampleTasks" | "readinessBar" | "team">> & {
  /** Extra or replaced weights by competency key. */
  weights?: Record<string, number>;
};

/** How much a competency counts at this company: 1, or 1.5 when it's one they hire for. */
export function competencyWeight(competency: Competency, profile: CompanyProfile) {
  return competency.tags.some((tag) => (profile.emphasis as string[]).includes(tag)) ? 1.5 : 1;
}

const TEAM_HINTS: Record<TrackFamily, RegExp> = {
  frontend: /experience|design|product|engineering/i,
  backend: /engineering|platform|payout|payments/i,
  wordpress: /experience|marketing|engineering|tech/i,
  marketing: /marketing|growth/i,
  content: /marketing|growth|content|creator/i,
  automation: /operations|data|engineering|success/i,
  assistant: /support|customer|success|operations|experience/i,
  security: /risk|security|fraud|integrity|compliance/i,
  general: /./,
};

export function buildRoleProfile(company: SimCompany, trackName: string, levelRank?: number, overrides?: RoleOverrides | null): RoleProfile {
  const p = company.profile;
  const family = trackFamily(trackName);
  const group = groupForTrack(trackName);
  const scenarios = p.scenarios[group] ?? [];
  const team = overrides?.team ?? p.teams.find((name) => TEAM_HINTS[family].test(name)) ?? p.teams[0] ?? "the team";
  const competencies = competenciesFor(trackName).map((competency, index): RoleCompetency => ({
    key: competency.key,
    name: competency.name,
    bar: competency.bar,
    companyBar: `${competency.bar} At ${company.name}, that's judged on work for ${p.customers[index % Math.max(1, p.customers.length)] ?? "customers"}.`,
    weight: overrides?.weights?.[competency.key] ?? competencyWeight(competency, p),
  }));
  const tools = overrides?.tools ?? p.tools[group] ?? [];
  const weekly = overrides?.weekly ?? [
    `Take briefs from your manager in ${team} and turn them into finished work.`,
    ...scenarios.slice(0, 2).map((scenario) => `Work on problems like: ${scenario.charAt(0).toLowerCase()}${scenario.slice(1)}`),
    `Post a daily standup, flag blockers early, and close the loop with ${p.customers[0] ?? "customers"} and colleagues.`,
    "Revise your work from review feedback until it meets the bar.",
  ];
  const sampleTasks = overrides?.sampleTasks ?? scenarios.slice(0, 3).map((scenario) => `Fix it: ${scenario}`);
  return {
    title: roleTitle(company, trackName, levelRank),
    team,
    summary: overrides?.summary ?? `${company.name} is ${p.description.charAt(0).toLowerCase()}${p.description.slice(1)} As ${/^[aeiou]/i.test(roleNoun(trackName)) ? "an" : "a"} ${roleNoun(trackName).toLowerCase()} in ${team}, you'll do the work this role really does, for the ${p.customers.slice(0, 2).join(" and ")} the company serves.`,
    weekly,
    tools,
    competencies,
    sampleTasks,
    sampleWeek: [
      { day: "Mon", item: `Standup, then a brief from your manager: ${scenarios[0] ?? "a customer problem to solve"}` },
      { day: "Tue", item: `Build it with ${tools.slice(0, 2).join(" and ") || "the team's tools"}.` },
      { day: "Wed", item: "Submit for review and answer your manager's questions in the mailbox." },
      { day: "Thu", item: `An incident lands: ${p.incidents[0]?.title ?? "something breaks"}. Triage and communicate.` },
      { day: "Fri", item: "Revise from feedback, post your update and see your competency scores move." },
    ],
    interviewFormat: `${p.interviewStyle} Five questions: why ${company.name}, two on your skills, one on the values they hire for, and one real case from their work.`,
    readinessBar: overrides?.readinessBar ?? `Ready to apply when your weighted average is 75+ with evidence in every competency, especially ${competencies.filter((item) => item.weight > 1).map((item) => inSentence(item.name)).slice(0, 3).join(", ") || "the core skills"}.`,
  };
}

// ---------------------------------------------------------------- personas

export type Persona = { name: string; role: string; email: string };
export type Personas = { manager: Persona; hr: Persona; it: Persona; buddy: Persona };

const FIRST = ["Adaeze", "Tunde", "Chiamaka", "Ibrahim", "Funmi", "Emeka", "Halima", "Segun", "Ngozi", "Yusuf", "Bisola", "Kelechi", "Amaka", "Dapo", "Zainab", "Obinna", "Temi", "Musa", "Ifeoma", "Kunle"];
const LAST = ["Okafor", "Bello", "Adeyemi", "Nwosu", "Ibekwe", "Lawal", "Eze", "Ogunleye", "Danjuma", "Okonkwo", "Balogun", "Uche", "Abubakar", "Afolabi", "Nnamdi", "Olatunji"];

const address = (name: string, slug: string) => `${name.toLowerCase().replace(/[^a-z ]/g, "").trim().replace(/\s+/g, ".")}@${simDomain(slug)}`;

/**
 * The learner's colleagues: fictional people, never real staff. The manager
 * is the same person as their Office Life manager for the track.
 */
export function personasFor(company: Pick<SimCompany, "slug" | "name">, trackName: string, team: string, seed: string): Personas {
  const cast = castFor(trackName);
  const person = (role: string, salt: string, avoid: string[]): Persona => {
    let i = hash(`${seed}:${salt}`);
    let name = "";
    for (let tries = 0; tries < 10; tries++, i++) {
      name = `${FIRST[i % FIRST.length]} ${LAST[Math.floor(i / 32) % LAST.length]}`;
      if (!avoid.some((taken) => taken.split(" ")[0] === name.split(" ")[0])) break;
    }
    return { name, role, email: address(name, company.slug) };
  };
  const managerName = cast.manager.name;
  const manager = { name: managerName, role: `${team} Manager`, email: address(managerName, company.slug) };
  const hr = person("People Partner, HR", "hr", [managerName]);
  const it = person("IT Support", "it", [managerName, hr.name]);
  const buddy = person(`${team}, your work buddy`, "buddy", [managerName, hr.name, it.name]);
  return { manager, hr, it, buddy };
}

/** A staff ID for the learner's card: SR-PAY-48213. */
export function staffIdFor(slug: string, seed: string, attempt = 0) {
  return `SR-${slug.replace(/[^a-z]/gi, "").slice(0, 3).toUpperCase()}-${String(10000 + (hash(`${seed}:${attempt}`) % 90000))}`;
}

/** The learner's simulated work email, on Sabirole's simulation domain. */
export function simEmailFor(fullName: string, slug: string, attempt = 0) {
  const base = fullName.toLowerCase().normalize("NFKD").replace(/[^a-z ]/g, "").trim().split(/\s+/).slice(0, 2).join(".") || "intern";
  return `${base}${attempt ? attempt + 1 : ""}@${simDomain(slug)}`;
}

// ---------------------------------------------------------------- briefs

export type TaskBrief = {
  from: { name: string; role: string };
  businessProblem: string;
  customer: string;
  constraints: string[];
  deliverable: string[];
  competencies: { key: string; name: string; weight: number }[];
  priority: "High" | "Medium" | "Normal";
  deadlineLabel: string;
};

export type BriefTask = { id: string; title: string; description?: string | null; dueDate?: Date | string | null; curriculumKey?: string | null; capstone?: boolean };

/** Lagos workdays from now until the due date (at least 1). */
export function workdaysUntil(due: Date, now = new Date()) {
  let days = 0;
  const cursor = new Date(now);
  while (cursor < due && days < 60) {
    cursor.setDate(cursor.getDate() + 1);
    const day = cursor.getDay();
    if (day !== 0 && day !== 6) days++;
  }
  return Math.max(1, days);
}

const REGULATED = /bank|payment|financ/i;

/**
 * Frames a task as work for the company. The task itself is unchanged: the
 * brief only adds why it matters, for whom, and what done looks like.
 */
export function buildTaskBrief(company: SimCompany, trackName: string, personas: Personas, task: BriefTask, now = new Date()): TaskBrief {
  const p = company.profile;
  const group = groupForTrack(trackName);
  const override = task.curriculumKey ? p.taskOverrides?.[task.curriculumKey] : undefined;
  const businessProblem = override?.businessProblem ?? pick(p.scenarios[group] ?? [], task.id) ?? `${company.name}'s ${p.customers[0] ?? "customers"} need this done well.`;
  const customer = override?.customer ?? pick(p.customers, `${task.id}:customer`) ?? "customers";
  const role = buildRoleProfile(company, trackName);
  const weights = new Map(role.competencies.map((item) => [item.key, item.weight]));
  const competencies = taskCompetencies(trackName, task.title, task.description).map((item) => ({ key: item.key, name: item.name, weight: weights.get(item.key) ?? 1 }));
  const due = task.dueDate ? new Date(task.dueDate) : null;
  // Self-paced tasks are due a year out: give a working pace instead.
  const deadlineLabel = due && due.getTime() - now.getTime() < 21 * 86400000
    ? `${workdaysUntil(due, now)} workday${workdaysUntil(due, now) === 1 ? "" : "s"}`
    : `${2 + (hash(task.id) % 3)} workdays (your pace)`;
  const tools = (p.tools[group] ?? []).slice(0, 3);
  const emphasis = competencies.filter((item) => item.weight > 1).map((item) => inSentence(item.name));
  const metric = pick(p.metrics, `${task.id}:metric`);
  const vocab = p.vocabulary.slice(0, 3).join(", ");
  const constraints = [
    `Deadline: ${deadlineLabel}.`,
    tools.length ? `Tools: ${tools.join(", ")}.` : null,
    `Quality bar: ${emphasis.length ? `${company.name} weighs ${emphasis.join(" and ")} most` : "clear, finished, checked work"}.`,
    REGULATED.test(company.sector) ? "Treat customer and money data as confidential: no real names, card or account numbers in your work." : `Use ${company.name}'s language (${vocab}) and keep it plain and friendly.`,
  ].filter((item): item is string => Boolean(item));
  const deliverable = [
    override?.deliverable ?? "Everything the task below asks you to submit.",
    `A short note to ${personas.manager.name.split(" ")[0]}: what you did for ${customer}, and how it moves ${metric ?? "the numbers we watch"}.`,
    ...competencies.slice(0, 2).map((item) => `Shows ${inSentence(item.name)} to ${company.name}'s bar.`),
  ];
  const priority = task.capstone || /capstone|final|milestone/i.test(task.title) ? "High" : (["Medium", "Normal", "Normal"] as const)[hash(`${task.id}:p`) % 3];
  return {
    from: { name: personas.manager.name, role: personas.manager.role },
    businessProblem,
    customer,
    constraints,
    deliverable,
    competencies,
    priority,
    deadlineLabel,
  };
}

/** A plain-text version of the brief, for AI grading prompts and mail. */
export function briefText(company: Pick<SimCompany, "name">, brief: TaskBrief) {
  return [
    `Company: ${company.name}`,
    `From: ${brief.from.name}, ${brief.from.role}`,
    `Business problem: ${brief.businessProblem}`,
    `Customer: ${brief.customer}`,
    `Constraints: ${brief.constraints.join(" ")}`,
    `Done means: ${brief.deliverable.join(" ")}`,
    `Competencies graded: ${brief.competencies.map((item) => `${item.name}${item.weight > 1 ? " (weighted)" : ""}`).join(", ")}`,
  ].join("\n");
}
