import type { OfficeLifeContent } from "@/lib/office-life/content";
import type { PersonId, Step } from "@/lib/office-life/story";
import { CURRICULUM } from "@/lib/curriculum";
import { simDomain } from "@/lib/simulation/profile";
import { SIMULATION_DELIVERABLES, SIMULATION_WORK, stakeholderName, stakeholderRole, type Level } from "@/data/simulation-clients";

// Office Life for Company Simulation uses public product context from the
// selected company. Team labels and people are fictional simulation details,
// not claims about the company's internal organization.

type Swap = [from: string | RegExp, to: string];

/** Every swap happens once: a new value that contains an old one ("the kit" -> "the kit for X") is never swapped again. */
function swapText(text: string, swaps: Swap[]) {
  const token = (index: number) => `\u0000${index}\u0000`;
  const marked = swaps.reduce<string>(
    (current, [from], index) => (typeof from === "string" ? (from ? current.replaceAll(from, token(index)) : current) : current.replace(from, token(index))),
    text,
  );
  return marked.replace(/\u0000(\d+)\u0000/g, (_, index: string) => swaps[Number(index)][1]);
}

function replaceDeep<T>(value: T, swaps: Swap[]): T {
  if (typeof value === "string") return swapText(value, swaps) as T;
  if (Array.isArray(value)) return value.map((item) => replaceDeep(item, swaps)) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, replaceDeep(item, swaps)])) as T;
  return value;
}

function mapStringsDeep<T>(value: T, map: (text: string) => string): T {
  if (typeof value === "string") return map(value) as T;
  if (Array.isArray(value)) return value.map((item) => mapStringsDeep(item, map)) as T;
  if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mapStringsDeep(item, map)])) as T;
  return value;
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A first name on its own (Kemi, not Kemisola). */
const word = (text: string) => new RegExp(`\\b${escape(text)}\\b`, "g");
const firstName = (name: string) => name.replace(/^Dr /, "").split(/\s+/)[0] ?? name;
/** Someone other than the client has this first name. */
const shared = (content: OfficeLifeContent, first: string) =>
  (["ceo", "manager", "supporter", "challenger"] as const).some((id) => firstName(content.cast[id].name) === first);
const withoutArticle = (text: string) => text.replace(/^(an?|the) /i, "");

/** Steps of the hiring story (the Beginner's first workday) and any interview. */
const HIRING = new Set(["w1-opening", "w1-application", "w1-invitation", "w1-confirm", "w1-interview", "w1-offer", "w1-accept"]);
const isHiring = (step: Step) => HIRING.has(step.id) || (step.kind === "meeting" && step.meetingType === "interview");

/** The company's own colleague recruits and interviews, not the client. */
function hiredByColleague(content: OfficeLifeContent): OfficeLifeContent {
  const client = content.cast.client;
  const colleague = content.cast.supporter;
  const swaps: Swap[] = [
    // The client's business keeps its name here ("Mama Ngozi's Kitchen"); it's replaced next, whole.
    [content.clientCompany, content.clientCompany],
    [content.clientBusiness, content.clientBusiness],
    [client.email, colleague.email],
    [client.name, colleague.name],
    [word(firstName(client.name)), firstName(colleague.name)],
  ];
  const id = (person: PersonId): PersonId => (person === "client" ? "supporter" : person);
  const step = (item: Step): Step => {
    if (!isHiring(item)) return item;
    const swapped = replaceDeep(item, swaps);
    switch (swapped.kind) {
      case "inbox":
        return { ...swapped, from: id(swapped.from) };
      case "email":
        return { ...swapped, to: [...new Set(swapped.to.map(id))], cc: [...new Set(swapped.cc.map(id))] };
      case "meeting":
        return {
          ...swapped,
          participants: [...new Set(swapped.participants.map(id))],
          lines: swapped.lines.map((line) => ("speaker" in line ? { ...line, speaker: id(line.speaker) } : line)),
        };
      default:
        return swapped;
    }
  };
  return { ...content, workdays: content.workdays.map((workday) => ({ ...workday, steps: workday.steps.map(step) })) };
}

/** Inside the company the people asking are stakeholders, not clients (the "Client Support" team keeps its name). */
const STAKEHOLDER: Swap[] = [
  [/Understanding the client/g, "Understanding the brief"],
  [/\bclients\b/g, "stakeholders"],
  [/\bClients\b/g, "Stakeholders"],
  [/\bclient\b/g, "stakeholder"],
  [/\bClient\b(?! Support)/g, "Stakeholder"],
];

/** Only the words people read: never ids, people or kinds ("client" is also a person's id). */
const TEXT_FIELDS = new Set(["title", "summary", "subject", "body", "task", "agenda", "rubric", "text", "you", "fields"]);

