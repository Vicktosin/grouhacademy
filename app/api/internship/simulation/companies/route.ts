import { getPrisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/route-guards";
import { recordSimEvent } from "@/lib/simulation/events";
import { simulationEnabledFor } from "@/lib/simulation/flag";
import { noticeFor } from "@/lib/simulation/profile";
import { companyOption, listCompanies } from "@/lib/simulation/server";

export const dynamic = "force-dynamic";

// GET ?programId=&levelId=: the companies an applicant can train for on a
// track, with each role preview. Used in onboarding, before payment, so it
// only needs a signed-in user. { enabled: false } while the flag is off.

export async function GET(request: Request) {
  const userId = await getCurrentUserId();
  if (!userId) return Response.json({ error: "Authentication required." }, { status: 401 });
  if (!(await simulationEnabledFor(userId))) return Response.json({ enabled: false, companies: [] });
  const params = new URL(request.url).searchParams;
  const prisma = getPrisma();
  const program = await prisma.internshipProgram.findFirst({ where: { id: params.get("programId") ?? "", status: "PUBLISHED" }, select: { name: true } });
  if (!program) return Response.json({ enabled: true, companies: [] });
  const levelId = params.get("levelId");
  const level = levelId ? await prisma.internshipLevel.findUnique({ where: { id: levelId }, select: { rank: true } }) : null;
  const companies = await listCompanies();
  // The current choice for this track, if they've been here before.
  const existing = await prisma.internshipApplication.findFirst({
    where: { studentId: userId, programId: params.get("programId") ?? "" },
    orderBy: { createdAt: "desc" },
    select: { simulation: { select: { status: true, company: { select: { slug: true } } } } },
  });
  if (params.get("step") === "1") await recordSimEvent("onboarding_company_step", { userId, props: { track: program.name } });
  return Response.json({
    enabled: true,
    track: program.name,
    chosenSlug: existing?.simulation?.company.slug ?? null,
    locked: Boolean(existing?.simulation && existing.simulation.status !== "CHOSEN"),
    companies: companies.map((company) => companyOption(company, program.name, level?.rank, noticeFor(company))),
  });
}

/** POST { slug }: a learner opened a company's preview (funnel analytics only). */
export async function POST(request: Request) {
  const userId = await getCurrentUserId();
  if (!userId || !(await simulationEnabledFor(userId))) return Response.json({ ok: false });
  const body = await request.json().catch(() => ({}));
  const slug = typeof body?.slug === "string" ? body.slug.slice(0, 80) : "";
  const company = slug ? await getPrisma().simulationCompany.findUnique({ where: { slug }, select: { id: true } }) : null;
  if (company) await recordSimEvent("company_previewed", { userId, companyId: company.id });
  return Response.json({ ok: true });
}
