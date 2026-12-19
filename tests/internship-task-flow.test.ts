import assert from "node:assert/strict";
import test from "node:test";
import { compareWeekOrder } from "../lib/internship-task-order";

test("a week's core assignment leads into My Office, then the Practice Lab", () => {
  const tasks = [
    { title: "Practice Lab: build the feature", opensWeek: 1, labScenarioId: "lab-1", officeLifeDay: null },
    { title: "Workday 1 in My Office", opensWeek: 1, labScenarioId: null, officeLifeDay: 1 },
    { title: "Build the core skill", opensWeek: 1, labScenarioId: null, officeLifeDay: null },
  ];
  assert.deepEqual(tasks.sort(compareWeekOrder).map((task) => task.title), [
    "Build the core skill",
    "Workday 1 in My Office",
    "Practice Lab: build the feature",
  ]);
});
