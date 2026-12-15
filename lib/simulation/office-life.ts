import type { OfficeLifeContent } from "@/lib/office-life/content";
import { simDomain } from "@/lib/simulation/profile";

// Office Life for a learner hired into a Company Simulation: the same
// workdays, at their company instead of the content's own company name and
// email domain (the default "Brightwave Digital", or whatever an admin set).

function replaceDeep<T>(value: T, swaps: [string, string][]): T {
  if (typeof value === "string") return swaps.reduce<string>((text, [from, to]) => (from ? text.replaceAll(from, to) : text), value) as T;
  if (Array.isArray(value)) return value.map((item) => replaceDeep(item, swaps)) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, replaceDeep(item, swaps)])) as T;
  return value;
}

export function rethemeOfficeLife(content: OfficeLifeContent, company: { slug: string; name: string; tagline: string }): OfficeLifeContent {
  const domain = simDomain(company.slug);
  const old = content.company;
  // "Brightwave Digital" also appears as just "Brightwave" in the story.
  const shortName = old.name.split(/\s+/)[0];
  const swaps: [string, string][] = [
    [old.name, company.name],
    [old.domain, domain],
    ...(shortName.length >= 4 && shortName !== old.name ? ([[shortName, company.name]] as [string, string][]) : []),
  ];
  const rethemed = replaceDeep(content, swaps);
  return { ...rethemed, company: { name: company.name, domain, about: `${company.tagline.charAt(0).toLowerCase()}${company.tagline.slice(1).replace(/\.$/, "")}` } };
}
