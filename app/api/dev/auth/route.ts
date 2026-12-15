import { randomBytes } from "node:crypto";

import { NextResponse } from "next/server";

import { RoleName } from "@/generated/prisma/client";
import {
  DEV_AUTH_COOKIE_NAME,
  DEV_AUTH_FRESH_COOKIE_NAME,
  ensureDevelopmentUser,
  getDevelopmentFreshId,
  getValidatedDevelopmentRole,
  isDevelopmentBypassEnabled,
} from "@/lib/dev-auth";
import { activatePromotion } from "@/lib/internship-progression";
import { settleLearningModeOnPayment } from "@/lib/learning-mode";
import { getPrisma } from "@/lib/prisma";

export async function POST(request: Request) {
  if (!isDevelopmentBypassEnabled()) {
    return NextResponse.json(
      { error: "Development auth bypass is unavailable." },
      { status: 403 },
    );
  }

  const formData = await request.formData();
  const action = formData.get("action");

  if (action === "clear") {
    const response = NextResponse.redirect(
      new URL("/dev/auth", request.url),
      303,
    );
    for (const name of [DEV_AUTH_COOKIE_NAME, DEV_AUTH_FRESH_COOKIE_NAME])
      response.cookies.set(name, "", {
        maxAge: 0,
        httpOnly: true,
        sameSite: "lax",
        path: "/",
      });
    return response;
  }

  // "Mark as paid (₦0 test payment)": lets the fresh test intern past the
  // acceptance fee without Paystack, doing what a successful payment does.
  if (action === "pay") {
    if (!(await getDevelopmentFreshId()))
      return NextResponse.json(
        { error: "Start fresh as a new intern first." },
        { status: 400 },
      );
    const userId = await ensureDevelopmentUser(RoleName.INTERN);
    const prisma = getPrisma();
    const application = await prisma.internshipApplication.findFirst({
      where: { studentId: userId, status: { not: "REMOVED" } },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });
    if (!application)
      return NextResponse.redirect(
        new URL("/dev/auth?pay=none", request.url),
        303,
      );
    await prisma.internshipPayment.upsert({
      where: { applicationId: application.id },
      create: {
        applicationId: application.id,
        reference: `dev-auth-${application.id}`,
        amount: 0,
        status: "PAID",
        paidAt: new Date(),
      },
      update: { status: "PAID", paidAt: new Date() },
    });
    await settleLearningModeOnPayment(application.id);
    await activatePromotion(application.id);
    return NextResponse.redirect(
      new URL("/internship/dashboard/office", request.url),
      303,
    );
  }

  // "Start fresh as a new intern": a brand-new test intern each time, with
  // no onboarding, exam or payment done, to walk the journey from the start.
  const fresh = action === "fresh";
  const role = fresh
    ? RoleName.INTERN
    : getValidatedDevelopmentRole(formData.get("role"));

  if (!role) {
    return NextResponse.json(
      { error: "Invalid development role." },
      { status: 400 },
    );
  }

  const response = NextResponse.redirect(
    new URL(
      `/api/dev/auth/redirect?role=${encodeURIComponent(role)}`,
      request.url,
    ),
    303,
  );

  response.cookies.set(DEV_AUTH_COOKIE_NAME, role, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: false,
    maxAge: 60 * 60 * 24 * 7,
  });
  response.cookies.set(
    DEV_AUTH_FRESH_COOKIE_NAME,
    fresh ? randomBytes(4).toString("hex") : "",
    {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: false,
      maxAge: fresh ? 60 * 60 * 24 * 7 : 0,
    },
  );

  return response;
}
