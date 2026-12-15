// The three-question helper that suggests a company. It reads only what
// every company has (sector, region, grading emphasis), so companies admins
// add later are recommended too. The learner can always choose freely.

export type RecommendAnswers = {
  industry?: "money" | "commerce" | "tech" | "business";
  style?: "fast" | "careful" | "data" | "people";
  employer?: "startup" | "established" | "global";
};

export const RECOMMEND_QUESTIONS = [
  {
    key: "industry",
    question: "Which industry excites you most?",
    options: [
      { value: "money", label: "Payments and banking" },
      { value: "commerce", label: "Shopping and delivery" },
      { value: "tech", label: "Social, search and AI" },
      { value: "business", label: "Software for businesses" },
    ],
  },
  {
    key: "style",
    question: "How do you like to work?",
    options: [
      { value: "fast", label: "Fast, hands-on, solving problems on the spot" },
      { value: "careful", label: "Careful and precise: getting it exactly right" },
      { value: "data", label: "With numbers, tests and experiments" },
      { value: "people", label: "Helping customers and explaining things" },
    ],
  },
  {
    key: "employer",
    question: "What's your dream employer like?",
    options: [
      { value: "startup", label: "A fast-growing Nigerian startup" },
      { value: "established", label: "A big, established Nigerian company" },
      { value: "global", label: "A global tech giant" },
    ],
  },
] as const;

type Recommendable = { slug: string; name: string; region: string; sector: string; emphasis: string[] };

function industryOf(sector: string): RecommendAnswers["industry"] {
  const s = sector.toLowerCase();
  if (/pay|bank|financ/.test(s)) return "money";
  if (/commerce|deliver|retail|market/.test(s)) return "commerce";
  if (/crm|software|cloud|productiv/.test(s)) return "business";
  return "tech";
}

const STYLE_TAGS: Record<NonNullable<RecommendAnswers["style"]>, string[]> = {
  fast: ["speed", "ownership"],
  careful: ["correctness", "reliability", "compliance", "quality"],
  data: ["data", "growth", "scale"],
  people: ["customer", "communication", "inclusion"],
};

function employerOf(company: Recommendable): RecommendAnswers["employer"] {
  if (company.region !== "Nigeria") return "global";
  return /bank/i.test(company.sector) && !/business/i.test(company.sector) ? "established" : "startup";
}

export function scoreCompany(company: Recommendable, answers: RecommendAnswers) {
  let score = 0;
  if (answers.industry && industryOf(company.sector) === answers.industry) score += 3;
  if (answers.style) score += STYLE_TAGS[answers.style].filter((tag) => company.emphasis.includes(tag)).length;
  if (answers.employer && employerOf(company) === answers.employer) score += 2;
  return score;
}

/** Companies best first (ties keep their usual order). */
export function recommend<T extends Recommendable>(companies: T[], answers: RecommendAnswers): T[] {
  return companies
    .map((company, index) => ({ company, index, score: scoreCompany(company, answers) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((item) => item.company);
}
