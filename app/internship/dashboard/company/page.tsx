import { redirect } from "next/navigation";

// My Company is now part of My Office. Old links (and ?tab=mail etc.) still work.
export default async function CompanyPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  redirect(tab ? `/internship/dashboard/office?tab=${encodeURIComponent(tab)}` : "/internship/dashboard/office");
}
