// Lightweight dev-auth pieces with no database or next/headers imports, so
// proxy.ts can use them too.

export const DEV_AUTH_COOKIE_NAME = "grouh_dev_auth_role";
// Set by "Start fresh as a new intern": a short id naming a brand-new test
// intern who has done nothing yet (no onboarding, exam or payment).
export const DEV_AUTH_FRESH_COOKIE_NAME = "grouh_dev_auth_fresh";

export function getValidatedFreshId(value: unknown): string | null {
  return typeof value === "string" && /^[a-z0-9]{4,16}$/.test(value)
    ? value
    : null;
}

export function isDevelopmentBypassEnabled(): boolean {
  return (
    process.env.NODE_ENV === "development" &&
    process.env.DEV_AUTH_BYPASS === "true"
  );
}
