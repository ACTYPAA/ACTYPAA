# Convention and programme rules

For developers and committee members changing dates. Overall dates are edited through Site Settings; individual sessions are maintained in source.

## Convention and programme dates

Overall dates, times and the unconfirmed date announcement have one source: **Site Settings → Convention information**. Homepage, convention page and programme use the same date formatter and document. Calendar dates and wall times use `Australia/Sydney`, independent of the reader's timezone. Nonexistent spring-forward times are rejected; ambiguous autumn times use the earlier occurrence.

Programme documents marked `demonstration: true` contain illustrative sessions; the public programme labels them and their day navigation accordingly, never as confirmed convention details. The deterministic programme test fixture remains illustrative independently of the live schedule. Date changes that differ from demonstration sessions list affected titles/dates and require an explicit acknowledgement during review. This acknowledgement is not stored as a setting. A source maintainer must replace the fixtures and set `demonstration: false` before publishing a confirmed schedule.

For an official programme, each session must fall inside the inclusive configured start/end dates (a missing end means a single day). If an opening time is set, first-day sessions cannot start before it; if a closing time is set, last-day sessions cannot finish after it. Starting exactly at opening or ending exactly at closing is allowed. Intermediate days are unrestricted by those clock times. Blank times impose no clock-time restriction. Date/time conflicts identify the affected sessions beside the relevant settings fields and during review, using readable dates and Canberra local times.

Sessions must end strictly after they start on the same day. Zero-duration and overnight sessions are rejected; the current data model has no session end-date field. Invalid dates, malformed times and nonexistent spring-forward times are rejected even for demonstration data. All duration and boundary comparisons use actual Sydney instants. Ambiguous autumn times consistently mean the earlier occurrence for both sessions and convention boundaries; selecting the second occurrence is not currently supported. No session is automatically moved or shortened. With unconfirmed dates, the official schedule is hidden rather than displaying placeholder dates. Official sessions outside date/time boundaries block publication and public builds; keep the original dates or ask a maintainer to reschedule/withdraw the affected sessions in source, then reload and review. The CMS never automatically moves sessions and does not provide a programme editor. Session IDs, navigation, category/search filters and bookmarks are preserved.

Date publication validates the programme and settings at a single Git commit, checks the reviewed programme SHA (including when only a convention time changes) and advances the branch without force. A concurrent repository edit produces a conflict instead of publishing an unchecked combination. Failed ref updates can leave unreachable Git objects, but never change unrelated repository paths. Other settings continue using optimistic Contents API writes. A programme-loading failure leaves text editing available but blocks date changes. Existing App Contents read/write permissions cover Git Data API operations; no new service or secret is required.

## Related documentation

- [Site Settings workflow](../administration/site-settings.md)
- [Settings API](../reference/settings-api.md)
- [Event date semantics (separate from programme sessions)](../operations/seo.md)
- [Programme regression tests](../development/testing.md)

[Documentation index](../index.md)
