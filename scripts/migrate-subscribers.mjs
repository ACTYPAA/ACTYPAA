import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { subscribeContact, requireResend } from "../worker/subscribers.js";

export function prepareMigration(records, approvedIds) {
  if (!Array.isArray(records) || !Array.isArray(approvedIds))
    throw new Error("Expected JSON arrays.");
  const approved = new Set(approvedIds);
  const groups = new Map();
  let skipped = 0;
  for (const row of records) {
    if (!row || typeof row.email !== "string") {
      skipped++;
      continue;
    }
    const email = row.email.trim().toLowerCase();
    if (!groups.has(email)) groups.set(email, []);
    groups.get(email).push(row);
  }
  const eligible = [];
  for (const [email, rows] of groups) {
    // Any known opt-out wins over later duplicates. Never infer consent from existence.
    const row = rows.find(
      (r) =>
        approved.has(r.id) &&
        typeof r.name === "string" &&
        r.name.trim() &&
        r.name.trim().length <= 120 &&
        !/[\x00-\x1f]/.test(r.name) &&
        Number.isFinite(Date.parse(r.subscribedAt)),
    );
    if (
      !row ||
      email.length > 254 ||
      /[\x00-\x1f\x7f]/.test(email) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      rows.some(
        (r) =>
          r.unsubscribed === true ||
          r.status === "unsubscribed" ||
          r.consent === false,
      )
    ) {
      skipped += rows.length;
      continue;
    }
    eligible.push({ name: row.name.trim(), email });
    skipped += rows.length - 1;
  }
  return { eligible, skipped };
}
export async function runMigration(args, env = process.env) {
  const [recordsPath, consentPath, mode] = args;
  if (!recordsPath || !consentPath || (mode && mode !== "--apply"))
    throw new Error(
      "Usage: node scripts/migrate-subscribers.mjs records.json consent-ids.json [--apply]",
    );
  const records = JSON.parse(await readFile(recordsPath, "utf8"));
  const approved = JSON.parse(await readFile(consentPath, "utf8"));
  const { eligible, skipped } = prepareMigration(records, approved);
  const totals = {
    eligible: eligible.length,
    skipped,
    created: 0,
    existing: 0,
    unsubscribed: 0,
  };
  if (mode === "--apply") {
    requireResend(env);
    // Stay below the default Resend rate limit. Stop on any ambiguous failure; rerun after review.
    for (const row of eligible) {
      totals[await subscribeContact(env, row.name, row.email)]++;
      await new Promise((resolve) => setTimeout(resolve, 2200));
    }
  }
  console.log(JSON.stringify({ mode: mode || "dry-run", ...totals }));
  return totals;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  runMigration(process.argv.slice(2)).catch(() => {
    console.error(
      "Migration stopped. Check arguments, configuration and provider status; review and rerun. No source data was deleted.",
    );
    process.exitCode = 1;
  });
}
