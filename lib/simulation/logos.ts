// Logos for the seeded simulation companies, stored in
// public/simulation/logos. A company without one (e.g. added later by an
// admin) shows its initial on its accent colour instead.

const LOGO_FILES: Record<string, string> = {
  paystack: "paystack.svg",
  flutterwave: "flutterwave.png",
  moniepoint: "moniepoint.png",
  gtbank: "gtbank.svg",
  jumia: "jumia.png",
  chowdeck: "chowdeck.png",
  meta: "meta.jpg",
  google: "google.png",
  salesforce: "salesforce.svg",
  microsoft: "microsoft.png",
};

export function companyLogoUrl(slug: string): string | null {
  const file = LOGO_FILES[slug];
  return file ? `/simulation/logos/${file}` : null;
}

/** The logo for a company by its simulation email domain (paystack.sim.sabirole.com). */
export function companyLogoForDomain(domain: string | null | undefined): string | null {
  const match = /^([a-z0-9-]+)\.sim\.sabirole\.com$/i.exec(domain ?? "");
  return match ? companyLogoUrl(match[1].toLowerCase()) : null;
}
