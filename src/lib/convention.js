export const CONVENTION_ZONE = "Australia/Sydney";
const partsFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: CONVENTION_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const parts = (instant) =>
  Object.fromEntries(
    partsFormatter
      .formatToParts(new Date(instant))
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  );
const key = (value) =>
  `${value.year}-${value.month}-${value.day}T${value.hour}:${value.minute}`;
// Calendar dates and wall times are Sydney values, never browser-local/UTC dates.
// At an autumn fold choose the earlier occurrence; nonexistent spring-forward times are rejected.
export function sydneyInstant(date, time = "12:00") {
  const target = `${date}T${time}`,
    anchor = Date.parse(target + ":00Z");
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(target) ||
    !Number.isFinite(anchor)
  )
    throw Error("Invalid calendar date or time.");
  const candidates = [];
  for (const step of [-86400000, 0, 86400000]) {
    const sample = anchor + step;
    const offset = Date.parse(key(parts(sample)) + ":00Z") - sample;
    const candidate = anchor - offset;
    if (key(parts(candidate)) === target) candidates.push(candidate);
  }
  if (!candidates.length)
    throw Error("This local time does not exist in Australia/Sydney.");
  return new Date(Math.min(...candidates));
}
/** @param {string} date @param {Intl.DateTimeFormatOptions} options */
export function formatSydneyDate(date, options = { dateStyle: "long" }) {
  return new Intl.DateTimeFormat("en-AU", {
    ...options,
    timeZone: CONVENTION_ZONE,
  }).format(sydneyInstant(date));
}
export function formatSydneyTime(date, time) {
  return new Intl.DateTimeFormat("en-AU", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: CONVENTION_ZONE,
  }).format(sydneyInstant(date, time));
}
