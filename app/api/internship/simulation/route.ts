import { readJson, requireSimulationLearner, str } from "@/lib/simulation/api";
import { noticeFor } from "@/lib/simulation/profile";
import { parseInterview } from "@/lib/simulation/interview";
import { chooseCompany, companyCard, companyOption, isHired, listCompanies, parsePersonas } from "@/lib/simulation/server";
import { getPrisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

// GET: for My Office: the learner's company, role, status and identity, or
// the companies to choose from. POST: choose a company (until the interview
// in My Office hires them).

export async function GET() {
  const auth = await requireSimulationLearner();
  if ("response" in auth) return auth.response;
  const { state } = auth;
  if (!state.application) return Response.json({ enabled: true, application: null });
  const track = state.application.program.name;
  const sim = state.simulation;
  const interview = parseInterview(sim?.interview);
  const choosing = !sim || sim.status === "CHOSEN";
  const companies = choosing ? await listCompanies({ includeId: sim?.companyId }) : [];
  const unread = sim ? await getPrisma().simMessage.count({ where: { simulationId: sim.id, direction: "IN", readAt: null } }) : 0;
  return Response.json({
    enabled: true,
    application: { id: state.application.id, track, level: state.application.level.name },
    previousCompanySlug: state.previousCompanySlug,
    companies: companies.map((company) => companyOption(company, track, state.application!.level.rank, noticeFor(company))),
    simulation: sim && state.company && state.role
      ? {
          status: sim.status,
          company: { ...companyCard(state.company, track), notice: noticeFor(state.company) },
          role: state.role,
          staffId: sim.staffId,
          simEmail: sim.simEmail,
          personas: parsePersonas(sim.personas),
          hiredAt: sim.hiredAt,
          hired: isHired(sim.status),
          interview: interview ? { attempts: interview.attempts } : null,
          unread,
        }
      : null,
  });
}

export async function POST(request: Request) {
  const auth = await requireSimulationLearner();
  if ("response" in auth) return auth.response;
  const { userId, state } = auth;
  const body = await readJson(request);
  if (!state.application) return Response.json({ error: "No active internship." }, { status: 400 });
  if (body.action === "choose") {
    const result = await chooseCompany(userId, state.application.id, str(body.slug, 80), { noticeAccepted: body.noticeAccepted === true, source: str(body.source, 40) || "dashboard" });
    return "error" in result ? Response.json({ error: result.error }, { status: result.status }) : Response.json(result);
  }
  return Response.json({ error: "Unknown action." }, { status: 400 });
}
