// Core competencies per track, defined once. Each company then says how they
// show up in its work (lib/simulation/role.ts). Tracks are database rows
// (InternshipProgram), so they're matched here by name, like Office Life does.

export type TrackFamily = "frontend" | "backend" | "wordpress" | "marketing" | "content" | "automation" | "assistant" | "security" | "general";

export type Competency = {
  key: string;
  name: string;
  /** What the real job expects, in one line. */
  bar: string;
  /** Words in a task's title or instructions that show it practises this. */
  keywords: string[];
  /** Company grading-emphasis tags that weigh this competency more. */
  tags: string[];
};

export function trackKey(trackName: string) {
  return trackName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function trackFamily(trackName: string): TrackFamily {
  const name = trackName.toLowerCase();
  if (name.includes("front")) return "frontend";
  if (name.includes("back")) return "backend";
  if (name.includes("wordpress")) return "wordpress";
  if (name.includes("content")) return "content";
  if (name.includes("automation")) return "automation";
  if (name.includes("marketing") || name.includes("social")) return "marketing";
  if (name.includes("assistant")) return "assistant";
  if (name.includes("cyber") || name.includes("security")) return "security";
  return "general";
}

const c = (key: string, name: string, bar: string, keywords: string[], tags: string[]): Competency => ({ key, name, bar, keywords, tags });

/** Shared by every track: how the intern works with people. */
const COMMUNICATION = c("communication", "Workplace communication", "Writes clear updates, asks good questions and closes loops with the team.", ["email", "update", "report", "present", "stakeholder", "write", "explain", "summary", "brief"], ["communication", "customer"]);

export const COMPETENCIES: Record<TrackFamily, Competency[]> = {
  frontend: [
    c("semantic-html", "Semantic HTML", "Structures pages so browsers, search engines and screen readers understand them.", ["html", "semantic", "structure", "page", "landing"], ["quality"]),
    c("responsive-css", "Responsive CSS", "Layouts that work from a small Android phone to a desktop.", ["css", "responsive", "layout", "mobile", "flex", "grid", "style"], ["quality", "customer"]),
    c("javascript-react", "JavaScript and React", "Builds interactive screens with clean, readable components and state.", ["javascript", "react", "component", "state", "interactive", "dom", "event"], ["engineering"]),
    c("forms-validation", "Forms and validation", "Forms that catch mistakes early and explain them in plain words.", ["form", "validation", "input", "error", "checkout"], ["customer", "reliability"]),
    c("accessibility", "Accessibility", "Usable by everyone: keyboard, screen readers, contrast and clear language.", ["accessib", "a11y", "aria", "contrast", "keyboard", "inclusive"], ["customer", "inclusion"]),
    c("api-consumption", "Working with APIs", "Fetches data, handles loading and failure states, never leaves users stuck.", ["api", "fetch", "json", "endpoint", "data", "loading"], ["engineering", "reliability"]),
    c("performance", "Performance", "Fast on slow networks and cheap phones: light pages, few requests.", ["performance", "speed", "optimi", "lighthouse", "image", "load time"], ["scale", "customer"]),
    c("git-testing", "Git and testing", "Small commits, clear pull requests, and checks before shipping.", ["git", "github", "test", "commit", "deploy", "review"], ["quality", "engineering"]),
    COMMUNICATION,
  ],
  backend: [
    c("api-design", "API design", "Clear, versioned REST endpoints with predictable errors.", ["api", "endpoint", "rest", "route", "status code", "version"], ["engineering", "developer"]),
    c("data-modelling", "Data modelling and SQL", "Tables, relations and queries that stay correct as data grows.", ["database", "sql", "table", "schema", "query", "model", "mysql", "postgres"], ["data", "correctness"]),
    c("correctness", "Correctness and idempotency", "Money and orders are never doubled or lost, even when requests retry.", ["idempot", "transaction", "retry", "duplicate", "consisten", "ledger", "payment"], ["correctness", "reliability"]),
    c("auth-security", "Authentication and security", "Protects accounts and data: auth, validation, secrets, least privilege.", ["auth", "login", "token", "security", "password", "permission", "jwt"], ["security", "compliance"]),
    c("reliability", "Reliability and monitoring", "Logs, alerts and graceful failure so problems are caught early.", ["log", "monitor", "error handling", "queue", "webhook", "cache", "redis"], ["reliability", "scale"]),
    c("performance-scale", "Performance at scale", "Fast queries, caching and design that survives peak traffic.", ["performance", "scale", "index", "cache", "load", "pagination"], ["scale"]),
    c("testing-docs", "Testing and documentation", "Tests that prove it works and docs another developer can follow.", ["test", "document", "readme", "postman", "swagger"], ["quality", "developer"]),
    COMMUNICATION,
  ],
  wordpress: [
    c("site-build", "Site building", "Builds business sites with WordPress the client can update themselves.", ["wordpress", "theme", "page", "site", "elementor", "block"], ["quality", "customer"]),
    c("woocommerce", "Online stores", "Product catalogues, checkout and payments that convert.", ["woocommerce", "store", "product", "checkout", "cart", "shop"], ["commercial", "customer"]),
    c("plugins-config", "Plugins and configuration", "Chooses and configures plugins safely, without bloat.", ["plugin", "configur", "setting", "form", "integration"], ["quality"]),
    c("seo-performance", "SEO and speed", "Pages that rank and load fast on mobile data.", ["seo", "speed", "performance", "cache", "image", "search"], ["growth", "scale"]),
    c("site-security", "Security and backups", "Updates, backups and hardening so the site stays up.", ["security", "backup", "update", "ssl", "hardening"], ["security", "reliability"]),
    c("content-ux", "Content and user experience", "Clear pages, navigation and calls to action.", ["content", "navigation", "menu", "ux", "copy", "call to action"], ["customer", "communication"]),
    COMMUNICATION,
  ],
  marketing: [
    c("strategy", "Marketing strategy", "Turns a business goal into audiences, channels and a plan.", ["strategy", "plan", "audience", "persona", "goal", "funnel"], ["commercial", "growth"]),
    c("content-copy", "Content and copywriting", "Writes posts, ads and emails that sound like the brand and drive action.", ["copy", "caption", "post", "content", "email", "headline", "write"], ["communication", "customer"]),
    c("campaigns", "Campaign execution", "Launches campaigns on time with the right budget, targeting and creative.", ["campaign", "ads", "promo", "launch", "budget", "boost", "meta", "google ads"], ["growth", "speed"]),
    c("analytics", "Analytics and tracking", "Measures what works: GA4, pixels, UTMs and honest reporting.", ["analytics", "ga4", "tracking", "utm", "metric", "report", "kpi", "dashboard", "pixel"], ["data"]),
    c("experimentation", "Testing and optimisation", "Runs A/B tests and improves results week by week.", ["a/b", "test", "optimi", "experiment", "conversion"], ["data", "growth"]),
    c("community", "Community and customers", "Responds to customers and grows an engaged community.", ["community", "engagement", "comment", "dm", "customer", "influencer"], ["customer"]),
    COMMUNICATION,
  ],
  content: [
    c("ai-prompting", "Prompting AI tools", "Gets consistent, on-brand results from AI tools with clear prompts.", ["prompt", "ai", "chatgpt", "claude", "gemini", "midjourney"], ["engineering", "quality"]),
    c("writing", "Writing and editing", "Edits AI drafts into accurate, human, on-brand content.", ["write", "blog", "article", "script", "edit", "copy", "caption"], ["communication", "quality"]),
    c("design-visuals", "Visual design", "Makes graphics and thumbnails that are clear on a phone screen.", ["design", "graphic", "image", "canva", "thumbnail", "visual"], ["customer"]),
    c("video", "Video production", "Short videos with hooks, captions and pacing for each platform.", ["video", "reel", "tiktok", "short", "edit", "voiceover"], ["growth"]),
    c("brand-accuracy", "Brand voice and accuracy", "Fact-checks AI output and keeps every piece on brand and compliant.", ["brand", "fact", "accura", "guideline", "tone", "voice"], ["compliance", "quality"]),
    c("content-performance", "Content performance", "Plans calendars and learns from what performs.", ["calendar", "analytics", "performance", "engagement", "metric"], ["data", "growth"]),
    COMMUNICATION,
  ],
  automation: [
    c("process-mapping", "Process mapping", "Finds repeated work and maps it step by step before automating.", ["process", "workflow", "map", "manual", "steps", "requirement"], ["commercial", "quality"]),
    c("workflow-build", "Building workflows", "Builds reliable automations in tools like Zapier, Make or n8n.", ["zapier", "make", "n8n", "automation", "trigger", "workflow"], ["engineering", "speed"]),
    c("integrations", "Integrations and APIs", "Connects apps through webhooks and APIs, handling failures.", ["api", "webhook", "integration", "connect", "json"], ["engineering", "reliability"]),
    c("ai-agents", "AI in workflows", "Uses AI steps that are checked, safe and cheap to run.", ["ai", "agent", "gpt", "llm", "prompt", "chatbot"], ["engineering"]),
    c("data-handling", "Data handling", "Keeps sheets, CRMs and records clean, deduplicated and private.", ["sheet", "crm", "data", "record", "airtable", "spreadsheet"], ["data", "compliance"]),
    c("monitoring", "Testing and monitoring", "Tests with real cases and gets alerted when a run fails.", ["test", "monitor", "error", "alert", "log"], ["reliability"]),
    COMMUNICATION,
  ],
  assistant: [
    c("inbox-calendar", "Inbox and calendar", "Keeps inboxes and calendars organised without dropping anything.", ["email", "inbox", "calendar", "schedule", "meeting"], ["speed", "quality"]),
    c("research", "Research", "Finds reliable information fast and summarises it clearly.", ["research", "find", "compare", "summar"], ["data", "communication"]),
    c("customer-support", "Customer support", "Resolves customer issues politely and quickly.", ["customer", "support", "complaint", "reply", "ticket"], ["customer"]),
    c("documents", "Documents and spreadsheets", "Clean documents, trackers and spreadsheets.", ["document", "sheet", "spreadsheet", "tracker", "excel", "docs"], ["data", "quality"]),
    c("prioritisation", "Prioritisation", "Knows what matters most today and flags blockers early.", ["priorit", "deadline", "task", "plan", "urgent"], ["speed", "ownership"]),
    COMMUNICATION,
  ],
  security: [
    c("threat-awareness", "Threat awareness", "Spots phishing, scams and social engineering.", ["phishing", "scam", "social engineering", "threat", "attack"], ["security", "customer"]),
    c("access-control", "Access control", "Strong authentication, least privilege and good password hygiene.", ["password", "mfa", "access", "permission", "account"], ["security", "compliance"]),
    c("monitoring-response", "Monitoring and incident response", "Reads logs, triages alerts and escalates the right way.", ["log", "incident", "alert", "monitor", "respond", "escalat", "siem"], ["reliability", "security"]),
    c("vulnerabilities", "Vulnerability checks", "Finds and explains weaknesses in systems and web apps.", ["vulnerab", "scan", "owasp", "patch", "pentest"], ["security", "engineering"]),
    c("privacy-compliance", "Privacy and compliance", "Handles personal data under NDPR/GDPR-style rules.", ["privacy", "ndpr", "gdpr", "compliance", "policy", "data protection"], ["compliance"]),
    COMMUNICATION,
  ],
  general: [
    c("problem-solving", "Problem solving", "Breaks down problems and proposes workable solutions.", ["problem", "solution", "plan", "analy"], ["quality"]),
    c("execution", "Execution", "Delivers on time to the agreed standard.", ["deliver", "build", "create", "complete", "launch"], ["speed", "ownership"]),
    c("data-thinking", "Working with data", "Uses numbers to decide and to report.", ["data", "metric", "report", "sheet", "dashboard"], ["data"]),
    c("customer-focus", "Customer focus", "Keeps the customer's problem at the centre.", ["customer", "user", "client"], ["customer"]),
    COMMUNICATION,
  ],
};

export function competenciesFor(trackName: string) {
  return COMPETENCIES[trackFamily(trackName)];
}

/**
 * Which competencies a task practises, from its title and instructions. A
 * task that matches none practises the track's first two (its basics) plus
 * communication, so every task feeds the readiness report.
 */
export function taskCompetencies(trackName: string, title: string, description?: string | null, limit = 3): Competency[] {
  const list = competenciesFor(trackName);
  const text = `${title} ${description ?? ""}`.toLowerCase();
  const scored = list
    .map((competency, index) => ({ competency, index, hits: competency.keywords.filter((word) => text.includes(word)).length }))
    .filter((item) => item.hits > 0)
    .sort((a, b) => b.hits - a.hits || a.index - b.index)
    .map((item) => item.competency);
  if (scored.length) return scored.slice(0, limit);
  return [list[0], list[1], list[list.length - 1]].filter(Boolean).slice(0, limit);
}

/** A competency name mid-sentence: lower case, but acronyms (APIs, SEO, AI) kept. */
export function inSentence(name: string) {
  return name.split(" ").map((word) => (/[A-Z].*[A-Z]/.test(word) ? word : word.toLowerCase())).join(" ");
}
