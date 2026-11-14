import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { slugify, documentSchema, safeUrl } from "../../lib/content.js";
import "../../styles/content.css";
import { adminApi as api, ApiError } from "./api";
import DeploymentStatus from "./DeploymentStatus";
import MediaPicker from "./MediaPicker";
import { mediaPreview } from "./media-client";
import { markdownImage } from "../../lib/media.js";
import {
  formatMarkdown,
  readRecovery,
  writeRecovery,
  clearRecovery,
} from "../../lib/editor.js";
type Collection = "events" | "fundraising";
type Metadata = {
  title: string;
  description: string;
  published: string;
  draft: boolean;
  image?: string;
  imageAlt?: string;
  date?: string;
  endDate?: string;
  location?: string;
  registrationUrl?: string;
  target?: number;
  contributionUrl?: string;
};
type Post = {
  id: string;
  sha?: string;
  commitSha?: string;
  metadata: Metadata;
  body: string;
};
type Recovery = { post: Post; baseline: string; savedAt: number };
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
  const form = useRef<HTMLFormElement>(null);
  const bodyInput = useRef<HTMLTextAreaElement>(null);
  const lock = useRef(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [recovery, setRecovery] = useState<Recovery | null>(null);
  const [storageNote, setStorageNote] = useState("");
  const [conflict, setConflict] = useState(false);
  const [copyText, setCopyText] = useState("");
  const [commit, setCommit] = useState("");
  const [picker, setPicker] = useState<"featured" | "body" | null>(null);
  const [retryUntil, setRetryUntil] = useState(0);
  useEffect(() => {
    try {
      setRecovery(readRecovery(localStorage, collection));
    } catch {
      setStorageNote("Local recovery is unavailable in this browser.");
    }
  }, [collection]);
  const dirty = !!post && JSON.stringify(post) !== baseline;
  useEffect(() => {
    onDirty(dirty || busy);
    const handler = (event: BeforeUnloadEvent) => {
      if (dirty || busy) {
        event.preventDefault();
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty, busy, onDirty]);
  useEffect(() => {
    if (!post || recovery) return;
    try {
      if (dirty) {
        writeRecovery(localStorage, collection, post, baseline);
        setStorageNote("Unsaved changes preserved on this device.");
      } else {
        clearRecovery(localStorage, collection);
        setStorageNote("");
      }
    } catch {
      setStorageNote(
        "Local recovery could not be saved. Copy your changes before leaving.",
      );
    }
  }, [post, baseline, dirty, collection, recovery]);
  function failed(error: unknown) {
    setError((error as Error).message);
    if (error instanceof ApiError) {
      setFields(error.fields);
      if (error.status === 409 || error.code === "uncertain_write")
        setConflict(true);
      if (error.retryAfter) setRetryUntil(Date.now() + error.retryAfter * 1000);
    }
  }
  function forgetRecovery() {
    try {
      clearRecovery(localStorage, collection);
      setRecovery(null);
      setStorageNote("");
    } catch {
      setStorageNote("The browser could not discard the recovery copy.");
    }
  }
  function restore() {
    if (!recovery) return;
    setPost(recovery.post);
    setBaseline(recovery.baseline);
    setRecovery(null);
    setMessage(
      "Local changes restored. Nothing has been committed. Check the repository version before saving if others may have edited this post.",
    );
  }
  function format(kind: string) {
    const input = bodyInput.current;
    if (!input || !post) return;
    const next = formatMarkdown(
      post.body,
      input.selectionStart,
      input.selectionEnd,
      kind,
    );
    setPost({ ...post, body: next.body });
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(next.start, next.end);
    });
  }
  async function copyChanges() {
    if (!post) return;
    const text = JSON.stringify(post, null, 2);
    setCopyText(text);
    try {
      await navigator.clipboard.writeText(text);
      setMessage("Local changes copied, including all metadata.");
    } catch {
      setMessage("Select and copy the local changes below.");
    }
  }
  async function reloadLatest() {
    if (
      !post ||
      lock.current ||
      !confirm(
        "Replace the editor with the latest repository version? Copy your local changes first.",
      )
    )
      return;
    lock.current = true;
    setBusy(true);
    try {
      const result = await api(`${collection}/${post.id}`);
      open(result.item);
      forgetRecovery();
      setMessage("Latest repository version loaded.");
    } catch (error) {
      failed(error);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function load() {
    setLoading(true);
    setError("");
    try {
      const result = await api(collection);
      setRows(result.items);
      setWarnings(result.warnings || []);
    } catch (e) {
      failed(e);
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
    setConflict(false);
    setFields({});
    setCopyText("");
  }
  function close() {
    if (
      !dirty ||
      confirm(
        "Leave the editor with unsaved changes? They have not been saved to GitHub.",
      )
    ) {
      setPost(null);
      setError("");
      setConflict(false);
      setCopyText("");
      try {
        setRecovery(readRecovery(localStorage, collection));
      } catch {}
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
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      open((await api(`${collection}/${row.id}`)).item);
    } catch (e) {
      failed(e);
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  async function save(draft: boolean) {
    if (!post || lock.current || conflict) return;
    if (Date.now() < retryUntil) {
      setError(
        "GitHub rate limit: wait until " +
          new Date(retryUntil).toLocaleTimeString() +
          " before saving again.",
      );
      return;
    }
    if (!form.current?.reportValidity()) return;
    const value = {
      metadata: Object.fromEntries(
        Object.entries({ ...post.metadata, draft }).filter(
          ([, v]) => v !== undefined && v !== "",
        ),
      ),
      body: post.body,
    };
    const validation = documentSchema(collection).safeParse(value);
    if (!validation.success) {
      setFields(
        Object.fromEntries(
          validation.error.issues.map((issue) => [
            issue.path.join("."),
            issue.message,
          ]),
        ),
      );
      setError("Check the highlighted fields before saving.");
      return;
    }
    if (
      !draft &&
      !confirm(
        "Publish this post? This saves a commit and starts the deployment pipeline. The website changes only after deployment succeeds.",
      )
    )
      return;
    if (
      draft &&
      post.sha &&
      !post.metadata.draft &&
      !confirm(
        "Save this published post as a draft? It will be removed from the public site after deployment.",
      )
    )
      return;
    lock.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    setFields({});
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
      setConflict(false);
      setCopyText("");
      forgetRecovery();
      setCommit(result.item.commitSha || "");
      setRows((previous) => [
        ...previous.filter((r) => r.id !== result.item.id),
        result.item,
      ]);
      setMessage(
        draft
          ? "Draft saved to GitHub. Public removal, if applicable, still requires deployment."
          : "Publication commit saved to GitHub. The live website has not yet been verified.",
      );
    } catch (e) {
      failed(e);
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  async function remove(row: Post) {
    if (lock.current) return;
    if (Date.now() < retryUntil) {
      setError("GitHub rate limit: wait before deleting.");
      return;
    }
    if (
      !confirm(
        `Delete “${row.metadata.title}”? This commits a deletion to GitHub.`,
      )
    )
      return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await api(`${collection}/${row.id}`, "DELETE", {
        sha: row.sha,
      });
      setCommit(result.commitSha || "");
      setRows((r) => r.filter((p) => p.id !== row.id));
      setMessage(
        "Deleted from GitHub. The public site will update after deployment.",
      );
    } catch (e) {
      failed(e);
      if (e instanceof ApiError && e.status === 409)
        setMessage(
          "Deletion cancelled: refresh the list to review the latest version before deleting again.",
        );
    } finally {
      setBusy(false);
      lock.current = false;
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
      <div key={key} className="cms-field">
        <label htmlFor={`field-${key}`}>{label}</label>
        <input
          id={`field-${key}`}
          aria-invalid={!!fields[`metadata.${key}`]}
          aria-describedby={
            fields[`metadata.${key}`] ? `error-${key}` : undefined
          }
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
        {fields[`metadata.${key}`] && (
          <small id={`error-${key}`} className="cms-field-error">
            {fields[`metadata.${key}`]}
          </small>
        )}
      </div>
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
      {error && (
        <div role="alert" className="cms-feedback">
          <p>{error}</p>
          {Object.keys(fields).length > 0 && (
            <ul>
              {Object.entries(fields).map(([name, message]) => (
                <li key={name}>
                  {name.replace("metadata.", "")}: {message}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {warnings.length > 0 && (
        <aside className="cms-feedback">
          <strong>Some documents need attention</strong>
          <ul>
            {warnings.map((warning, i) => (
              <li key={i}>{warning}</li>
            ))}
          </ul>
          <p>Other posts can still be managed.</p>
        </aside>
      )}
      {recovery && (
        <section className="cms-feedback" aria-label="Recover unsaved changes">
          <h2>Unsaved changes found</h2>
          <p>
            A local copy of “{recovery.post.metadata.title || "Untitled post"}”
            was saved {new Date(recovery.savedAt).toLocaleString("en-AU")}. It
            has not been committed.
          </p>
          <button onClick={restore}>Restore local changes</button>{" "}
          <button
            onClick={() => {
              if (confirm("Discard this local recovery copy?"))
                forgetRecovery();
            }}
          >
            Discard local copy
          </button>
        </section>
      )}
      {conflict && post && (
        <section
          className="cms-feedback"
          aria-label="Resolve conflicting changes"
        >
          <h2>Your local changes are safe in this editor</h2>
          <p>
            The repository may contain another version. Copy your work before
            loading the latest version. Saving is paused until you review it.
          </p>
          <button type="button" onClick={() => void copyChanges()}>
            Copy local changes
          </button>{" "}
          <button
            type="button"
            disabled={busy}
            onClick={() => void reloadLatest()}
          >
            Load latest repository version
          </button>
          <p>
            For a duplicate new web address, choose another address to create a
            separate post.
          </p>
          {!post.sha && (
            <button type="button" onClick={() => setConflict(false)}>
              I have chosen a different address
            </button>
          )}
        </section>
      )}
      {copyText && (
        <label className="cms-copy">
          Local changes to copy
          <textarea
            readOnly
            value={copyText}
            onFocus={(event) => event.target.select()}
          />
        </label>
      )}
      {commit && <DeploymentStatus sha={commit} />}
      {message && <p role="status">{message}</p>}
      {picker && post && (
        <MediaPicker
          onClose={() => setPicker(null)}
          onSelect={(item, alt) => {
            if (picker === "featured") {
              setPost({
                ...post,
                metadata: { ...post.metadata, image: item.url, imageAlt: alt },
              });
            } else {
              const input = bodyInput.current;
              const start = input?.selectionStart ?? post.body.length;
              const end = input?.selectionEnd ?? start;
              const insertion = markdownImage(item.url, alt);
              setPost({
                ...post,
                body:
                  post.body.slice(0, start) +
                  "\n" +
                  insertion +
                  "\n" +
                  post.body.slice(end),
              });
            }
          }}
        />
      )}
      {post ? (
        <form
          ref={form}
          className="admin-card cms-editor"
          onSubmit={(e) => {
            e.preventDefault();
            void save(false);
          }}
        >
          <h2 ref={heading} tabIndex={-1}>
            {post.sha ? "Edit post" : "Create post"}
          </h2>
          <p role="status">
            {dirty
              ? "Unsaved changes"
              : !post.sha
                ? "New post · not saved to GitHub"
                : post.metadata.draft
                  ? "Saved draft"
                  : "Saved for publication"}{" "}
            ·{" "}
            {post.sha
              ? "The web address stays the same when the title changes."
              : "The title generates a web address; you can adjust it below."}
          </p>
          <p className="cms-local-status" role="status">
            {storageNote}
          </p>
          <fieldset disabled={busy}>
            <legend>Post details</legend>
            <div className="cms-fields">
              {field("title", "Title", "text", true)}
              <div className="cms-field">
                <label htmlFor="post-id">Web address</label>
                <input
                  id="post-id"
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
              </div>
              <div className="cms-field cms-wide">
                <label htmlFor="post-description">Description</label>
                <textarea
                  id="post-description"
                  aria-invalid={!!fields["metadata.description"]}
                  aria-describedby={
                    fields["metadata.description"]
                      ? "error-description"
                      : undefined
                  }
                  required
                  maxLength={2000}
                  value={post.metadata.description}
                  onChange={(e) => change("description", e.target.value)}
                />
                {fields["metadata.description"] && (
                  <small id="error-description">
                    {fields["metadata.description"]}
                  </small>
                )}
              </div>
              {field("published", "Publication date", "date", true)}
              <div className="cms-field cms-wide">
                {field("image", "Image URL or site path")}
                <div>
                  <button type="button" onClick={() => setPicker("featured")}>
                    {post.metadata.image
                      ? "Replace image"
                      : "Choose or upload image"}
                  </button>{" "}
                  {post.metadata.image && (
                    <button
                      type="button"
                      onClick={() =>
                        setPost({
                          ...post,
                          metadata: {
                            ...post.metadata,
                            image: undefined,
                            imageAlt: undefined,
                          },
                        })
                      }
                    >
                      Remove image
                    </button>
                  )}
                </div>
                {post.metadata.image && safeUrl(post.metadata.image) && (
                  <img
                    className="cms-selected-image"
                    src={mediaPreview(post.metadata.image)}
                    alt={post.metadata.imageAlt || ""}
                  />
                )}
              </div>
              {field("imageAlt", "Image alt text")}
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
              <div className="cms-markdown">
                <div
                  role="group"
                  aria-label="Markdown formatting"
                  className="cms-formatting"
                >
                  {[
                    ["bold", "Bold"],
                    ["italic", "Italic"],
                    ["heading", "Heading"],
                    ["list", "List"],
                    ["quote", "Quote"],
                    ["link", "Link"],
                  ].map(([kind, label]) => (
                    <button
                      key={kind}
                      type="button"
                      disabled={busy}
                      onClick={() => format(kind)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <button type="button" onClick={() => setPicker("body")}>
                  Insert image from library
                </button>
                <label htmlFor="markdown-body">Markdown</label>
                <textarea
                  id="markdown-body"
                  ref={bodyInput}
                  className="cms-body-input"
                  aria-invalid={!!fields.body}
                  aria-describedby={
                    fields.body ? "markdown-help error-body" : "markdown-help"
                  }
                  maxLength={100000}
                  value={post.body}
                  onChange={(e) => setPost({ ...post, body: e.target.value })}
                />
                {fields.body && (
                  <small id="error-body" className="cms-field-error">
                    {fields.body}
                  </small>
                )}
              </div>
              <section
                className="cms-preview content-prose"
                aria-label="Live preview"
              >
                <h2>Preview</h2>
                <h1>{post.metadata.title}</h1>
                <p>{post.metadata.description}</p>
                {post.metadata.image && safeUrl(post.metadata.image) && (
                  <img
                    src={mediaPreview(post.metadata.image)}
                    alt={post.metadata.imageAlt || ""}
                  />
                )}
                {collection === "events" && post.metadata.date && (
                  <p>
                    <strong>Event date:</strong>{" "}
                    {post.metadata.date.slice(0, 10)}
                    {post.metadata.location && ` · ${post.metadata.location}`}
                  </p>
                )}
                {collection === "fundraising" && post.metadata.target && (
                  <p>
                    Fundraising target:{" "}
                    {post.metadata.target.toLocaleString("en-AU", {
                      style: "currency",
                      currency: "AUD",
                    })}
                  </p>
                )}
                <ReactMarkdown
                  skipHtml
                  components={{
                    img: ({ src, alt }) => (
                      <img
                        src={
                          typeof src === "string"
                            ? mediaPreview(src)
                            : undefined
                        }
                        alt={alt || ""}
                      />
                    ),
                  }}
                  urlTransform={(url) => (safeUrl(url) ? url : "")}
                >
                  {post.body}
                </ReactMarkdown>
              </section>
            </div>
          </fieldset>
          <div className="admin-tools">
            <button
              type="button"
              disabled={busy || conflict}
              onClick={() => void save(true)}
            >
              Save draft
            </button>
            <button
              className="cms-primary"
              type="submit"
              disabled={busy || conflict}
            >
              Publish
            </button>
            <button type="button" disabled={busy} onClick={close}>
              Back to list
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void copyChanges()}
            >
              Copy local changes
            </button>
            <span role="status">{busy ? "Working…" : ""}</span>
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
              disabled={busy || !!recovery}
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
          {!loading && !error && !filtered.length && (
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
                    "Publication date",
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
                    <td>
                      {row.metadata.draft ? "Draft" : "Published in repository"}
                    </td>
                    <td>
                      <button
                        disabled={busy || !!recovery}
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
