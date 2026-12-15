// What an intern works on at each simulation company: the company's own
// products, for the team inside the company that owns them. The intern is
// staff, so a social media intern at Moniepoint makes content for Moniepoint
// (its POS terminal, its banking app), a developer builds for a Moniepoint
// product, a security intern protects it. Each level moves to a bigger piece
// of the business; at the senior levels the work involves a partner in the
// company's own industry. Products are the real ones (public product pages);
// the people and partners are made up.
//
// Used by lib/simulation/office-life (rethemeOfficeLife) in place of Office
// Life's practice clients, so the workdays, the mail and the portfolio piece
// are all about the company.

export type Level = "Beginner" | "Novice" | "Intermediate" | "Advanced" | "Professional";

export type CompanyWork = {
  /** The team asking for the work, as said in a sentence: "Moniepoint's POS team". */
  team: string;
  /** The product, short: "the Moniepoint POS terminal". */
  product: string;
  /** What it is and who it's for: "the card machine shops and market traders take payments on". */
  about: string;
  /** At the senior levels: the partner involved, after "with". */
  partner?: string;
};

const w = (team: string, product: string, about: string, partner?: string): CompanyWork => ({ team, product, about, ...(partner ? { partner } : {}) });

export const SIMULATION_WORK: Record<string, Record<Level, CompanyWork>> = {
  paystack: {
    Beginner: w("Paystack's Payment Links team", "Paystack Payment Links", "links small businesses share on Instagram and WhatsApp to get paid"),
    Novice: w("Paystack's Storefront team", "Paystack Storefront", "the free online shop merchants set up in minutes"),
    Intermediate: w("Paystack's Dashboard team", "the Paystack Dashboard's payouts view", "where merchants see when and how they get paid"),
    Advanced: w("Paystack's Terminal team", "Paystack Terminal", "the card machine for in-person payments"),
    Professional: w("Paystack's Enterprise team", "Paystack Enterprise", "checkout, transfers and APIs for large businesses", "a large airline moving its ticket payments to Paystack"),
  },
  flutterwave: {
    Beginner: w("Flutterwave's Store team", "Flutterwave Store", "free online shops for small businesses"),
    Novice: w("Flutterwave's Payment Links team", "Flutterwave Payment Links", "how event and ticket sellers get paid by card and mobile money"),
    Intermediate: w("Flutterwave's Send team", "Send App by Flutterwave", "the app for sending money home to Africa"),
    Advanced: w("Flutterwave's Payouts team", "Flutterwave payouts", "paying out to bank accounts and mobile money across East Africa"),
    Professional: w("Flutterwave's Enterprise team", "Flutterwave enterprise collections", "how international companies get paid in African markets", "a global streaming service launching in three African countries"),
  },
  moniepoint: {
    Beginner: w("Moniepoint's POS team", "the Moniepoint POS terminal", "the card machine shops and market traders take payments on"),
    Novice: w("Moniepoint's Personal Banking team", "Moniepoint Personal Banking", "the everyday banking app"),
    Intermediate: w("Moniepoint's Business Banking team", "Moniepoint business accounts", "accounts, transfers and invoicing for small businesses"),
    Advanced: w("Moniepoint's Credit team", "Moniepoint business loans", "loans for retailers and POS agents"),
    Professional: w("Moniepoint's Agent Network team", "the Moniepoint agent network", "growing into new states", "a regional distributor that recruits and supports new agents"),
  },
  gtbank: {
    Beginner: w("GTBank's USSD Banking team", "GTBank *737#", "banking on any phone without data"),
    Novice: w("GTBank's Digital Channels team", "GTWorld", "the GTBank mobile app"),
    Intermediate: w("GTBank's SME Banking team", "the GTBank SME Market Hub", "where small businesses sell online"),
    Advanced: w("GTBank's Retail Lending team", "GTBank QuickCredit", "instant loans for salary earners and small businesses"),
    Professional: w("GTCO's Corporate Banking team", "GTCO corporate banking", "payroll, collections and trade for large companies", "a large manufacturer moving its banking to GTCO"),
  },
  jumia: {
    Beginner: w("Jumia's Campaigns team", "Jumia Flash Sales", "the daily deals in the Jumia app"),
    Novice: w("Jumia's Seller Growth team", "Jumia Seller Center", "where businesses start selling on Jumia"),
    Intermediate: w("Jumia's JumiaPay team", "JumiaPay", "paying for orders, airtime and bills in the Jumia app"),
    Advanced: w("Jumia's Black Friday team", "Jumia Black Friday", "the biggest sale of the year"),
    Professional: w("Jumia's Official Stores team", "Jumia official stores", "global brands selling directly on Jumia", "an international phone brand launching its official store on Jumia"),
  },
  chowdeck: {
    Beginner: w("Chowdeck's Customer Growth team", "the Chowdeck app", "food delivery for students and young workers"),
    Novice: w("Chowdeck's Relay team", "Chowdeck Relay", "same-day package delivery across the city"),
    Intermediate: w("Chowdeck's Vendor team", "the Chowdeck vendor app", "what restaurants use to take and track orders"),
    Advanced: w("Chowdeck's Expansion team", "Chowdeck's new-city launch", "bringing customers, restaurants and riders on board in a new city"),
    Professional: w("Chowdeck's Partnerships team", "Chowdeck Enterprise delivery", "delivery for large restaurant brands", "a restaurant chain with 20 outlets moving its deliveries to Chowdeck"),
  },
  meta: {
    Beginner: w("Meta's Instagram Creators team", "Instagram Reels", "short videos, here for Nigerian creators"),
    Novice: w("Meta's WhatsApp Business team", "WhatsApp Business", "the app small businesses use to talk to customers"),
    Intermediate: w("Meta's Business Tools team", "Meta Business Suite", "where businesses run their Facebook and Instagram"),
    Advanced: w("Meta's AI Products team", "Meta AI", "the assistant in WhatsApp, Instagram and Facebook"),
    Professional: w("Meta's Business Partnerships team", "the WhatsApp Business Platform", "how big companies serve customers on WhatsApp", "a large bank moving its customer service to WhatsApp"),
  },
  google: {
    Beginner: w("Google's Business Profile team", "Google Business Profile", "how local businesses show up on Search and Maps"),
    Novice: w("Google's Workspace team", "Google Workspace", "Gmail, Drive and Meet for small teams"),
    Intermediate: w("YouTube's Creator Partnerships team", "YouTube Shorts", "short videos, here for African creators"),
    Advanced: w("Google's Gemini team", "Gemini", "Google's AI assistant"),
    Professional: w("Google Cloud's Financial Services team", "Google Cloud's banking solutions", "cloud services for African banks", "a bank moving its customer systems to Google Cloud"),
  },
  salesforce: {
    Beginner: w("Salesforce's Trailhead team", "Trailhead", "Salesforce's free learning platform"),
    Novice: w("Slack's Small Business team", "Slack", "messaging and workflows for growing teams"),
    Intermediate: w("Salesforce's Service Cloud team", "Service Cloud", "the platform customer support teams work in"),
    Advanced: w("Salesforce's Agentforce team", "Agentforce", "Salesforce's AI agents"),
    Professional: w("Salesforce's Professional Services team", "a Salesforce enterprise roll-out", "bringing a large company onto Salesforce", "a telecoms company bringing its sales and service teams onto Salesforce"),
  },
  microsoft: {
    Beginner: w("Microsoft's Education team", "Microsoft Teams for Education", "classes, homework and meetings for schools"),
    Novice: w("Microsoft's Small Business team", "Microsoft 365", "email, files and Office apps for small businesses"),
    Intermediate: w("Microsoft's Copilot team", "Microsoft Copilot", "the AI assistant in Word, Excel and Teams"),
    Advanced: w("Microsoft's Azure for Startups team", "Azure for Startups", "cloud credits and tools for African start-ups"),
    Professional: w("Microsoft's Enterprise team", "an Azure and Copilot enterprise roll-out", "moving big organisations to the cloud and AI", "a regional health network moving patient systems to Azure"),
  },
};

