import { useCms } from "./context";
import { useEffect, useState } from "react";
import { adminApi } from "./api";
import DeploymentStatus from "./DeploymentStatus";
type Summary = {
  collections: {
    collection: string;
    total?: number;
    drafts?: number;
    warnings?: string[];
    error?: string;
  }[];
  recent: { sha: string; message: string; date?: string }[];
  activityError?: string;
  liveSha?: string;
};
export default function Dashboard({
  navigate,
}: {
  navigate: (next: string) => void;
}) {
  const config = useCms();
  const label = (id: string) => config.collections[id]?.label || id;
  const [data, setData] = useState<Summary>(),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false);
  async function load() {
    setLoading(true);
    setError("");
    try {
      setData(await adminApi("summary"));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  return (
    <>
      <header className="cms-heading">
        <div>
          <p className="cms-eyebrow">{config.dashboardEyebrow}</p>
          <h1>Dashboard</h1>
          <p>Repository content and website deployment at a glance.</p>
        </div>
        <button disabled={loading} onClick={() => void load()}>
          Refresh dashboard
        </button>
      </header>
      {loading && (
        <p role="status">Loading content statistics and recent activity…</p>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="cms-dashboard-grid">
        {(data?.collections || []).map((item) => (
          <section
            key={item.collection}
            className="cms-card cms-dashboard-card"
          >
            <h2>{label(item.collection)}</h2>
            {item.error ? (
              <p role="alert">{item.error}</p>
            ) : (
              <>
                <p className="cms-stat">
                  {item.total} <small>posts</small>
                </p>
                <p>
                  {item.drafts} drafts ·{" "}
                  {(item.total || 0) - (item.drafts || 0)} published in
                  repository
                </p>
                {!!item.warnings?.length && (
                  <p>
                    {item.warnings.length} documents need attention; counts
                    exclude these files.
                  </p>
                )}
              </>
            )}
            <button onClick={() => navigate(item.collection)}>
              Manage {item.collection}
            </button>
          </section>
        ))}
      </div>
      <section className="cms-card cms-dashboard-card">
        <h2>Website revision</h2>
        <p>
          {data?.liveSha ? (
            <>
              Current asset build: <code>{data.liveSha.slice(0, 10)}</code>.
            </>
          ) : (
            "No build revision is available. Deployment cannot yet be verified."
          )}
        </p>
        <p>
          Saving creates a GitHub commit. Public changes require a successful
          deployment. A newer live build also counts when GitHub confirms it
          includes the saved commit.
        </p>
      </section>
      {data?.recent[0] && <DeploymentStatus sha={data.recent[0].sha} />}
      <section className="cms-card cms-dashboard-card">
        <h2>Recent content commits</h2>
        {data?.activityError && <p role="alert">{data.activityError}</p>}
        {data?.recent.length === 0 && !data.activityError && (
          <p>No recent content commits.</p>
        )}
        <ul className="cms-activity">
          {data?.recent.map((entry) => (
            <li key={entry.sha}>
              <strong>{entry.message}</strong>
              <br />
              <code>{entry.sha.slice(0, 10)}</code>
              {entry.date && (
                <>
                  {" "}
                  ·{" "}
                  <time dateTime={entry.date}>
                    {new Date(entry.date).toLocaleString(config.locale, {
                      timeZone: config.timeZone,
                    })}
                  </time>
                </>
              )}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
