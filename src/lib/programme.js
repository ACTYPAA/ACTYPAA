import { z } from "zod";
import {
  formatSydneyDate,
  formatSydneyTime,
  sydneyInstant,
} from "./convention.js";
const clock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
// A session has one calendar date. Crossing midnight needs a future explicit end-date field.
function sessionTiming(session) {
  if (!z.iso.date().safeParse(session.date).success)
    throw Error("The session date is invalid. Ask a maintainer to correct it.");
  if (
    !clock.safeParse(session.start).success ||
    !clock.safeParse(session.end).success
  )
    throw Error("Use valid session start and end times.");
  const start = sydneyInstant(session.date, session.start);
  const end = sydneyInstant(session.date, session.end);
  if (session.end < session.start)
    throw Error(
      "Overnight sessions are not supported. The end time must be later on the same day.",
    );
  if (end <= start)
    throw Error(
      "The session end time must be strictly later than its start time; zero-duration sessions are not allowed.",
    );
  return { start, end };
}
export const programmeSchema = z
  .object({
    demonstration: z.boolean().default(false),
    categories: z.record(
      z.string(),
      z
        .object({
          label: z.string().min(1).max(100),
          colour: z.string().regex(/^#[0-9a-f]{6}$/i),
        })
        .strict(),
    ),
    sessions: z
      .array(
        z
          .object({
            id: z.string().min(1).max(100),
            date: z.iso.date(),
            start: clock,
            end: clock,
            title: z.string().min(1).max(300),
            description: z.string().max(3000),
            room: z.string().max(200),
            category: z.string().min(1).max(100),
          })
          .strict(),
      )
      .max(500),
  })
  .strict()
  .superRefine((data, context) => {
    const ids = new Set();
    for (const [index, session] of data.sessions.entries()) {
      if (ids.has(session.id) || !data.categories[session.category])
        context.addIssue({
          code: "custom",
          path: ["sessions", index],
          message: "Session IDs must be unique and categories must exist.",
        });
      try {
        sessionTiming(session);
      } catch (error) {
        context.addIssue({
          code: "custom",
          path: ["sessions", index, "end"],
          message: `${session.title}: ${error.message}`,
        });
      }
      ids.add(session.id);
    }
  });
export function conventionDatesChanged(before, after) {
  return ["startDate", "endDate", "startTime", "endTime"].some(
    (key) => before[key] !== after[key],
  );
}
export function programmeIssues(programme, convention) {
  // Invalid/incomplete settings are reported by settingsSchema. Do not crash while typing.
  const boundary = (date, time) => {
    if (!date || !time) return null;
    try {
      return sydneyInstant(date, time);
    } catch {
      return null;
    }
  };
  const lastDate = convention.endDate || convention.startDate;
  const confirmedRange =
    z.iso.date().safeParse(convention.startDate).success &&
    z.iso.date().safeParse(lastDate).success;
  const opening = boundary(convention.startDate, convention.startTime);
  const closing = boundary(lastDate, convention.endTime);
  return programme.sessions.flatMap((session) => {
    const reasons = [],
      fields = [];
    let timing;
    try {
      timing = sessionTiming(session);
    } catch (error) {
      reasons.push(error.message);
    }
    if (timing && confirmedRange) {
      if (session.date < convention.startDate) {
        reasons.push(
          `This session is before the convention begins on ${formatSydneyDate(convention.startDate)}.`,
        );
        fields.push("convention.startDate");
      } else if (session.date > lastDate) {
        reasons.push(
          `This session is after the convention ends on ${formatSydneyDate(lastDate)}.`,
        );
        fields.push("convention.endDate");
      } else {
        if (opening && timing.start < opening) {
          reasons.push(
            `Starts at ${formatSydneyTime(session.date, session.start)}, before the convention opens at ${formatSydneyTime(convention.startDate, convention.startTime)} on ${formatSydneyDate(convention.startDate)} (Canberra time).`,
          );
          fields.push("convention.startTime");
        }
        if (closing && timing.end > closing) {
          reasons.push(
            `Ends at ${formatSydneyTime(session.date, session.end)}, after the convention closes at ${formatSydneyTime(lastDate, convention.endTime)} on ${formatSydneyDate(lastDate)} (Canberra time).`,
          );
          fields.push("convention.endTime");
        }
      }
    }
    let dateLabel;
    try {
      dateLabel = formatSydneyDate(session.date);
    } catch {
      dateLabel = "Invalid session date";
    }
    return reasons.length
      ? [
          {
            id: session.id,
            title: session.title,
            date: session.date,
            dateLabel,
            reason: reasons.join(" "),
            fields,
          },
        ]
      : [];
  });
}
export function assertProgrammeDates(programme, convention) {
  const issues = programmeIssues(programme, convention);
  if (!programme.demonstration && issues.length)
    throw Error(
      `Programme sessions conflict with the convention schedule: ${issues.map((item) => `${item.title} (${item.dateLabel}): ${item.reason}`).join("; ")}`,
    );
}
export function programmeDays(sessions) {
  return [...new Set(sessions.map((session) => session.date))]
    .sort()
    .map((date) => ({
      id: date,
      date,
      label: formatSydneyDate(date, { weekday: "long" }),
    }));
}
