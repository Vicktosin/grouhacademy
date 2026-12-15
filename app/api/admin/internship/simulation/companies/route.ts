import { NextResponse } from "next/server";

import { Prisma } from "@/generated/prisma/client";
import { requireAdminApi } from "@/lib/api-guards";
import { getPrisma } from "@/lib/prisma";
import { companyData, companyInputSchema } from "@/lib/simulation/admin";

export const dynamic = "force-dynamic";

// POST: add a company. PUT { id, ...fields }: edit one (including turning it
// off: learners already in it keep going; new learners no longer see it).

function invalid(error: unknown) {
  const issue = error instanceof Error && "issues" in error ? (error as { issues: { path: (string | number)[]; message: string }[] }).issues[0] : null;
  return NextResponse.json({ error: issue ? `${issue.path.join(".") || "Company"}: ${issue.message}` : "Check the company's details." }, { status: 400 });
}

export async function POST(request: Request) {
  const adminId = await requireAdminApi();
  if (adminId instanceof NextResponse) return adminId;
  const parsed = companyInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return invalid(parsed.error);
  try {
    const company = await getPrisma().simulationCompany.create({ data: { slug: parsed.data.slug, ...companyData(parsed.data) } });
    return NextResponse.json({ company }, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return NextResponse.json({ error: "A company with that slug already exists." }, { status: 409 });
    throw error;
  }
}

export async function PUT(request: Request) {
  const adminId = await requireAdminApi();
  if (adminId instanceof NextResponse) return adminId;
  const body = await request.json().catch(() => null);
  const id = typeof body?.id === "string" ? body.id : "";
  const existing = id ? await getPrisma().simulationCompany.findUnique({ where: { id }, select: { slug: true } }) : null;
  if (!existing) return NextResponse.json({ error: "Company not found." }, { status: 404 });
  // The slug is part of every learner's work email: it never changes.
  const parsed = companyInputSchema.safeParse({ ...body, slug: existing.slug });
  if (!parsed.success) return invalid(parsed.error);
  const company = await getPrisma().simulationCompany.update({ where: { id }, data: companyData(parsed.data) });
  return NextResponse.json({ company });
}
