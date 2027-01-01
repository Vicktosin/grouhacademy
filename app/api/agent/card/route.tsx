import { NextResponse } from "next/server";
import { refuseAgent } from "@/lib/agent-leads";
import { followUpCardImage } from "@/lib/follow-up-card";
import { listFollowUps } from "@/lib/internship-follow-ups";

/** For the WhatsApp agent: `?applicationId=` gives an unpaid applicant's summary card as a PNG. */
export async function GET(request: Request) {
  const refused = refuseAgent(request);
  if (refused) return refused;
  const applicationId = new URL(request.url).searchParams.get("applicationId");
  if (!applicationId)
    return NextResponse.json({ error: "Give applicationId." }, { status: 400 });
  const [row] = await listFollowUps(applicationId, { newcomers: true });
  return row
    ? followUpCardImage(row)
    : NextResponse.json({ error: "Applicant not found." }, { status: 404 });
}
