import { NextResponse } from "next/server";
import { guideFor } from "@/lib/guide/guide";
import { requireInternshipWorkspace } from "@/lib/internship-access";
import { isPreviewSession } from "@/lib/route-guards";

// Sabi's "what to do now" for the banner on every internship page.
export async function GET() {
  const access = await requireInternshipWorkspace();
  if ("response" in access) return access.response;
  try {
    return NextResponse.json(await guideFor(access.userId, await isPreviewSession()));
  } catch (error) {
    console.error("Guide: couldn't work out the next step", error);
    return NextResponse.json({ error: "Couldn't load your next step." }, { status: 500 });
  }
}
