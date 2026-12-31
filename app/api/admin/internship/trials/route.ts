import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-guards";
import { trialStatus } from "@/lib/internship-trial";
import { getPrisma } from "@/lib/prisma";
import { REAL_USER } from "@/lib/real-user";

/** Everyone who has paid for the 7-day trial, newest first. */
export async function GET() {
  const adminId = await requireAdminApi();
  if (adminId instanceof NextResponse) return adminId;

  const trials = await getPrisma().internshipTrial.findMany({
    where: { status: "PAID", application: { student: REAL_USER } },
    orderBy: { paidAt: "desc" },
    include: {
      application: {
        select: {
          program: { select: { name: true } },
          level: { select: { name: true } },
          payment: { select: { status: true } },
          student: {
            select: {
              name: true,
              email: true,
              profile: { select: { firstName: true, lastName: true } },
            },
          },
        },
      },
    },
  });

  return NextResponse.json({
    trials: trials.map((trial) => {
      const { student, program, level, payment } = trial.application;
      return {
        id: trial.id,
        name:
          [student.profile?.firstName, student.profile?.lastName].filter(Boolean).join(" ") ||
          student.name ||
          "Unnamed intern",
        email: student.email,
        track: `${program.name} · ${level.name}`,
        paidAt: trial.paidAt?.toISOString() ?? null,
        endsAt: trial.endsAt?.toISOString() ?? null,
        status:
          payment?.status === "PAID"
            ? "Paid in full"
            : trial.refundedAt
              ? "Refunded"
              : trialStatus(trial) === "active"
                ? "On trial"
                : trial.completedAt
                  ? "Finished Week 2, not paid"
                  : "Time ended, not paid",
      };
    }),
  });
}
