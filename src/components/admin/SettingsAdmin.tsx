import {
  programmeIssues,
  conventionDatesChanged,
} from "../../lib/programme.js";
import { useEffect, useRef, useState } from "react";
import type { z } from "zod";
import {
  settingsSchema,
  settingsChanges,
  readSettingsRecovery,
  writeSettingsRecovery,
  clearSettingsRecovery,
  conventionDate,
  reconcileSettings,
  SETTINGS_RECOVERY_KEY,
} from "../../lib/settings.js";
import { settingsRequest, ApiError } from "./api";
import DeploymentStatus from "./DeploymentStatus";
type Settings = z.infer<typeof settingsSchema>;
type Group = Exclude<keyof Settings, "version">;
type ProgrammeSnapshot = {
  sha: string;
  demonstration?: boolean;
  sessions: {
    id: string;
    title: string;
    date: string;
    start: string;
    end: string;
  }[];
};
type RecordValue = {
  settings: Settings;
  sha: string;
  commitSha?: string;
  programme?: ProgrammeSnapshot;
  programmeError?: string;
};
type Recovery = {
  settings: Settings;
  baseline: Settings;
  sha: string;
  savedAt: number;
};
type Field = {
  key: string;
  label: string;
  type?: string;
  max?: number;
  help?: string;
};
const sections: { key: Group; label: string; help: string; fields: Field[] }[] =
  [
    {
      key: "general",
      label: "General information",
      help: "Public identity and introductory information. The ACTYPAA logo and AA identity statements remain fixed.",
      fields: [
        {
          key: "title",
          label: "Website title",
          max: 150,
          help: "Used for the homepage browser title and pages without their own title.",
        },
        {
          key: "description",
          label: "Website description",
          type: "textarea",
          max: 500,
          help: "Default description for search results; some pages have their own descriptions.",
        },
        { key: "organisationName", label: "Public organisation name", max: 80 },
        { key: "location", label: "Location", max: 150 },
        {
          key: "introduction",
          label: "Organisation introduction",
          type: "textarea",
          max: 2000,
          help: "The main introductory paragraph under the homepage heading.",
        },
      ],
    },
    {
      key: "homepage",
      label: "Homepage content",
      help: "Edit text within the existing sections. Links point to the established convention, about and contact destinations.",
      fields: [
        {
          key: "heroHeading",
          label: "Main homepage heading",
          type: "textarea",
          max: 180,
          help: "Use up to six lines. The final line uses the existing teal emphasis.",
        },
        { key: "conventionLabel", label: "Convention button label", max: 80 },
        { key: "aboutLabel", label: "About button label", max: 80 },
        { key: "aboutHeading", label: "About section heading", max: 200 },
        {
          key: "aboutText",
          label: "About ACTYPAA paragraph",
          type: "textarea",
          max: 3000,
        },
        { key: "involvedHeading", label: "Getting involved heading", max: 200 },
        {
          key: "involvedText",
          label: "Getting involved message",
          type: "textarea",
          max: 2000,
        },
        { key: "involvedLabel", label: "Getting involved link label", max: 80 },
        { key: "newsletterHeading", label: "Newsletter heading", max: 150 },
        {
          key: "newsletterText",
          label: "Newsletter introduction",
          type: "textarea",
          max: 1500,
          help: "Also shown on the subscription page. Update this message when registration opens.",
        },
      ],
    },
    {
      key: "convention",
      label: "Convention information",
      help: "Leave unconfirmed details empty. Dates and times are Canberra local time. These dates also appear on the programme. Session dates stay unchanged and must fit confirmed dates; a maintainer manages the schedule.",
      fields: [
        { key: "name", label: "Convention name", max: 150 },
        {
          key: "announcement",
          label: "Short convention announcement",
          max: 250,
        },
        {
          key: "dateNote",
          label: "Date announcement while dates are unconfirmed",
          max: 250,
          help: "Shown only when no confirmed start date is set, for example “Late 2027”. Clear it to show “Dates to be confirmed”.",
        },
        { key: "startDate", label: "Convention start date", type: "date" },
        { key: "startTime", label: "Start time", type: "time" },
        { key: "endDate", label: "Convention end date", type: "date" },
        { key: "endTime", label: "End time", type: "time" },
        { key: "venueName", label: "Venue name", max: 200 },
        {
          key: "venueAddress",
          label: "Venue address",
          type: "textarea",
          max: 600,
        },
        {
          key: "description",
          label: "General convention description",
          type: "textarea",
          max: 3000,
        },
        {
          key: "registrationUrl",
          label: "Registration URL",
          type: "url",
          max: 2000,
          help: "Leave blank to show registration-update links. Use only an approved public http(s) booking link.",
        },
        {
          key: "information",
          label: "Public convention information message",
          type: "textarea",
          max: 1500,
        },
      ],
    },
    {
      key: "contact",
      label: "Contact information",
      help: "Public details appear on the contact page and in the shared footer. Leave email/phone empty to hide them.",
      fields: [
        {
          key: "email",
          label: "Public contact email",
          type: "email",
          max: 254,
        },
        { key: "phone", label: "Public phone number", type: "tel", max: 40 },
        {
          key: "message",
          label: "Contact page introduction",
          type: "textarea",
          max: 1500,
        },
      ],
    },
    {
      key: "social",
      label: "Social and external links",
      help: "Only these approved link slots are available. Leave a URL empty to disable it. Registration links are managed under Convention information.",
      fields: [
        { key: "facebook", label: "Facebook URL", type: "url", max: 2000 },
        { key: "instagram", label: "Instagram URL", type: "url", max: 2000 },
      ],
    },
    {
      key: "footer",
      label: "Footer content",
      help: "The shared contact details are managed above. AA Tradition messaging, organisation expansion and copyright remain protected in source code.",
      fields: [
        {
          key: "note",
          label: "Additional public footer note",
          type: "textarea",
          max: 600,
          help: "Optional short committee message. Leave blank to hide it; it does not replace the Tradition statement.",
        },
      ],
    },
  ];
