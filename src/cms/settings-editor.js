import { programmeIssues, conventionDatesChanged } from "../lib/programme.js";
export const settingsEditor = {
  readContext: (record, previous) =>
    record.programmeError
      ? { error: record.programmeError }
      : record.programme
        ? { programme: record.programme }
        : previous,
  review(settings, baseline, context, acknowledged) {
    const changed = !!(
      settings &&
      baseline &&
      conventionDatesChanged(baseline.convention, settings.convention)
    );
    const programme = context?.programme;
    const issues =
      settings && programme
        ? programmeIssues(programme, settings.convention)
        : [];
    return {
      changed,
      issues,
      advisory: !!programme?.demonstration,
      advisoryLabel: "Demonstration session: ",
      blocked:
        changed &&
        (!programme ||
          (issues.length > 0 && (!programme.demonstration || !acknowledged))),
    };
  },
  saveOptions: (context, acknowledged) => ({
    programmeSha: context?.programme?.sha,
    acknowledgeDemonstration: acknowledged,
  }),
};