/** Who on that team asks for the work, by the intern's track. */
export function stakeholderRole(track: string) {
  const name = track.toLowerCase();
  if (name.includes("social") || name.includes("marketing") || name.includes("content")) return "Product Marketing Manager";
  if (name.includes("automation")) return "Operations Lead";
  if (name.includes("virtual")) return "Customer Support Lead";
  if (name.includes("cyber")) return "Security Lead";
  return "Product Manager";
}

// None shares a first name with Office Life's own people (lib/office-life/story).
const FEMALE = ["Nneka Obiora", "Temitope Bakare", "Hauwa Musa", "Ijeoma Okeke", "Yewande Adeyemi", "Maryam Bello", "Chiamaka Ezeh", "Yetunde Ogun", "Amina Sule", "Ebere Nnaji", "Tolani Ajayi", "Kemi Fashola"];
const MALE = ["Obinna Obiora", "Wale Bakare", "Musa Garba", "Ikenna Okafor", "Seun Adebayo", "Abdullahi Lawal", "Chidi Nwankwo", "Femi Ogun", "Aliyu Sule", "Nnamdi Ibe", "Dapo Ajayi", "Bayo Fashola"];

/** The stakeholder's name: always the same for a company and level, in the workday's voice. */
export function stakeholderName(slug: string, level: string, voice: "female" | "male") {
  const seed = [...`${slug}:${level}`].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7);
  const pool = voice === "male" ? MALE : FEMALE;
  return pool[seed % pool.length];
}

/** Deliverables named for a practice client, said for a company's own product. */
export const SIMULATION_DELIVERABLES: Record<string, string> = {
  "a menu API": "a product API",
  "a bookings API": "an orders API",
  "a family safety check-up": "a staff account safety check-up",
  "a small-business security audit": "a security audit",
  "a company security programme": "a security programme",
  "an organised client week": "an organised support week",
  "a full week of client support": "a full week of customer support",
  "a client report and written processes": "a support report and written processes",
  "a client onboarding and support project": "a customer onboarding and support project",
  "a complete client support service": "a complete customer support service",
  "a client campaign and proposal": "a campaign and proposal",
  "a client campaign with budget and forecast": "a campaign with budget and forecast",
  "a complete AI content service": "a complete AI content workflow",
  "an automated order process": "an automated request process",
  "a live business website": "a live product website",
  "an online store": "a product site with sign-ups",
  "a business website with a handover guide": "a product website with a handover guide",
};