const fieldLabel = (path: string) => {
  const [group, key] = path.split(".");
  return `${sections.find((s) => s.key === group)?.label || group} — ${sections.find((s) => s.key === group)?.fields.find((f) => f.key === key)?.label || key}`;
};
export default function SettingsAdmin({
  onDirty,
}: {
  onDirty: (value: boolean) => void;
}) {
  const [settings, setSettings] = useState<Settings>(),
    [baseline, setBaseline] = useState<Settings>(),
    [sha, setSha] = useState(""),
    [commit, setCommit] = useState(""),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [fields, setFields] = useState<Record<string, string>>({}),
    [review, setReview] = useState(false),
    [conflict, setConflict] = useState(false),
    [recovery, setRecovery] = useState<Recovery | null>(null),
    [programme, setProgramme] = useState<ProgrammeSnapshot>(),
    [programmeError, setProgrammeError] = useState(""),
    [acknowledged, setAcknowledged] = useState(false),
    [recoverReview, setRecoverReview] = useState(false),
    [choices, setChoices] = useState<Record<string, string>>({}),
    [excluded, setExcluded] = useState<string[]>([]),
    [storageNote, setStorageNote] = useState(""),
    [copyText, setCopyText] = useState("");
  const lock = useRef(false),
    form = useRef<HTMLFormElement>(null),
    reviewHeading = useRef<HTMLHeadingElement>(null),
    retryUntil = useRef(0);
  const changes =
    settings && baseline ? settingsChanges(baseline, settings) : [];
  const dirty = changes.length > 0;
  const merged =
    recovery && baseline
      ? reconcileSettings(
          recovery.baseline,
          recovery.settings,
          baseline,
          choices,
          settingsChanges(recovery.baseline, recovery.settings)
            .map((item) => item.path)
            .filter((path) => !excluded.includes(path)),
        )
      : null;
  const datesChanged =
    settings &&
    baseline &&
    conventionDatesChanged(baseline.convention, settings.convention);
  const scheduleIssues: {
    id: string;
    title: string;
    date: string;
    reason: string;
    dateLabel: string;
    fields: string[];
  }[] =
    settings && programme
      ? programmeIssues(programme, settings.convention)
      : [];
  const dateBlocked =
    !!datesChanged &&
    (!programme ||
      (scheduleIssues.length > 0 &&
        (!programme.demonstration || !acknowledged)));
  function failed(value: unknown) {
    setError((value as Error).message);
    if (value instanceof ApiError) {
      setFields(value.fields);
      if (value.status === 409 || value.code === "uncertain_write")
        setConflict(true);
      if (value.retryAfter)
        retryUntil.current = Date.now() + value.retryAfter * 1000;
    }
  }
  function open(record: RecordValue) {
    if (record.programme) setProgramme(record.programme);
    if (record.programmeError) {
      setProgramme(undefined);
      setProgrammeError(record.programmeError);
    } else setProgrammeError("");
    setAcknowledged(false);
    setSettings(record.settings);
    setBaseline(record.settings);
    setSha(record.sha);
    setReview(false);
    setFields({});
    setConflict(false);
    setError("");
    setCopyText("");
  }
  async function load() {
    if (lock.current) return;
    setLoading(true);
    setError("");
    try {
      open(await settingsRequest());
    } catch (value) {
      failed(value);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    let recovered: Recovery | null = null;
    try {
      sessionStorage.getItem(SETTINGS_RECOVERY_KEY);
      recovered = readSettingsRecovery(sessionStorage);
    } catch {
      setStorageNote(
        "Tab recovery is unavailable. Copy changes before leaving if device storage also fails.",
      );
    }
    try {
      localStorage.getItem(SETTINGS_RECOVERY_KEY);
      recovered ||= readSettingsRecovery(localStorage);
    } catch {
      setStorageNote(
        "Device recovery is unavailable in this browser. Keep this tab open or copy your changes.",
      );
    }
    setRecovery(recovered);
    void load();
    const changed = (event: StorageEvent) => {
      if (event.key === SETTINGS_RECOVERY_KEY && event.newValue)
        setStorageNote(
          "Another tab has edited settings. Your changes remain in this tab; load latest settings before publishing.",
        );
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, []);
  useEffect(() => {
    onDirty(dirty || busy || !!recovery);
    const before = (event: BeforeUnloadEvent) => {
      if (dirty || busy || recovery) event.preventDefault();
    };
    window.addEventListener("beforeunload", before);
    return () => window.removeEventListener("beforeunload", before);
  }, [dirty, busy, recovery, onDirty]);
  useEffect(() => {
    if (!settings || !baseline || recovery) return;
    try {
      if (dirty) {
        let unavailable = false;
        for (const name of ["sessionStorage", "localStorage"] as const) {
          try {
            writeSettingsRecovery(window[name], { settings, baseline, sha });
          } catch {
            unavailable = true;
          }
        }
        setStorageNote(
          unavailable
            ? "Local recovery could not be saved. Copy your changes before leaving."
            : "Unsaved settings preserved on this device.",
        );
      } else {
        // A clean tab must not erase another editing session's backup.
        setStorageNote("");
      }
    } catch {
      setStorageNote(
        "Local recovery could not be saved. Copy your changes before leaving.",
      );
    }
  }, [settings, baseline, sha, dirty, recovery]);
  useEffect(() => {
    if (review) reviewHeading.current?.focus();
  }, [review]);
  function restore() {
    if (!recovery || !merged || merged.unresolved.length) return;
    // Baseline and SHA remain the latest repository record, never the recovery SHA.
    setSettings(merged.settings);
    setRecovery(null);
    setRecoverReview(false);
    setChoices({});
    setExcluded([]);
    setReview(false);
    setMessage(
      "Recovered changes applied to the latest settings. Review before publishing.",
    );
    if (baseline && settingsChanges(baseline, merged.settings).length === 0) {
      try {
        clearSettingsRecovery(sessionStorage);
        const stored = readSettingsRecovery(localStorage);
        if (
          stored?.sha === recovery.sha &&
          JSON.stringify(stored.settings) === JSON.stringify(recovery.settings)
        )
          clearSettingsRecovery(localStorage);
      } catch {
        setStorageNote(
          "Recovered values already match the website; the old backup could not be removed.",
        );
      }
    } else {
      let unavailable = false;
      for (const name of ["sessionStorage", "localStorage"] as const) {
        try {
          writeSettingsRecovery(window[name], {
            settings: merged.settings,
            baseline,
            sha,
          });
        } catch {
          unavailable = true;
        }
      }
      if (unavailable)
        setStorageNote(
          "Recovery storage unavailable. Keep this tab open or copy your changes.",
        );
    }
  }

  function discard() {
    if (!confirm("Discard the local settings recovery copy?")) return;
    try {
      clearSettingsRecovery(sessionStorage);
      const stored = readSettingsRecovery(localStorage);
      if (
        !stored ||
        (stored.sha === recovery?.sha &&
          JSON.stringify(stored.settings) ===
            JSON.stringify(recovery?.settings))
      )
        clearSettingsRecovery(localStorage);
      setRecovery(null);
    } catch {
      setStorageNote("Unable to clear local storage.");
    }
  }
  function change(group: Group, key: string, value: string) {
    if (!settings) return;
    setSettings({ ...settings, [group]: { ...settings[group], [key]: value } });
    setReview(false);
    setAcknowledged(false);
    setMessage("");
    if (!conflict) setError("");
    setFields((previous) => {
      const result = { ...previous };
      delete result[`${group}.${key}`];
      return result;
    });
  }
  function validate() {
    if (!settings) return false;
    const value = settingsSchema.safeParse(settings);
    if (!value.success) {
      setFields(
        Object.fromEntries(
          value.error.issues.map((issue) => [
            issue.path.join("."),
            issue.message,
          ]),
        ),
      );
      setError("Check the highlighted settings fields.");
      setReview(false);
      requestAnimationFrame(() =>
        form.current
          ?.querySelector<HTMLElement>('[aria-invalid="true"]')
          ?.focus(),
      );
      return false;
    }
    if (
      new TextEncoder().encode(JSON.stringify({ sha, settings })).length > 24000
    ) {
      setError(
        "Settings are too long. Shorten some public text before saving.",
      );
      return false;
    }
    if (!form.current?.reportValidity()) return false;
    setFields({});
    setError("");
    return true;
  }
  async function copy() {
    if (!settings) return;
    const text = JSON.stringify(
      recovery
        ? { sha: recovery.sha, settings: recovery.settings }
        : { sha, settings },
      null,
      2,
    );
    setCopyText(text);
    try {
      await navigator.clipboard.writeText(text);
      setMessage("Local settings copied.");
    } catch {
      setMessage("Select and copy the settings below before replacing them.");
    }
  }
  async function reload() {
    if (lock.current) return;
    setLoading(true);
    try {
      const pending =
        recovery ||
        (dirty && settings && baseline
          ? { settings, baseline, sha, savedAt: Date.now() }
          : null);
      const record = await settingsRequest();
      if (pending) {
        setRecovery(pending);
        setRecoverReview(true);
        setChoices({});
        setExcluded([]);
      }
      open(record);
      setMessage(
        "Latest repository settings loaded. Local edits are preserved for comparison.",
      );
    } catch (value) {
      failed(value);
    } finally {
      setLoading(false);
    }
  }
  async function save() {
    if (
      !settings ||
      !baseline ||
      lock.current ||
      loading ||
      conflict ||
      recovery ||
      !review ||
      !dirty
    )
      return;
    if (Date.now() < retryUntil.current) {
      setError(
        "GitHub rate limit: wait until " +
          new Date(retryUntil.current).toLocaleTimeString() +
          " before saving again.",
      );
      return;
    }
    if (!validate() || dateBlocked) return;
    if (
      !confirm(
        "Publish these site settings? This creates a GitHub commit; the website changes after deployment succeeds.",
      )
    )
      return;
    lock.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const record = await settingsRequest("PUT", {
        sha,
        settings,
        programmeSha: programme?.sha,
        acknowledgeDemonstration: acknowledged,
      });
      open(record);
      try {
        clearSettingsRecovery(sessionStorage);
        const stored = readSettingsRecovery(localStorage);
        if (
          stored &&
          JSON.stringify(stored.settings) === JSON.stringify(settings)
        )
          clearSettingsRecovery(localStorage);
      } catch {
        setStorageNote(
          "Saved successfully; the local recovery copy could not be removed.",
        );
      }
      setCommit(record.commitSha || "");
      setMessage(
        "Settings commit saved to GitHub. Live deployment has not yet been verified.",
      );
    } catch (value) {
      failed(value);
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  return (
    <>
      <header className="admin-heading">
        <div>
          <p className="admin-eyebrow">PUBLIC WEBSITE INFORMATION</p>
          <h1>Site Settings</h1>
          <p>
            Update approved public text and links. Website structure and AA
            statements stay protected.
          </p>
        </div>
        <button disabled={loading || busy} onClick={() => void reload()}>
          Load latest settings
        </button>
      </header>
      {loading && <p role="status">Loading repository settings…</p>}
      {error && (
        <div className="cms-feedback" role="alert">
          <p>{error}</p>
          {Object.keys(fields).length > 0 && (
            <ul>
              {Object.entries(fields).map(([path, text]) => (
                <li key={path}>
                  {fieldLabel(path)}: {text}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {message && <p role="status">{message}</p>}
      {commit && <DeploymentStatus sha={commit} />}
      {recovery && (
        <section
          className="cms-feedback cms-recovery"
          aria-label="Recover settings"
        >
          <h2>Unsaved settings found</h2>
          <p>
            A recovery copy was saved{" "}
            {new Date(recovery.savedAt).toLocaleString("en-AU")}. It has not
            been committed.
          </p>
          {recovery.sha !== sha && !loading && (
            <p role="alert">
              Website settings have been updated since these unsaved changes
              were recorded. Review them against the latest settings before
              applying.
            </p>
          )}
          <button
            disabled={loading || busy}
            onClick={() => setRecoverReview(true)}
          >
            Review recovered changes
          </button>{" "}
          {recoverReview && merged && (
            <div>
              <p>
                Untouched fields keep the latest website values. Select changes
                to recover; where both versions changed, choose which value to
                keep.
              </p>
              {merged.changes.map((item) => {
                const collision = merged.conflicts.find(
                  (field) => field.path === item.path,
                );
                return (
                  <fieldset key={item.path}>
                    <legend>{fieldLabel(item.path)}</legend>
                    <dl className="cms-settings-diff">
                      <dt>Originally loaded</dt>
                      <dd>{item.before || "(not set)"}</dd>
                      <dt>Your recovered change</dt>
                      <dd>{item.after || "(not set)"}</dd>
                      {collision && (
                        <>
                          <dt>Latest website value</dt>
                          <dd>{collision.remote || "(not set)"}</dd>
                        </>
                      )}
                    </dl>
                    {collision ? (
                      <>
                        {["local", "repository"].map((choice) => (
                          <label className="cms-settings-choice" key={choice}>
                            <input
                              type="radio"
                              name={`recover-${item.path}`}
                              checked={choices[item.path] === choice}
                              onChange={() =>
                                setChoices({ ...choices, [item.path]: choice })
                              }
                            />
                            {choice === "local"
                              ? "Keep my recovered change"
                              : "Keep latest website value"}
                          </label>
                        ))}
                      </>
                    ) : (
                      <label className="cms-settings-choice">
                        <input
                          type="checkbox"
                          checked={!excluded.includes(item.path)}
                          onChange={(event) =>
                            setExcluded(
                              event.target.checked
                                ? excluded.filter((path) => path !== item.path)
                                : [...excluded, item.path],
                            )
                          }
                        />
                        Apply recovered change
                      </label>
                    )}
                  </fieldset>
                );
              })}
              {merged.unresolved.length > 0 && (
                <p role="status">
                  Choose a value for each conflicting field to continue.
                </p>
              )}
              <button
                disabled={loading || busy || !!merged.unresolved.length}
                onClick={restore}
              >
                Apply selected recovery
              </button>
            </div>
          )}
          <button disabled={loading || busy} onClick={discard}>
            Discard local settings
          </button>
        </section>
      )}
      {conflict && (
        <section className="cms-feedback" aria-label="Settings conflict">
          <h2>Your local settings are preserved</h2>
          <p>
            The repository changed or the save result is uncertain. Review your
            changes against the latest settings before saving again.
          </p>
          <button onClick={() => void copy()}>Copy local settings</button>{" "}
          <button disabled={loading || busy} onClick={() => void reload()}>
            Review against latest settings
          </button>
        </section>
      )}
      {copyText && (
        <div className="cms-copy">
          <label htmlFor="local-settings-copy">Local settings to copy</label>
          <textarea
            id="local-settings-copy"
            readOnly
            value={copyText}
            onFocus={(event) => event.target.select()}
          />
        </div>
      )}
      {settings && (
        <form
          ref={form}
          noValidate
          className="admin-card cms-editor cms-settings"
          onSubmit={(event) => {
            event.preventDefault();
            if (validate()) setReview(true);
          }}
        >
          <p role="status">
            {dirty
              ? "Unsaved settings changes"
              : "Settings match the loaded repository version"}
          </p>
          <p className="cms-local-status" role="status">
            {storageNote}
          </p>
          <p>
            Use plain text. Optional contact, social and convention fields can
            be cleared to hide them. Saving publishes one settings document; no
            changes are committed automatically.
          </p>
          <fieldset disabled={busy || loading || !!recovery}>
            <legend>Public information</legend>
            {sections.map((section) => (
              <details
                className="cms-settings-section"
                key={section.key}
                open={
                  section.key === "general" ||
                  Object.keys(fields).some((path) =>
                    path.startsWith(section.key + "."),
                  )
                }
              >
                <summary>{section.label}</summary>
                <p>{section.help}</p>
                <div className="cms-fields">
                  {section.fields.map((field) => {
                    const path = `${section.key}.${field.key}`,
                      id = `setting-${section.key}-${field.key}`,
                      value =
                        (settings[section.key] as Record<string, string>)[
                          field.key
                        ] || "",
                      required =
                        section.key === "general" ||
                        section.key === "homepage" ||
                        path === "convention.name";
                    const scheduleFeedback = datesChanged
                      ? scheduleIssues
                          .filter((item) => item.fields.includes(path))
                          .map((item) => `${item.title}: ${item.reason}`)
                          .join(" ")
                      : "";
                    const attributes = {
                      id,
                      value,
                      required,
                      maxLength: field.max,
                      "aria-invalid":
                        !!fields[path] ||
                        (!!scheduleFeedback && !programme?.demonstration),
                      "aria-describedby": `${id}-help${fields[path] ? ` ${id}-error` : ""}${scheduleFeedback ? ` ${id}-schedule` : ""}`,
                      onChange: (
                        event: React.ChangeEvent<
                          HTMLInputElement | HTMLTextAreaElement
                        >,
                      ) => change(section.key, field.key, event.target.value),
                    };
                    return (
                      <div
                        className={`cms-field ${field.type === "textarea" ? "cms-wide" : ""}`}
                        key={path}
                      >
                        <label htmlFor={id}>
                          {field.label}
                          {!required && <small> (optional)</small>}
                        </label>
                        {field.type === "textarea" ? (
                          <textarea {...attributes} />
                        ) : (
                          <input {...attributes} type={field.type || "text"} />
                        )}
                        <small id={`${id}-help`}>
                          {field.help ||
                            (!required
                              ? "Leave empty when unavailable or to hide this detail."
                              : "")}
                        </small>
                        {scheduleFeedback && (
                          <small
                            id={`${id}-schedule`}
                            className="cms-field-error"
                          >
                            {programme?.demonstration
                              ? "Demonstration session: "
                              : ""}
                            {scheduleFeedback}
                          </small>
                        )}
                        {fields[path] && (
                          <small id={`${id}-error`} className="cms-field-error">
                            {fields[path]}
                          </small>
                        )}
                      </div>
                    );
                  })}
                </div>
              </details>
            ))}
          </fieldset>
          <div className="admin-tools">
            <button
              type="submit"
              disabled={busy || loading || !!recovery || !dirty || conflict}
            >
              Review changes
            </button>
            <button type="button" disabled={busy} onClick={() => void copy()}>
              Copy local settings
            </button>
            <span>
              {busy ? "Saving settings…" : `${changes.length} changed fields`}
            </span>
          </div>
          {review && (
            <section
              className="cms-feedback"
              aria-label="Review settings changes"
            >
              <h2 ref={reviewHeading} tabIndex={-1}>
                Review public changes
              </h2>
              <p>
                Convention date display: {conventionDate(settings.convention)}
              </p>
              {datesChanged && (
                <section aria-label="Programme date review">
                  <h3>Programme dates</h3>
                  {programmeError && <p role="alert">{programmeError}</p>}
                  {scheduleIssues.length > 0 && (
                    <>
                      <p role="alert">
                        {programme?.demonstration
                          ? "These demonstration sessions are illustrative and are not confirmed convention details."
                          : "These scheduled sessions conflict with the convention dates or times. Keep the existing schedule or ask a maintainer to reschedule or withdraw them before publishing."}
                      </p>
                      <ul>
                        {scheduleIssues.map((item) => (
                          <li key={item.id}>
                            {item.title} — {item.dateLabel}: {item.reason}
                          </li>
                        ))}
                      </ul>
                      {programme?.demonstration && (
                        <label className="cms-settings-choice">
                          <input
                            type="checkbox"
                            checked={acknowledged}
                            onChange={(event) =>
                              setAcknowledged(event.target.checked)
                            }
                          />
                          I understand these sessions are demonstration data,
                          labelled as illustrative on the public programme.
                        </label>
                      )}
                    </>
                  )}
                  {!settings.convention.startDate && (
                    <p>
                      Dates are unconfirmed. Official sessions remain hidden
                      until dates are confirmed; demonstration sessions stay
                      clearly labelled.
                    </p>
                  )}
                </section>
              )}
              <ul className="cms-settings-diff">
                {changes.map((item) => (
                  <li key={item.path}>
                    <strong>{fieldLabel(item.path)}</strong>
                    <dl>
                      <dt>Before</dt>
                      <dd>{item.before || "(not set)"}</dd>
                      <dt>After</dt>
                      <dd>{item.after || "(not set)"}</dd>
                    </dl>
                  </li>
                ))}
              </ul>
              <p>
                Publishing saves a GitHub commit and starts the existing
                deployment pipeline. A successful commit does not confirm that
                the public website is live.
              </p>
              <button
                className="cms-primary"
                type="button"
                disabled={busy || loading || conflict || dateBlocked}
                onClick={() => void save()}
              >
                Save and publish settings
              </button>
            </section>
          )}
        </form>
      )}
    </>
  );
}
