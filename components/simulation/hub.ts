import type { PickerCompany } from "@/components/simulation/CompanyPicker";

// What /api/internship/simulation returns: the learner's company, role,
// status and identity, and the companies to choose from.

type Persona = { name: string; role: string; email: string };
type Attempt = {
  at: string;
  score: number;
  answers: string[];
  questionScores: { score: number; feedback: string }[];
  strengths: string[];
  improvements: string[];
  coaching: string[];
  outcome: "HIRED" | "HIRED_WITH_PLAN";
};
export type HubData = {
  enabled: boolean;
  application: { id: string; track: string; level: string } | null;
  previousCompanySlug?: string | null;
  companies?: PickerCompany[];
  simulation?: {
    status: "CHOSEN" | "APPLIED" | "HIRED" | "HIRED_WITH_PLAN" | "COMPLETED";
    company: PickerCompany;
    role: PickerCompany["role"] & { team: string };
    staffId: string | null;
    simEmail: string | null;
    personas: { manager: Persona; hr: Persona; it: Persona; buddy: Persona } | null;
    hiredAt: string | null;
    hired: boolean;
    interview: { attempts: Attempt[] } | null;
    unread: number;
  } | null;
};
