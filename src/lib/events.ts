import type { CollectionEntry } from "astro:content";
import { canonicalUrl } from "../data/site-identity.mjs";
import {
  eventDescription,
  organisationIdentity,
  plainText,
  productionImage,
  schemaContext,
} from "./seo";
import { CONVENTION_ZONE } from "./convention.js";

type EventEntry = CollectionEntry<"events">;

export const eventPath = (id: string) => `/events/${id}/`;

export const publishedEvents = (events: EventEntry[]) =>
  events.filter(({ data }) => !data.draft);

export function formatEventDate(date: NonNullable<EventEntry["data"]["date"]>) {
  return new Intl.DateTimeFormat("en-AU", {
    dateStyle: "long",
    ...(date.timed ? { timeStyle: "short" } : {}),
    timeZone: CONVENTION_ZONE,
  }).format(date.labelDate);
}

export function eventData(event: EventEntry) {
  const { data, id, body } = event;
  if (data.draft || !data.date) return undefined;

  const url = canonicalUrl(eventPath(id)).href;
  const end = data.endDate;
  const location = data.location && plainText(data.location);
  const address = data.venueAddress && plainText(data.venueAddress);
  const image = productionImage(data.image);

  return {
    "@context": schemaContext,
    "@type": "Event",
    "@id": url + "#event",
    url,
    name: data.title,
    description: eventDescription(data, body),
    startDate: data.date.value,
    endDate: end && end.expiresAt >= data.date.startsAt ? end.value : undefined,
    location:
      location && address
        ? {
            "@type": "Place",
            name: location,
            address: { "@type": "PostalAddress", name: address },
          }
        : location || undefined,
    eventAttendanceMode:
      location && address
        ? schemaContext + "/OfflineEventAttendanceMode"
        : undefined,
    image: image?.href,
    potentialAction: data.registrationUrl
      ? { "@type": "RegisterAction", target: data.registrationUrl }
      : undefined,
    organizer: organisationIdentity,
  };
}
