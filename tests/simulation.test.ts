import assert from "node:assert/strict";
import test from "node:test";

import { SIMULATION_COMPANIES } from "../data/simulation-companies";
import { canMove, columnFor, onBoard, parseStarted } from "../lib/simulation/board";
import { gradeByRules, interviewQuestions, outcomeFor, parseInterview, HIRE_SCORE } from "../lib/simulation/interview";
import { applicationMails, hiringMails, incidentMail, levelCompleteMails, taskAssignedMail, taskFeedbackMail } from "../lib/simulation/mail";
import { isSimAddress, noticeFor, parseCompanyProfile, simDomain, SCENARIO_GROUPS } from "../lib/simulation/profile";
import { readinessFor, readinessReport, taskPercent } from "../lib/simulation/readiness";
import { recommend } from "../lib/simulation/recommend";
import { buildRoleProfile, buildTaskBrief, personasFor, roleTitle, simEmailFor, staffIdFor, type SimCompany } from "../lib/simulation/role";
import { rethemeOfficeLife } from "../lib/simulation/office-life";
import { SIMULATION_WORK, stakeholderRole } from "../data/simulation-clients";
import { CURRICULUM } from "../lib/curriculum";
import { defaultOfficeLifeContent } from "../lib/office-life/content";
import { inSentence, taskCompetencies, trackFamily } from "../lib/simulation/tracks";

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const TRACKS = ["Front-End Development", "Back-End Engineering", "WordPress Development", "Digital Marketing", "Social Media Marketing", "AI for Content Creation", "AI Automation", "Virtual Assistant", "Cybersecurity"];

const companies: SimCompany[] = SIMULATION_COMPANIES.map((seed) => {
  const profile = parseCompanyProfile(seed.profile);
  assert.ok(profile, `${seed.slug} profile must validate`);
  return { slug: seed.slug, name: seed.name, region: seed.region, sector: seed.sector, tagline: seed.tagline, accentColor: seed.accentColor, profile };
});
const paystack = companies.find((company) => company.slug === "paystack")!;

