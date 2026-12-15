import { redirect } from "next/navigation";

// Office Life is now part of My Office. Old links (and ?day=N) still work.
export default async function OfficeLifePage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const { day } = await searchParams;
  redirect(day ? `/internship/dashboard/office?day=${encodeURIComponent(day)}` : "/internship/dashboard/office");
}
