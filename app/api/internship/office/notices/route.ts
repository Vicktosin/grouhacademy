import { NextResponse } from "next/server";
import { requireInternshipWorkspace } from "@/lib/internship-access";
import { officeNotices } from "@/lib/office/notices";
import { isPreviewSession } from "@/lib/route-guards";

// What's waiting in the intern's office, for the office-wide pop-ups.
export async function GET() {
  const access = await requireInternshipWorkspace();
  if ("response" in access) return access.response;
  try {
    return NextResponse.json({ notices: await officeNotices(access.userId, await isPreviewSession()) });
  } catch (error) {
    console.error("Office notices: couldn't load", error);
    return NextResponse.json({ notices: [] });
  }
}