test("seed: the ten launch companies, unique slugs, valid profiles and sources", () => {
  assert.deepEqual(
    SIMULATION_COMPANIES.map((c) => c.slug).sort(),
    ["chowdeck", "flutterwave", "google", "gtbank", "jumia", "meta", "microsoft", "moniepoint", "paystack", "salesforce"],
  );
  for (const seed of SIMULATION_COMPANIES) {
    assert.match(seed.slug, /^[a-z0-9-]+$/);
    assert.match(seed.accentColor, /^#[0-9a-f]{6}$/i);
    assert.ok(seed.sourceUrls.length > 0, `${seed.slug} lists sources`);
    for (const url of seed.sourceUrls) assert.match(url, /^https:\/\//);
    const profile = parseCompanyProfile(seed.profile)!;
    for (const group of SCENARIO_GROUPS) {
      assert.ok(profile.scenarios[group]?.length, `${seed.slug} has ${group} scenarios`);
      assert.ok(profile.caseQuestions[group]?.length, `${seed.slug} has ${group} case questions`);
    }
    assert.ok(profile.incidents.length > 0);
  }
});

test("role profiles exist for every company and track, with emphasis-weighted competencies", () => {
  for (const company of companies) for (const track of TRACKS) {
    const role = buildRoleProfile(company, track, 2);
    assert.ok(role.title.includes(company.name), role.title);
    assert.ok(role.competencies.length >= 3, `${company.slug} ${track}`);
    assert.ok(role.sampleTasks.length > 0);
    assert.equal(role.sampleWeek.length, 5);
    for (const competency of role.competencies) assert.ok([1, 1.5].includes(competency.weight));
    assert.ok(role.readinessBar.length > 0);
    assert.ok(role.summary.startsWith(`${company.name} is a`), role.summary);
    assert.doesNotMatch(role.summary, /\bAs a [aeiou]/i, role.summary);
  }
  assert.match(roleTitle(paystack, "Front-End Development", 1), /Intern, Paystack$/);
  assert.notEqual(roleTitle(paystack, "Front-End Development", 1), roleTitle(paystack, "Front-End Development", 5));
});

test("briefs are deterministic and grounded in the company", () => {
  const personas = personasFor(paystack, "Front-End Development", "Checkout", "user-1");
  const task = { id: "t1", title: "Build a responsive pricing page", description: "Make it work on mobile.", dueDate: new Date("2026-12-18T12:00:00Z") };
  const now = new Date("2026-12-14T09:00:00Z");
  const a = buildTaskBrief(paystack, "Front-End Development", personas, task, now);
  const b = buildTaskBrief(paystack, "Front-End Development", personas, task, now);
  assert.deepEqual(a, b);
  assert.equal(a.from.name, personas.manager.name);
  assert.ok(a.competencies.length > 0 && a.competencies.length <= 3);
  assert.ok(a.constraints.some((line) => /confidential|customer data|card/i.test(line)), "payments companies carry a confidentiality constraint");
  const far = buildTaskBrief(paystack, "Front-End Development", personas, { ...task, dueDate: new Date("2027-03-01") }, now);
  assert.match(far.deadlineLabel, /your pace/);
});

test("identity: sim email domain, staff ID format, personas on the sim domain", () => {
  assert.equal(simDomain("paystack"), "paystack.sim.sabirole.com");
  assert.equal(simEmailFor("Adaeze Okafor", "paystack"), "adaeze.okafor@paystack.sim.sabirole.com");
  assert.equal(simEmailFor("Adaeze Okafor", "paystack", 1), "adaeze.okafor2@paystack.sim.sabirole.com");
  assert.equal(simEmailFor("", "paystack"), "intern@paystack.sim.sabirole.com");
  assert.match(staffIdFor("paystack", "u1"), /^SR-PAY-\d{5}$/);
  assert.notEqual(staffIdFor("paystack", "u1"), staffIdFor("paystack", "u1", 1));
  assert.ok(isSimAddress("adaeze.okafor@paystack.sim.sabirole.com"));
  for (const bad of ["someone@gmail.com", "x@paystack.com", "x@sim.sabirole.com.evil.com", "x@paystack.sim.sabirole.com>"]) assert.ok(!isSimAddress(bad), bad);
  // Every seed gives real, distinct names (a negative index once gave "Funmi undefined").
  for (let n = 0; n < 2000; n++) {
    const personas = personasFor(paystack, TRACKS[n % TRACKS.length], "Checkout", `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`);
    for (const persona of Object.values(personas)) assert.match(persona.name, /^[A-Z][a-z]+ [A-Z][a-z]+$/, persona.name);
    assert.equal(new Set(Object.values(personas).map((p) => p.name.split(" ")[0])).size, 4, JSON.stringify(personas));
  }
  for (const company of companies) {
    const personas = personasFor(company, "Digital Marketing", "Growth", "seed");
    for (const persona of Object.values(personas)) assert.ok(isSimAddress(persona.email), persona.email);
  }
});

test("every mail is between simulation addresses only", () => {
  const role = buildRoleProfile(paystack, "Front-End Development", 2);
  const personas = personasFor(paystack, "Front-End Development", role.team, "u1");
  const questions = interviewQuestions(paystack, "Front-End Development");
  const attempt = gradeByRules(paystack, "Front-End Development", questions, questions.map(() => "short"));
  const brief = buildTaskBrief(paystack, "Front-End Development", personas, { id: "t1", title: "Task" });
  const mails = [
    ...applicationMails(paystack, role, personas, "Ada"),
    ...hiringMails(paystack, role, personas, "Ada", "SR-PAY-12345", "ada@paystack.sim.sabirole.com", attempt),
    taskAssignedMail(paystack, personas, "Ada", { id: "t1", title: "Task" }, brief),
    taskFeedbackMail(paystack, personas, "Ada", { id: "t1", title: "Task", status: "Changes requested", submittedAt: "2026-12-14T00:00:00Z", feedback: "Fix it", scoreLabel: "6/10" }),
    incidentMail(paystack, personas, "Ada", paystack.profile.incidents[0], "level-novice"),
    ...levelCompleteMails(paystack, personas, "Ada", "level-novice", "Close."),
  ];
  const keys = new Set<string>();
  for (const mail of mails) {
    assert.ok(isSimAddress(mail.from.email), mail.from.email);
    assert.ok(!keys.has(mail.templateKey), `duplicate key ${mail.templateKey}`);
    keys.add(mail.templateKey);
    assert.doesNotMatch(mail.body, /guarantee(d)? (a )?job|you will be employed/i);
  }
  assert.ok(keys.has("development-plan"), "a low interview score gets a development plan mail");
});

test("interview: five questions, never a hard reject, coaching when below the bar", () => {
  const questions = interviewQuestions(paystack, "Back-End Engineering");
  assert.equal(questions.length, 5);
  assert.deepEqual(questions.map((q) => q.kind).sort(), ["case", "motivation", "skill", "skill", "values"]);
  assert.equal(outcomeFor(HIRE_SCORE), "HIRED");
  assert.equal(outcomeFor(0), "HIRED_WITH_PLAN");
  const weak = gradeByRules(paystack, "Back-End Engineering", questions, questions.map(() => "I don't know"));
  assert.equal(weak.outcome, "HIRED_WITH_PLAN");
  assert.ok(weak.coaching.length > 0);
  const longAnswer = `For example, I would first, then check ${paystack.profile.vocabulary.slice(0, 2).join(" and ")}. ` + "I explain the steps clearly to the customer and the team. ".repeat(12);
  const strong = gradeByRules(paystack, "Back-End Engineering", questions, questions.map(() => longAnswer));
  assert.equal(strong.outcome, "HIRED");
  assert.equal(strong.coaching.length, 0);
  assert.ok(Object.keys(strong.competencyScores).length > 0);
  assert.deepEqual(parseInterview({ questions, attempts: [strong] })?.attempts[0].score, strong.score);
  assert.equal(parseInterview("nonsense"), null);
});

test("board: columns follow real grading status; learners only move to do <-> in progress", () => {
  const base = { id: "t", officeLife: null, window: "OPEN" } as never as Parameters<typeof columnFor>[0];
  const none = new Set<string>();
  assert.equal(columnFor({ ...base, status: "Passed" }, none), "DONE");
  assert.equal(columnFor({ ...base, status: "Changes requested" }, none), "NEEDS_REVISION");
  assert.equal(columnFor({ ...base, status: "Submitted" }, none), "IN_REVIEW");
  assert.equal(columnFor({ ...base, status: "Under review" }, none), "IN_REVIEW");
  assert.equal(columnFor({ ...base, status: "Not submitted" }, none), "TODO");
  assert.equal(columnFor({ ...base, status: "Not submitted" }, new Set(["t"])), "IN_PROGRESS");
  assert.ok(canMove("TODO", "IN_PROGRESS") && canMove("IN_PROGRESS", "TODO"));
  for (const to of ["IN_REVIEW", "NEEDS_REVISION", "DONE"] as const) assert.ok(!canMove("IN_PROGRESS", to));
  assert.ok(!canMove("DONE", "TODO"));
  assert.ok(!onBoard({ window: "OPEN", status: "Not included", submittedAt: null } as never));
  assert.ok(!onBoard({ window: "UPCOMING", status: "Not submitted", submittedAt: null } as never));
  assert.deepEqual([...parseStarted({ started: ["a", 1, "b"] })], ["a", "b"]);
  assert.equal(parseStarted(null).size, 0);
});

test("readiness: honest thresholds, task evidence outweighs the interview", () => {
  const competency = { key: "k", name: "K", bar: "", companyBar: "bar", weight: 1 };
  assert.equal(readinessFor(competency, []).level, "BUILDING");
  assert.equal(readinessFor(competency, [{ competencyKey: "k", source: "interview", taskId: null, score: 95 }]).level, "CLOSE");
  const ready = readinessFor(competency, [
    { competencyKey: "k", source: "task:1", taskId: "1", score: 80 },
    { competencyKey: "k", source: "task:2", taskId: "2", score: 78 },
    { competencyKey: "k", source: "interview", taskId: null, score: 40 },
  ]);
  assert.equal(ready.average, 71); // (80*2 + 78*2 + 40) / 5
  assert.equal(ready.level, "CLOSE");
  assert.equal(readinessFor(competency, [{ competencyKey: "k", source: "task:1", taskId: "1", score: 90 }, { competencyKey: "k", source: "task:2", taskId: "2", score: 80 }]).level, "READY");
  assert.equal(readinessFor(competency, [{ competencyKey: "k", source: "task:1", taskId: "1", score: 30 }]).level, "BUILDING");
  assert.match(readinessReport([competency], []).summary, /Still building/);
  assert.equal(taskPercent(null, 100), null);
  assert.equal(taskPercent(45, 50), 90);
});

test("recommendations and notices", () => {
  const cards = companies.map((c) => ({ slug: c.slug, name: c.name, region: c.region, sector: c.sector, emphasis: c.profile.emphasis }));
  assert.equal(recommend(cards, { employer: "global", industry: "tech" })[0].region === "Nigeria", false);
  assert.ok(["paystack", "flutterwave", "moniepoint", "gtbank"].includes(recommend(cards, { industry: "money" })[0].slug));
  assert.equal(recommend(cards, {}).length, cards.length);
  const notice = noticeFor({ name: "Paystack" });
  assert.match(notice, /Paystack/);
  assert.match(notice, /not|no /i);
});

test("competency names mid-sentence keep their acronyms", () => {
  assert.equal(inSentence("Integrations and APIs"), "integrations and APIs");
  assert.equal(inSentence("SEO and content"), "SEO and content");
  assert.equal(inSentence("Process mapping"), "process mapping");
  for (const company of companies) for (const track of TRACKS) assert.doesNotMatch(buildRoleProfile(company, track).readinessBar, /\bapis\b|\bseo\b/, track);
});

test("tracks and task competencies", () => {
  assert.equal(trackFamily("Front-End Development"), "frontend");
  assert.equal(trackFamily("Back-End Engineering"), "backend");
  assert.equal(trackFamily("AI Automation"), "automation");
  const picked = taskCompetencies("Front-End Development", "Make the page accessible", "Add alt text and keyboard focus");
  assert.ok(picked.length > 0 && picked.length <= 3);
});

test("office life retheme swaps the company everywhere", () => {
  const content = defaultOfficeLifeContent("Front-End Development", "Novice");
  const oldName = content.company.name;
  const out = rethemeOfficeLife(content, { slug: "paystack", name: "Paystack", tagline: "Payments for Africa." });
  assert.equal(out.company.name, "Paystack");
  assert.equal(out.company.domain, "paystack.sim.sabirole.com");
  const text = JSON.stringify(out.workdays);
  assert.ok(!text.includes(oldName), "old company name is gone");
  assert.ok(!text.includes(content.company.domain), "old domain is gone");
});

test("the work is for the company itself: its own product, asked for by its own team, and no practice client is left", () => {
  const LEVELS = ["Beginner", "Novice", "Intermediate", "Advanced", "Professional"] as const;
  for (const seed of SIMULATION_COMPANIES)
    for (const track of TRACKS)
      for (const level of LEVELS) {
        const content = defaultOfficeLifeContent(track, level);
        const out = rethemeOfficeLife(content, { slug: seed.slug, name: seed.name, tagline: seed.tagline }, level, track);
        const label = `${seed.slug} / ${track} / ${level}`;
        const work = SIMULATION_WORK[seed.slug][level];
        assert.equal(out.clientCompany, work.team, label);
        assert.ok(out.project.endsWith(`for ${work.product}`), `${label}: ${out.project}`);
        assert.equal(out.cast.client.role, `${stakeholderRole(track)}, ${work.team}`, label);
        assert.ok(out.cast.client.email.endsWith(`@${seed.slug}.sim.sabirole.com`), `${label}: ${out.cast.client.email}`);
        assert.match(out.clientCompany, /team$/, `${label}: simulated team label`);
        const text = JSON.stringify(out);
        const courseLevel = CURRICULUM.find((item) => item.track === track)?.levels.find((item) => item.name === level);
        for (const week of courseLevel?.weeks ?? []) {
          const officeDay = out.workdays.find((day) => day.day === week.week);
          assert.ok(officeDay, label + ": Week " + week.week + " Office Life day exists");
          const dayText = JSON.stringify(officeDay);
          assert.ok(dayText.includes(week.topic), label + ": Week " + week.week + " topic is in Office Life");
        }
        assert.doesNotMatch(text, /Prepare discovery questions|Understanding the client/i, label + ": no unrelated legacy discovery script");
        const oldFirst = content.cast.client.name.replace(/^Dr /, "").split(" ")[0];
        const newFirst = out.cast.client.name.split(" ")[0];
        for (const gone of [content.clientCompany, content.clientBusiness, content.cast.client.name, content.cast.client.email, ...(oldFirst === newFirst || (Object.values(content.cast).some((person) => person.id !== "client" && person.name.split(" ")[0] === oldFirst)) ? [] : [oldFirst])])
          if (!`${work.team} ${work.product}`.includes(gone)) assert.ok(!new RegExp(`\\b${escapeRegExp(gone)}\\b`).test(text), `${label}: "${gone}" is gone`);
        assert.ok(!/bakery|cakes?\b|\bclient's company\b/i.test(JSON.stringify(out.workdays)), `${label}: no practice client`);
        assert.ok(!text.includes(`${work.product} for ${work.product}`) && !text.includes(`for ${work.product} for `), `${label}: reads once, not "for X for X"`);
        // The requester is nobody else on the team.
        const others = (["ceo", "manager", "supporter", "challenger"] as const).map((id) => out.cast[id].name.split(" ")[0]);
        assert.ok(!others.includes(newFirst), `${label}: ${newFirst} is a new person`);
        // Hiring (the Beginner's first workday) is done by the company's people.
        for (const step of out.workdays[0].steps.filter((item) => item.id.startsWith("w1-") && level === "Beginner")) {
          if (step.kind === "inbox") assert.notEqual(step.from, "client", `${label} ${step.id}`);
          if (step.kind === "email") assert.ok(!step.to.includes("client"), `${label} ${step.id}`);
          if (step.kind === "meeting") assert.ok(!step.participants.includes("client"), `${label} ${step.id}`);
        }
      }
});

test("unfinished Company Simulation workdays refresh old saved copy; completed days stay historical", async () => {
  const { currentWorkdayForContent } = await import("../lib/office-life/server");
  const content = rethemeOfficeLife(defaultOfficeLifeContent("Front-End Development", "Beginner"), {
    slug: "chowdeck", name: "Chowdeck", tagline: "Delivery for everyone.",
  }, "Beginner", "Front-End Development");
  const current = content.workdays[0];
  const stale = { ...current, title: "A day at Lagos Lens Studio" };
  assert.equal(currentWorkdayForContent(content, current, stale), current);
  assert.equal(currentWorkdayForContent(content, current, stale, new Date("2026-01-01")).title, stale.title);
});

test("interview first: workday 1 opens with the company interview, unless it already has one", async () => {
  const { withInterviewFirst } = await import("../lib/office-life/server");
  const novice = withInterviewFirst(defaultOfficeLifeContent("Front-End Development", "Novice"), "Front-End Development", "Novice");
  const first = novice.workdays.find((day) => day.day === 1)!;
  assert.deepEqual(first.steps.slice(0, 2).map((step) => step.id), ["w1-company-invitation", "w1-company-interview"]);
  assert.equal(first.steps[1].kind === "meeting" && first.steps[1].meetingType, "interview");
  const beginner = defaultOfficeLifeContent("Front-End Development", "Beginner");
  assert.deepEqual(withInterviewFirst(beginner, "Front-End Development", "Beginner"), beginner, "Beginner keeps its own apply-and-interview day");
});
