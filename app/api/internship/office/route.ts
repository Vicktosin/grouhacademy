import { NextResponse } from "next/server";
import { requireInternshipWorkspace } from "@/lib/internship-access";
import { officeFor } from "@/lib/office/office";
import { isPreviewSession } from "@/lib/route-guards";

// My Office: the intern's office, people, schedule and performance.
export async function GET() {
  const access = await requireInternshipWorkspace();
  if ("response" in access) return access.response;
  try {
    return NextResponse.json(await officeFor(access.userId, await isPreviewSession()));
  } catch (error) {
    console.error("My Office: couldn't load", error);
    return NextResponse.json({ error: "Couldn't load your office." }, { status: 500 });
  }
}
