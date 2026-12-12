import { CONVENTION_ZONE, sydneyInstant } from "./convention.js";

const localParts = new Intl.DateTimeFormat("en-AU", {
  timeZone: CONVENTION_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
  timeZoneName: "longOffset",
});

/** @param {unknown} source */
export function eventDate(source) {
  if (typeof source !== "string") return undefined;
  const match =
    /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2})(?::(\d{2})(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/.exec(
      source,
    );
  if (!match) return undefined;
  const [, day, time, seconds = "00", fraction = "", offset] = match;
  try {
    // Validate the calendar day even when the timestamp has an explicit offset.
    sydneyInstant(day);
    if (!time) {
      return {
        labelDate: sydneyInstant(day),
        startsAt: sydneyInstant(day, "00:00").getTime(),
        expiresAt: sydneyInstant(day, "23:59").getTime() + 59999,
        value: day,
        timed: false,
      };
    }
    if (
      Number(time.slice(0, 2)) > 23 ||
      Number(time.slice(3)) > 59 ||
      Number(seconds) > 59
    )
      return undefined;
    const instant = offset
      ? new Date(source)
      : new Date(
          sydneyInstant(day, time).getTime() +
            Number(seconds + fraction) * 1000,
        );
    const parts = Object.fromEntries(
      localParts.formatToParts(instant).map(({ type, value }) => [type, value]),
    );
    const zone = parts.timeZoneName.replace("GMT", "").replace("−", "-");
    const millis = instant.toISOString().slice(19, 23);
    const value = `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}${millis === ".000" ? "" : millis}${zone}`;
    return {
      labelDate: instant,
      startsAt: instant.getTime(),
      expiresAt: instant.getTime(),
      value,
      timed: true,
    };
  } catch {
    return undefined;
  }
}

/** @template {{ data: { draft: boolean; date?: ReturnType<typeof eventDate>; endDate?: ReturnType<typeof eventDate> } }} T
 * @param {T[]} events
 * @param {number} now
 */
export function upcomingEvents(events, now = Date.now()) {
  return events
    .flatMap((event) => {
      const { draft, date, endDate } = event.data;
      if (draft || !date) return [];
      const end =
        endDate && endDate.expiresAt >= date.startsAt ? endDate : date;
      return end.expiresAt >= now ? [{ event, start: date.startsAt }] : [];
    })
    .sort((a, b) => a.start - b.start)
    .slice(0, 3)
    .map(({ event }) => event);
}
