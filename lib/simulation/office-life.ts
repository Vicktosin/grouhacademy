import type { OfficeLifeContent } from "@/lib/office-life/content";
import type { PersonId, Step } from "@/lib/office-life/story";
import { simDomain } from "@/lib/simulation/profile";
import { SIMULATION_CLIENTS, SIMULATION_PROJECTS } from "@/data/simulation-clients";

// Office Life for a learner hired into a Company Simulation: the same
// workdays, at their company instead of the content's own company name and
// email domain (the default "Brightwave Digital", or whatever an admin set),
// with one of that company's clients (data/simulation-clients) instead of
// Office Life's practice client, and the hiring run by the company's own
// people rather than by the client.

type Swap = [from: string | RegExp, to: string];

function replaceDeep<T>(value: T, swaps: Swap[]): T {
  if (typeof value === "string")
    return swaps.reduce<string>((text, [from, to]) => (typeof from === "string" ? (from ? text.replaceAll(from, to) : text) : text.replace(from, to)), value) as T;
  if (Array.isArray(value)) return value.map((item) => replaceDeep(item, swaps)) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, replaceDeep(item, swaps)])) as T;
  return value;
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A first name on its own (Kemi, not Kemisola). */
const word = (text: string) => new RegExp(`\\b${escape(text)}\\b`, "g");
const firstName = (name: string) => name.replace(/^Dr /, "").split(/\s+/)[0] ?? name;
const withoutArticle = (text: string) => text.replace(/^(an?|the) /i, "");

/** Steps of the hiring story (the Beginner's first workday) and any interview. */
const HIRING = new Set(["w1-opening", "w1-application", "w1-invitation", "w1-confirm", "w1-interview", "w1-offer", "w1-accept"]);
const isHiring = (step: Step) => HIRING.has(step.id) || (step.kind === "meeting" && step.meetingType === "interview");

/** The company's own colleague recruits and interviews, not the client. */
function hiredByColleague(content: OfficeLifeContent): OfficeLifeContent {
  const client = content.cast.client;
  const colleague = content.cast.supporter;
  const swaps: Swap[] = [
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

/** One of the company's clients for this level, in place of the practice client. */
function withCompanyClient(content: OfficeLifeContent, slug: string, levelName: string): OfficeLifeContent {
  const pick = SIMULATION_CLIENTS[slug]?.[levelName as keyof (typeof SIMULATION_CLIENTS)[string]];
  if (!pick) return content;
  const old = content.cast.client;
  const name = old.voice === "male" ? pick.male : pick.female;
  const email = `${firstName(name).toLowerCase()}@${pick.company.toLowerCase().replace(/[^a-z0-9]+/g, "")}.client.sim.sabirole.com`;
  const role = `${pick.role}, ${pick.company}`;
  const project = SIMULATION_PROJECTS[content.project] ?? content.project;
  const swaps: Swap[] = [
    [old.role, role],
    [content.clientBusiness, pick.business],
    [old.email, email],
    [old.name, name],
    [content.clientCompany, pick.company],
    [content.project, project],
    [withoutArticle(content.project), withoutArticle(project)],
    [word(firstName(old.name)), firstName(name)],
  ];
  const swapped = replaceDeep(content, swaps);
  return {
    ...swapped,
    clientCompany: pick.company,
    clientBusiness: pick.business,
    project,
    cast: { ...swapped.cast, client: { ...old, name, role, email } },
  };
}

export function rethemeOfficeLife(content: OfficeLifeContent, company: { slug: string; name: string; tagline: string }, levelName?: string): OfficeLifeContent {
  const domain = simDomain(company.slug);
  const staffed = withCompanyClient(hiredByColleague(content), company.slug, levelName ?? "");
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