function asStakeholder(content: OfficeLifeContent): OfficeLifeContent {
  const words = (value: unknown): unknown =>
    typeof value === "string" ? replaceDeep(value, STAKEHOLDER) : Array.isArray(value) ? value.map(words) : value;
  const visit = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(visit);
    if (value && typeof value === "object") {
      const item = value as Record<string, unknown>;
      // Course language can use "client" as a technical term (for example,
      // client-server architecture). Keep the imported curriculum verbatim.
      if (typeof item.id === "string" && /^w\d+-curriculum-/.test(item.id)) return value;
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, TEXT_FIELDS.has(key) ? words(item) : visit(item)]));
    }
    return value;
  };
  return { ...content, workdays: visit(content.workdays) as OfficeLifeContent["workdays"] };
}

/**
 * The work is for the company itself: the team that owns one of its products
 * asks for it, in place of the practice client.
 */
function forTheCompany(content: OfficeLifeContent, slug: string, levelName: string, track: string): OfficeLifeContent {
  const work = SIMULATION_WORK[slug]?.[levelName as Level];
  if (!work) return content;
  const old = content.cast.client;
  const name = stakeholderName(slug, levelName, old.voice);
  const [first, ...rest] = name.toLowerCase().split(" ");
  const email = `${first}.${rest.join("")}@${simDomain(slug)}`;
  const role = `${stakeholderRole(track)}, ${work.team}`;
  const deliverable = SIMULATION_DELIVERABLES[content.project] ?? content.project;
  const project = `${deliverable} for ${work.product}`;
  const business = `the team behind ${work.product} (${work.about})${work.partner ? `, working with ${work.partner}` : ""}`;
  const swaps: Swap[] = [
    // "the kit for Ada's Bakery" would read "the kit for the POS terminal for the POS team": the product says it all.
    [`${withoutArticle(content.project)} for ${content.clientCompany}`, withoutArticle(project)],
    [old.role, role],
    [content.clientBusiness, business],
    [old.email, email],
    [old.name, name],
    [content.project, project],
    // The project as the workday names it ("the kit", "the assigned kit"); the level's milestone line keeps its own wording.
    [new RegExp(`(?<=\\b(?:the|assigned|final|relevant) )${escape(withoutArticle(content.project))}`, "g"), withoutArticle(project)],
    [content.clientCompany, work.team],
    // A first name on its own only when nobody else on the team has it.
    ...(shared(content, firstName(old.name)) ? [] : ([[word(firstName(old.name)), firstName(name)]] as Swap[])),
  ];
  // Company context should replace the project references we added around a
  // lesson, but never rewrite course vocabulary (e.g. "client" in client/server)
  // or the actual task's wording.
  const level = CURRICULUM.find((item) => item.track === track)?.levels.find((item) => item.name === levelName);
  const protectedTerms = [...new Set((level?.weeks ?? []).flatMap((week) => [
    week.topic,
    week.outcome,
    ...week.tasks.flatMap((task) => [task.title, task.instructions]),
  ]))].filter((term) => term.length > 3).sort((a, b) => b.length - a.length);
  const markers = new Map<string, string>();
  const marked = mapStringsDeep(content, (text) => {
    let result = text;
    protectedTerms.forEach((term, index) => {
      const marker = `\u0001CURRICULUM_${index}\u0001`;
      if (result.includes(term)) {
        markers.set(marker, term);
        result = result.replaceAll(term, marker);
      }
    });
    return result;
  });
  const swapped = asStakeholder(replaceDeep(marked, swaps));
  const restored = mapStringsDeep(swapped, (text) =>
    [...markers].reduce((result, [marker, term]) => result.replaceAll(marker, term), text),
  );
  return {
    ...restored,
    clientCompany: work.team,
    clientBusiness: business,
    project,
    cast: { ...restored.cast, client: { ...old, name, role, email } },
  };
}

export function rethemeOfficeLife(
  content: OfficeLifeContent,
  company: { slug: string; name: string; tagline: string },
  levelName?: string,
  track = "",
): OfficeLifeContent {
  const domain = simDomain(company.slug);
  const staffed = forTheCompany(hiredByColleague(content), company.slug, levelName ?? "", track);
  const old = staffed.company;
  // "Brightwave Digital" also appears as just "Brightwave" in the story.
  const shortName = old.name.split(/\s+/)[0];
  const swaps: Swap[] = [
    [old.name, company.name],
    [old.domain, domain],
    ...(shortName.length >= 4 && shortName !== old.name ? ([[shortName, company.name]] as Swap[]) : []),
  ];
  const rethemed = replaceDeep(staffed, swaps);
  return { ...rethemed, company: { name: company.name, domain, about: `${company.tagline.charAt(0).toLowerCase()}${company.tagline.slice(1).replace(/\.$/, "")}` } };
}
