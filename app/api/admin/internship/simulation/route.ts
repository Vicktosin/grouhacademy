import { NextResponse } from "next/server";

import { requireAdminApi } from "@/lib/api-guards";
import { getPrisma } from "@/lib/prisma";
import { simulationOverview } from "@/lib/simulation/admin";
import { isSimulationMode } from "@/lib/simulation/flag";

export const dynamic = "force-dynamic";

// GET: the Company Simulation overview (flag, funnel, companies, learners).
// PUT { mode: "OFF" | "PREVIEW" | "ON" }: the feature flag.

export async function GET() {
  const adminId = await requireAdminApi();
  if (adminId instanceof NextResponse) return adminId;
  return NextResponse.json(await simulationOverview());
}

export async function PUT(request: Request) {
  const adminId = await requireAdminApi();
  if (adminId instanceof NextResponse) return adminId;
  const body = await request.json().catch(() => null);
  if (!isSimulationMode(body?.mode)) return NextResponse.json({ error: "Mode must be OFF, PREVIEW or ON." }, { status: 400 });
  await getPrisma().platformSettings.upsert({
    where: { id: "singleton" },
    create: { id: "singleton", companySimulationMode: body.mode, updatedById: adminId },
    update: { companySimulationMode: body.mode, updatedById: adminId },
  });
  return NextResponse.json({ ok: true, mode: body.mode });
}
