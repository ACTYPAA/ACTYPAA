import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  programmeSchema,
  programmeIssues,
  assertProgrammeDates,
} from "../src/lib/programme.js";
import { sydneyInstant } from "../src/lib/convention.js";
import { validateProgramme } from "../worker/settings/programme.js";
import { settingsApi } from "../worker/settings/api.js";
const settings = JSON.parse(
  await readFile(new URL("../src/data/site.json", import.meta.url)),
);
const convention = {
  startDate: "2027-11-19",
  startTime: "18:00",
  endDate: "2027-11-21",
  endTime: "12:00",
};
const session = (date = "2027-11-19", start = "18:00", end = "19:00") => ({
  id: "opening",
  title: "Opening fellowship",
  description: "",
  room: "Main hall",
  category: "meeting",
  date,
  start,
  end,
});
const programme = (...sessions) => ({
  demonstration: false,
  categories: { meeting: { label: "Meetings", colour: "#123456" } },
  sessions,
});
const issues = (sessions, bounds = convention) =>
  programmeIssues(programme(...sessions), bounds);
test("first-day opening restricts starts and last-day closing restricts ends", () => {
  const found = issues([
    session("2027-11-19", "17:59", "18:30"),
    {
      ...session("2027-11-21", "11:30", "12:01"),
      id: "closing",
      title: "Closing fellowship",
    },
  ]);
  assert.equal(found.length, 2);
  assert.deepEqual(found[0].fields, ["convention.startTime"]);
  assert.match(found[0].reason, /before the convention opens at 6:00 pm/);
  assert.match(found[0].reason, /19 November 2027/);
  assert.deepEqual(found[1].fields, ["convention.endTime"]);
  assert.match(found[1].reason, /after the convention closes at 12:00 pm/);
  assert.doesNotThrow(() =>
    assertProgrammeDates(
      programme(
        session("2027-11-19", "18:00", "19:00"),
        session("2027-11-21", "11:00", "12:00"),
      ),
      convention,
    ),
  );
});
test("intermediate days and unrestricted edges are not constrained by opening/closing clock times", () => {
  assert.deepEqual(
    issues([
      session("2027-11-20", "00:00", "23:59"),
      session("2027-11-19", "22:00", "23:59"),
      session("2027-11-21", "00:00", "01:00"),
    ]),
    [],
  );
});
test("same-day convention enforces both boundaries including exact equality", () => {
  const bounds = {
    ...convention,
    endDate: convention.startDate,
    endTime: "20:00",
  };
  assert.deepEqual(
    issues([session("2027-11-19", "18:00", "20:00")], bounds),
    [],
  );
  const found = issues([session("2027-11-19", "17:59", "20:01")], bounds);
  assert.equal(found.length, 1);
  assert.deepEqual(found[0].fields, [
    "convention.startTime",
    "convention.endTime",
  ]);
});
test("unconfirmed times impose no invented limits; either boundary may stand alone", () => {
  const sessions = [
    session("2027-11-19", "00:00", "01:00"),
    session("2027-11-21", "22:00", "23:59"),
  ];
  assert.deepEqual(
    issues(sessions, { ...convention, startTime: "", endTime: "" }),
    [],
  );
  assert.equal(issues(sessions, { ...convention, startTime: "" }).length, 1);
  assert.equal(issues(sessions, { ...convention, endTime: "" }).length, 1);
  assert.deepEqual(
    issues(sessions, {
      startDate: "",
      endDate: "",
      startTime: "",
      endTime: "",
    }),
    [],
  );
  assert.deepEqual(
    issues([session("2027-11-19", "00:00", "23:59")], {
      startDate: "2027-11-19",
      startTime: "",
      endDate: "",
      endTime: "",
    }),
    [],
  );
});
test("calendar dates outside the range still identify relevant settings fields", () => {
  assert.deepEqual(issues([session("2027-11-18")])[0].fields, [
    "convention.startDate",
  ]);
  assert.deepEqual(issues([session("2027-11-22")])[0].fields, [
    "convention.endDate",
  ]);
});
test("zero-duration and overnight sessions are explicitly rejected, including demonstration data", () => {
  for (const demonstration of [false, true]) {
    const zero = programme(session("2027-11-19", "18:00", "18:00"));
    zero.demonstration = demonstration;
    assert.match(
      programmeSchema.safeParse(zero).error.issues[0].message,
      /zero-duration/,
    );
    const overnight = programme(session("2027-11-19", "23:00", "01:00"));
    overnight.demonstration = demonstration;
    assert.match(
      programmeSchema.safeParse(overnight).error.issues[0].message,
      /Overnight sessions are not supported/,
    );
  }
});
test("invalid calendar dates, malformed clocks and nonexistent Sydney times are rejected even without confirmed convention dates", () => {
  for (const entry of [
    session("2027-02-30"),
    session("2027-11-19", "25:00", "26:00"),
    session("2027-10-03", "02:30", "03:30"),
    session("2027-10-03", "01:30", "02:30"),
  ]) {
    assert.equal(programmeSchema.safeParse(programme(entry)).success, false);
    assert.equal(issues([entry], { startDate: "" }).length, 1);
  }
});
test("spring-forward boundaries compare real Sydney instants without UTC calendar shifts", () => {
  const bounds = {
    startDate: "2027-10-03",
    startTime: "01:30",
    endDate: "2027-10-03",
    endTime: "03:30",
  };
  assert.deepEqual(
    issues([session("2027-10-03", "01:30", "03:30")], bounds),
    [],
  );
  assert.equal(
    +sydneyInstant("2027-10-03", "03:30") -
      sydneyInstant("2027-10-03", "01:30"),
    3600000,
  );
  assert.match(
    issues([session("2027-10-03", "01:00", "03:00")], bounds)[0].reason,
    /before the convention opens/,
  );
  assert.match(
    issues([session("2027-10-03", "03:00", "04:00")], bounds)[0].reason,
    /after the convention closes/,
  );
});
test("autumn ambiguous times consistently use the earlier occurrence for sessions and boundaries", () => {
  const bounds = {
    startDate: "2027-04-04",
    startTime: "02:15",
    endDate: "2027-04-04",
    endTime: "02:45",
  };
  assert.equal(
    sydneyInstant("2027-04-04", "02:15").toISOString(),
    "2027-04-03T15:15:00.000Z",
  );
  assert.deepEqual(
    issues([session("2027-04-04", "02:15", "02:45")], bounds),
    [],
  );
  assert.equal(
    issues([session("2027-04-04", "02:00", "02:45")], bounds).length,
    1,
  );
  assert.equal(
    issues([session("2027-04-04", "02:15", "03:00")], bounds).length,
    1,
  );
  assert.equal(
    programmeSchema.safeParse(
      programme(session("2027-04-04", "01:30", "03:00")),
    ).success,
    true,
  );
});
test("official time conflicts block publication with named field feedback; examples still require acknowledgement", () => {
  const data = programme(session("2027-11-19", "17:00", "19:00"));
  assert.throws(
    () => validateProgramme(data, convention, true),
    (error) =>
      error.status === 400 &&
      error.fields[0].path === "convention.startTime" &&
      /Opening fellowship/.test(error.fields[0].message),
  );
  assert.throws(
    () =>
      validateProgramme({ ...data, demonstration: true }, convention, false),
    /Demonstration/,
  );
  assert.doesNotThrow(() =>
    validateProgramme({ ...data, demonstration: true }, convention, true),
  );
});
test("settings API returns programme time conflicts beside the affected fields", async () => {
  const sha = "a".repeat(40),
    next = structuredClone(settings);
  next.convention = { ...next.convention, ...convention };
  const provider = {
    read: async () => ({ settings, sha }),
    save: async () =>
      validateProgramme(
        programme(session("2027-11-19", "17:00", "19:00")),
        convention,
        false,
      ),
  };
  const response = await settingsApi(
    new Request("https://example.com/api/admin/settings", {
      method: "PUT",
      headers: {
        Origin: "https://example.com",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ sha, settings: next }),
    }),
    {},
    provider,
  );
  assert.equal(response.status, 400);
  const result = await response.json();
  assert.equal(result.fields[0].path, "convention.startTime");
  assert.match(result.error, /Opening fellowship/);
});

test("incomplete convention input is left to settings validation without crashing programme feedback", () => {
  for (const startDate of ["2027-02-30", "2027-", ""]) {
    assert.doesNotThrow(() =>
      issues([session()], { ...convention, startDate }),
    );
  }
  assert.doesNotThrow(() =>
    issues([session()], { ...convention, endDate: "2027-02-30" }),
  );
});
