import { useEffect, useState } from "react";
import { adminApi } from "./api";
import { commitState } from "../../lib/editor.js";
export default function DeploymentStatus({ sha }: { sha: string }) {
  const [status, setStatus] = useState<{
      state: string;
      message: string;
      liveSha?: string;
      checkState?: string;
    }>(),
    [error, setError] = useState(""),
    [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const controller = new AbortController();
    let polls = 0;
    setStatus(undefined);
    setError("");
    async function check() {
      if (document.visibilityState === "hidden") {
        timer = setTimeout(check, 15000);
        return;
      }
      try {
        const value = await adminApi(
          `deployment?sha=${encodeURIComponent(sha)}`,
          "GET",
          undefined,
          AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]),
        );
        if (stopped) return;
        setStatus(value);
        setError("");
        // Bounded, visibility-aware polling; manual refresh remains available after five minutes.
        if (
          value.state !== "deployed" &&
          value.state !== "failed" &&
          ++polls < 20
        )
          timer = setTimeout(check, 15000);
      } catch (e) {
        if (!stopped) setError((e as Error).message);
      }
    }
    void check();
    return () => {
      stopped = true;
      controller.abort();
      clearTimeout(timer);
    };
  }, [sha, refresh]);
  return (
    <section className="cms-deployment" aria-label="Deployment status">
      <div role="status">
        <strong>{commitState(status?.state)}</strong>
        <p>
          Saved commit <code>{sha.slice(0, 10)}</code>.{" "}
          {status?.message ||
            "Checking this commit against the deployed website…"}
        </p>
        {status?.liveSha && status.liveSha !== sha && (
          <small>
            Current website revision: <code>{status.liveSha.slice(0, 10)}</code>
            .{" "}
            {status.state === "deployed"
              ? "This newer live build includes the saved commit."
              : "Inclusion of the saved commit in this live build is not verified."}
          </small>
        )}
      </div>
      {status?.checkState === "failed" && (
        <p role="alert">
          The deployment check failed or was cancelled. The saved commit remains
          in GitHub.
        </p>
      )}
      {error && (
        <p role="alert">
          Deployment status unavailable: {error} Your saved commit is
          unaffected.
        </p>
      )}
      <button type="button" onClick={() => setRefresh((n) => n + 1)}>
        Refresh deployment status
      </button>
    </section>
  );
}
