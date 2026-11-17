export function createSettingsRecovery(settingsSchema, SETTINGS_RECOVERY_KEY) {
  // Local recovery accepts incomplete edits but only the known document shape; submission still uses the full schema.

  function readSettingsRecovery(storage) {
    try {
      const value = JSON.parse(
        storage.getItem(SETTINGS_RECOVERY_KEY) || "null",
      );
      if (
        value?.version !== 1 ||
        typeof value.sha !== "string" ||
        !/^[a-f0-9]{40}$/.test(value.sha) ||
        !Number.isFinite(value.savedAt) ||
        !value.settings ||
        !value.baseline
      )
        return null;
      const baseline = settingsSchema.safeParse(value.baseline);
      if (!baseline.success) return null;
      const groups = Object.keys(baseline.data).filter(
        (key) => key !== "version",
      );
      if (
        value.settings.version !== baseline.data.version ||
        Object.keys(value.settings).some(
          (key) => key !== "version" && !groups.includes(key),
        )
      )
        return null;
      if (
        !groups.every(
          (group) =>
            value.settings[group] &&
            Object.keys(value.settings[group]).sort().join("|") ===
              Object.keys(baseline.data[group]).sort().join("|") &&
            Object.values(value.settings[group]).every(
              (entry) => typeof entry === "string",
            ),
        )
      )
        return null;
      return value;
    } catch {
      return null;
    }
  }
  function writeSettingsRecovery(storage, value) {
    storage.setItem(
      SETTINGS_RECOVERY_KEY,
      JSON.stringify({ ...value, version: 1, savedAt: Date.now() }),
    );
  }
  function clearSettingsRecovery(storage) {
    storage.removeItem(SETTINGS_RECOVERY_KEY);
  }

  return { readSettingsRecovery, writeSettingsRecovery, clearSettingsRecovery };
}
export function settingsChanges(before, after) {
  const changes = [];
  for (const group of Object.keys(after).filter((key) => key !== "version"))
    for (const key of Object.keys(after[group]))
      if (before[group][key] !== after[group][key])
        changes.push({
          path: `${group}.${key}`,
          before: before[group][key],
          after: after[group][key],
        });
  return changes;
}

// Settings have a fixed two-level string shape; this is deliberately not a generic merge engine.
export function reconcileSettings(
  baseline,
  local,
  latest,
  choices = {},
  selected,
) {
  const settings = structuredClone(latest),
    conflicts = [],
    changes = settingsChanges(baseline, local),
    unresolved = [];
  for (const change of changes) {
    const [group, field] = change.path.split("."),
      remote = latest[group][field];
    if (remote === change.after) continue; // An interrupted save may already be in the repository.
    if (remote !== change.before) {
      conflicts.push({ ...change, remote });
      if (!["local", "repository"].includes(choices[change.path]))
        unresolved.push(change.path);
      if (choices[change.path] === "local")
        settings[group][field] = change.after;
    } else if (!selected || selected.includes(change.path))
      settings[group][field] = change.after;
  }
  return { settings, conflicts, unresolved, changes };
}
