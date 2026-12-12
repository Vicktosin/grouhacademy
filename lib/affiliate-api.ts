import { NextResponse } from "next/server";
import { AffiliateActionError } from "@/lib/affiliates";

/** The response for an error thrown by an affiliate action. */
export function affiliateErrorResponse(error: unknown, fallback: string) {
  if (error instanceof AffiliateActionError)
    return NextResponse.json({ error: error.message }, { status: error.status });
  console.error(fallback, error instanceof Error ? error.message : error);
  return NextResponse.json({ error: fallback }, { status: 500 });
}
