import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { slugify } from "../../lib/content.js";
import "../../styles/content.css";
type Collection = "events" | "fundraising";
type Metadata = {
  title: string;
  description: string;
  published: string;
  draft: boolean;
  image?: string;
  date?: string;
  endDate?: string;
  location?: string;
  registrationUrl?: string;
  target?: number;
  contributionUrl?: string;
};
type Post = { id: string; sha?: string; metadata: Metadata; body: string };
async function api(path: string, method = "GET", body?: unknown) {
  const response = await fetch(`/api/admin/content/${path}`, {
    method,
    cache: "no-store",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (response.redirected || response.status === 401)
    throw new Error(
      "Your sign-in has expired. Reload this page to sign in again.",
    );
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error(
      "Unable to read the server response. Reload to check your sign-in.",
    );
  }
  if (!response.ok)
    throw new Error(
      (data.error || "The operation failed.") +
        (data.fields
          ? " " +
            data.fields
              .map(
                (f: { path: string; message: string }) =>
                  `${f.path}: ${f.message}`,
              )
              .join("; ")
          : ""),
    );
  return data;
}
export default function ContentAdmin({
  collection,
  onDirty,
}: {
  collection: Collection;
  onDirty: (dirty: boolean) => void;
}) {
  const [rows, setRows] = useState<Post[]>([]),
    [post, setPost] = useState<Post | null>(null),
    [baseline, setBaseline] = useState("");
  const [query, setQuery] = useState(""),
    [sort, setSort] = useState("published"),
    [loading, setLoading] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const dirty = !!post && JSON.stringify(post) !== baseline;
  useEffect(() => {
    onDirty(dirty);
    const handler = (event: BeforeUnloadEvent) => {
      if (dirty) {
        event.preventDefault();
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty, onDirty]);
  async function load() {
    setLoading(true);
    setError("");
    try {
      setRows((await api(collection)).items);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
  }, [collection]);
  useEffect(() => {
    heading.current?.focus();
  }, [!!post]);
  function open(value: Post) {
    setPost(value);
    setBaseline(JSON.stringify(value));
    setError("");
    setMessage("");
  }
  function close() {
    if (!dirty || confirm("Discard your unsaved changes?")) {
      setPost(null);
      setError("");
    }
  }
  function change(
    key: keyof Metadata,
    value: string | number | boolean | undefined,
  ) {
    setPost((p) =>
      p ? { ...p, metadata: { ...p.metadata, [key]: value } } : null,
    );
  }
  async function edit(row: Post) {
    setBusy(true);
    setError("");
    try {
      open((await api(`${collection}/${row.id}`)).item);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function save(draft: boolean) {
    if (!post) return;
    setBusy(true);
    setError("");
    setMessage("");
    const metadata = Object.fromEntries(
      Object.entries({ ...post.metadata, draft }).filter(
        ([, v]) => v !== undefined && v !== "",
      ),
    );
    try {
      const body = {
        metadata,
        body: post.body,
        ...(post.sha ? { sha: post.sha } : { id: post.id }),
      };
      const result = await api(
        `${collection}${post.sha ? `/${post.id}` : ""}`,
        post.sha ? "PUT" : "POST",
        body,
      );
      setPost(result.item);
      setBaseline(JSON.stringify(result.item));
      setRows((previous) => [
        ...previous.filter((r) => r.id !== result.item.id),
        result.item,
      ]);
      setMessage(
        draft
          ? "Draft saved to GitHub. It will be hidden after the next successful deployment."
          : "Published to GitHub. The public site will update after deployment.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function remove(row: Post) {
    if (
      !confirm(
        `Delete “${row.metadata.title}”? This commits a deletion to GitHub.`,
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      await api(`${collection}/${row.id}`, "DELETE", { sha: row.sha });
      setRows((r) => r.filter((p) => p.id !== row.id));
      setMessage(
        "Deleted from GitHub. The public site will update after deployment.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const title = collection === "events" ? "Events" : "Fundraising";
  const filtered = rows
    .filter((p) =>
      `${p.metadata.title} ${p.metadata.description}`
        .toLowerCase()
        .includes(query.toLowerCase()),
    )
    .sort((a, b) =>
      sort === "title"
        ? a.metadata.title.localeCompare(b.metadata.title)
        : String(b.metadata[sort as keyof Metadata] || "").localeCompare(
            String(a.metadata[sort as keyof Metadata] || ""),
          ),
    );
  function field(
    key: keyof Metadata,
    label: string,
    type = "text",
    required = false,
  ) {
    return (
      <label key={key}>
        {label}
        <input
          type={type}
          required={required}
          maxLength={key === "title" ? 300 : 2000}
          step={type === "number" ? "any" : undefined}
          min={type === "number" ? "0.01" : undefined}
          value={
            type === "date"
              ? String(post?.metadata[key] ?? "").slice(0, 10)
              : String(post?.metadata[key] ?? "")
          }
          onChange={(e) =>
            change(
              key,
              type === "number"
                ? e.target.value
                  ? Number(e.target.value)
                  : undefined
                : e.target.value,
            )
          }
        />
      </label>
    );
  }
  return (
    <>
      <header className="admin-heading">
        <div>
          <p className="admin-eyebrow">WEBSITE CONTENT</p>
          <h1>{title}</h1>
          <p>
            Drafts stay private. Publishing starts the existing deployment
            process.
          </p>
        </div>
      </header>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {post ? (
        <form
          className="admin-card cms-editor"
          onSubmit={(e) => {
            e.preventDefault();
            void save(false);
          }}
        >
          <h2 ref={heading} tabIndex={-1}>
            {post.sha ? "Edit post" : "Create post"}
          </h2>
          <p>
            {dirty
              ? "Unsaved changes"
              : post.metadata.draft
                ? "Draft"
                : "Published"}{" "}
            ·{" "}
            {post.sha
              ? "The web address stays the same when the title changes."
              : "The title generates a web address; you can adjust it below."}
          </p>
          <fieldset disabled={busy}>
            <legend>Post details</legend>
            <div className="cms-fields">
              {field("title", "Title", "text", true)}
              <label>
                Web address
                <input
                  required
                  pattern="[a-z0-9]+(-[a-z0-9]+)*"
                  maxLength={100}
                  readOnly={!!post.sha}
                  value={post.id}
                  onChange={(e) => setPost({ ...post, id: e.target.value })}
                />
                {!post.sha && (
                  <button
                    type="button"
                    onClick={() =>
                      setPost({ ...post, id: slugify(post.metadata.title) })
                    }
                  >
                    Generate from title
                  </button>
                )}
              </label>
              <label className="cms-wide">
                Description
                <textarea
                  required
                  maxLength={2000}
                  value={post.metadata.description}
                  onChange={(e) => change("description", e.target.value)}
                />
              </label>
              {field("published", "Publication date", "date", true)}
              {field("image", "Image URL or site path")}
              {collection === "events" ? (
                <>
                  {field("date", "Event date", "date", true)}
                  {field("endDate", "End date", "date")}
                  {field("location", "Location")}
                  {field("registrationUrl", "Registration URL", "url")}
                </>
              ) : (
                <>
                  {field("target", "Fundraising target (AUD)", "number")}
                  {field("contributionUrl", "Contribution URL", "url")}
                </>
              )}
            </div>
          </fieldset>
          <fieldset disabled={busy}>
            <legend>Content</legend>
            <p id="markdown-help">
              Use # for headings, **bold**, *italic*, - for lists, and [link
              text](https://example.com). HTML is not supported.
            </p>
            <div className="cms-writing">
              <label>
                Markdown
                <textarea
                  className="cms-body-input"
                  aria-describedby="markdown-help"
                  maxLength={100000}
                  value={post.body}
                  onChange={(e) => setPost({ ...post, body: e.target.value })}
                />
              </label>
              <section
                className="cms-preview content-prose"
                aria-label="Live preview"
              >
                <h2>Preview</h2>
                <h1>{post.metadata.title}</h1>
                <p>{post.metadata.description}</p>
                <ReactMarkdown skipHtml>{post.body}</ReactMarkdown>
              </section>
            </div>
          </fieldset>
          <div className="admin-tools">
            <button
              type="button"
              disabled={busy}
              onClick={() => void save(true)}
            >
              Save draft
            </button>
            <button className="cms-primary" type="submit" disabled={busy}>
              Publish
            </button>
            <button type="button" disabled={busy} onClick={close}>
              Back to list
            </button>
            <span role="status">{busy ? "Saving…" : ""}</span>
          </div>
        </form>
      ) : (
        <section className="admin-card" aria-label={`${title} posts`}>
          <div className="admin-tools">
            <label>
              Search posts
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <label>
              Sort
              <select value={sort} onChange={(e) => setSort(e.target.value)}>
                <option value="published">Newest publication date</option>
                <option value="title">Title A–Z</option>
                {collection === "events" && (
                  <option value="date">Latest event date</option>
                )}
              </select>
            </label>
            <button disabled={loading || busy} onClick={() => void load()}>
              Refresh
            </button>
            <button
              disabled={busy}
              onClick={() =>
                open({
                  id: "",
                  metadata: {
                    title: "",
                    description: "",
                    published: new Date().toISOString().slice(0, 10),
                    draft: true,
                    ...(collection === "events" ? { date: "" } : {}),
                  },
                  body: "",
                })
              }
            >
              Create new
            </button>
          </div>
          <p role="status">
            {loading ? "Loading posts…" : `${filtered.length} posts shown`}
          </p>
          {!loading && !filtered.length && (
            <div className="admin-empty">
              <h2>{query ? "No matching posts" : "No posts to show"}</h2>
              <p>
                {query
                  ? "Try a different search."
                  : "Create a post or refresh the list."}
              </p>
            </div>
          )}
          <div className="admin-table">
            <table>
              <thead>
                <tr>
                  {[
                    "Title",
                    "Type",
                    "Published",
                    ...(collection === "events" ? ["Event date"] : []),
                    "Status",
                    "Actions",
                  ].map((h) => (
                    <th key={h} scope="col">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => (
                  <tr key={row.id}>
                    <td>{row.metadata.title}</td>
                    <td>{title}</td>
                    <td>{row.metadata.published.slice(0, 10)}</td>
                    {collection === "events" && (
                      <td>{row.metadata.date?.replace("T", " ")}</td>
                    )}
                    <td>{row.metadata.draft ? "Draft" : "Published"}</td>
                    <td>
                      <button
                        disabled={busy}
                        aria-label={`Edit ${row.metadata.title}`}
                        onClick={() => void edit(row)}
                      >
                        Edit
                      </button>{" "}
                      <button
                        disabled={busy}
                        aria-label={`Delete ${row.metadata.title}`}
                        onClick={() => void remove(row)}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
