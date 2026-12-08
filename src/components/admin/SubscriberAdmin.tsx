import { useEffect, useState } from "react";
import "./admin.css";
import "./subscriber.css";
type Subscriber = {
  id: string;
  name: string;
  email: string;
  subscribedAt: string;
  source: string;
  status: "subscribed" | "unsubscribed";
};
export default function SubscriberAdmin() {
  const [rows, setRows] = useState<Subscriber[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  async function load() {
    setLoading(true);
    setError("");
    setRows([]);
    try {
      const response = await fetch("/api/admin/subscribers", {
        cache: "no-store",
      });
      if (response.status === 401 || response.redirected)
        throw new Error(
          "Your sign-in has expired. Reload this page to sign in again.",
        );
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Unable to load subscribers.");
      setRows(data.subscribers);
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Unable to load subscribers.",
      );
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  const filtered = rows.filter((row) =>
    `${row.name} ${row.email}`.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <div className="subscriber-admin">
      <header className="cms-heading">
        <div>
          <p className="cms-eyebrow">YOUR COMMUNITY</p>
          <h1>Subscribers</h1>
          <p>Everyone keeping in touch with ACTYPAA.</p>
        </div>
        <div className="subscriber-count">
          <span>Total subscribers</span>
          <strong>
            {loading || error
              ? "—"
              : rows
                  .filter((row) => row.status === "subscribed")
                  .length.toLocaleString("en-AU")}
          </strong>
        </div>
      </header>
      <section className="cms-card" aria-label="Subscriber directory">
        <div className="cms-tools">
          <label>
            Search name or email{" "}
            <input
              type="search"
              placeholder="Search subscribers…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <button onClick={() => void load()} disabled={loading}>
            Refresh
          </button>
          <a
            className="subscriber-export-button"
            href="/api/admin/export?format=csv"
          >
            ↓ Export CSV
          </a>
          <a
            className="subscriber-export-button subscriber-export-secondary"
            href="/api/admin/export?format=json"
          >
            ↓ JSON
          </a>
        </div>
        <p role="status">
          {loading
            ? "Loading…"
            : `${filtered.length} contacts shown · ${rows.length} segment contacts total`}
        </p>
        {error && <p role="alert">{error}</p>}
        {!loading && !error && !rows.length && (
          <div className="cms-empty">
            <span aria-hidden="true">✉</span>
            <h2>A little quiet, for now.</h2>
            <p>New signups will appear here when someone subscribes.</p>
            <a href="/#register">View the signup form ↗</a>
          </div>
        )}
        {!loading && !error && rows.length > 0 && !filtered.length && (
          <div className="cms-empty">
            <h2>No matches found</h2>
            <p>Try a different name or email address.</p>
            <button onClick={() => setQuery("")}>Clear search</button>
          </div>
        )}
        {!error && rows.length > 0 && (
          <div className="cms-table">
            <table>
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Email</th>
                  <th scope="col">Contact created</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <span className="subscriber-avatar" aria-hidden="true">
                        {row.name.trim().slice(0, 1).toUpperCase()}
                      </span>
                      <strong>{row.name}</strong>
                    </td>
                    <td>{row.email}</td>
                    <td>
                      {new Date(row.subscribedAt).toLocaleString("en-AU", {
                        timeZone: "Australia/Sydney",
                      })}
                    </td>
                    <td>
                      {row.status === "subscribed"
                        ? "Subscribed"
                        : "Unsubscribed"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <p className="subscriber-footnote">
        <small>
          Dates show Resend contact creation in Canberra time, not original
          consent dates. Exports include all segment contacts and their status,
          regardless of search.
        </small>
      </p>
    </div>
  );
}
