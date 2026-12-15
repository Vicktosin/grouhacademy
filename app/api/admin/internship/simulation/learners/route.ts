import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/api-guards";
import { chooseCompany } from "@/lib/simulation/server";

export const dynamic = "force-dynamic";

// POST { applicationId, slug }: an admin moves a learner to another company
// (a switching request). Their status, tasks and grades stay; they get new
// colleagues, a new staff ID and work email at the new company.

export async function POST(request: Request) {
  const adminId = await requireAdminApi();
  if (adminId instanceof NextResponse) return adminId;
  const body = await request.json().catch(() => null);
  const applicationId = typeof body?.applicationId === "string" ? body.applicationId : "";
  const slug = typeof body?.slug === "string" ? body.slug : "";
  if (!applicationId || !slug) return NextResponse.json({ error: "Choose a learner and a company." }, { status: 400 });
  const result = await chooseCompany(adminId, applicationId, slug, { noticeAccepted: false, byAdmin: true });
  return "error" in result ? NextResponse.json({ error: result.error }, { status: result.status }) : NextResponse.json(result);
}
