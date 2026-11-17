import { useEffect, useRef, useState } from "react";
import { useCms, type SettingsSection } from "./context";
import {
  settingsChanges,
  reconcileSettings,
  createSettingsRecovery,
} from "../lib/settings.js";
import { settingsRequest, ApiError } from "./api";
import DeploymentStatus from "./DeploymentStatus";
type Settings = Record<string, any>;
type Group = string;
type RecordValue = {
  settings: Settings;
  sha: string;
  commitSha?: string;
  [key: string]: any;
};
type Recovery = {
  settings: Settings;
  baseline: Settings;
  sha: string;
  savedAt: number;
};
const fieldLabel = (path: string, sections: SettingsSection[]) => {
  const [group, key] = path.split(".");
  return `${sections.find((s) => s.key === group)?.label || group} — ${sections.find((s) => s.key === group)?.fields.find((f) => f.key === key)?.label || key}`;
};
export default function SettingsAdmin({
  onDirty,
}: {
  onDirty: (value: boolean) => void;
}) {
  const config = useCms(),
    settingsConfig = config.settings,
    sections = settingsConfig.sections;
  const settingsSchema = settingsConfig.schema,
    SETTINGS_RECOVERY_KEY = config.recoveryPrefix + "settings";
  const { readSettingsRecovery, writeSettingsRecovery, clearSettingsRecovery } =
    createSettingsRecovery(settingsSchema, SETTINGS_RECOVERY_KEY);
  const label = (path: string) => fieldLabel(path, sections);
  const ReviewExtension = settingsConfig.Review;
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
    [dependencyContext, setDependencyContext] = useState<any>(),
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
  const dependencyReview = settingsConfig.review(
    settings,
    baseline,
    dependencyContext,
    acknowledged,
  );
  const dependencyChanged = dependencyReview.changed,
    dependencyIssues = dependencyReview.issues,
    dependencyBlocked = dependencyReview.blocked;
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
    setDependencyContext((previous: any) =>
      settingsConfig.readContext(record, previous),
    );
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
          value.error.issues.map(
            (issue: { path: PropertyKey[]; message: string }) => [
              issue.path.join("."),
              issue.message,
            ],
          ),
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
    if (!validate() || dependencyBlocked) return;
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
        ...settingsConfig.saveOptions(dependencyContext, acknowledged),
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
          <p>{settingsConfig.introduction}</p>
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
                  {label(path)}: {text}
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
                    <legend>{label(item.path)}</legend>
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
          <p>{settingsConfig.editingHelp}</p>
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
                      required = field.required;
                    const dependencyFeedback = dependencyChanged
                      ? dependencyIssues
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
                        (!!dependencyFeedback && !dependencyReview.advisory),
                      "aria-describedby": `${id}-help${fields[path] ? ` ${id}-error` : ""}${dependencyFeedback ? ` ${id}-schedule` : ""}`,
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
                        {dependencyFeedback && (
                          <small
                            id={`${id}-schedule`}
                            className="cms-field-error"
                          >
                            {dependencyReview.advisory
                              ? dependencyReview.advisoryLabel ||
                                "Review required: "
                              : ""}
                            {dependencyFeedback}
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
              {settingsConfig.summary(settings)}
              <ReviewExtension
                settings={settings}
                context={dependencyContext}
                review={dependencyReview}
                acknowledged={acknowledged}
                setAcknowledged={setAcknowledged}
              />
              <ul className="cms-settings-diff">
                {changes.map((item) => (
                  <li key={item.path}>
                    <strong>{label(item.path)}</strong>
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
                disabled={busy || loading || conflict || dependencyBlocked}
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
