import { useCms } from "./context";
import { useEffect, useRef, useState } from "react";
import {
  mediaRequest,
  uploadMedia,
  optimiseImage,
  MediaApiError,
  type MediaItem,
} from "./media-client";
import DeploymentStatus from "./DeploymentStatus";
import { mediaFilename } from "../lib/media.js";
type Pending = Awaited<ReturnType<typeof optimiseImage>>;
export default function MediaLibrary({
  onSelect,
  onBusy,
  onDirty,
}: {
  onSelect?: (item: MediaItem, alt: string) => void;
  onBusy?: (value: boolean) => void;
  onDirty?: (value: boolean) => void;
}) {
  const config = useCms();
  const [items, setItems] = useState<MediaItem[]>([]),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [warnings, setWarnings] = useState<string[]>([]);
  const [query, setQuery] = useState(""),
    [sort, setSort] = useState("date"),
    [selected, setSelected] = useState<MediaItem>(),
    [alt, setAlt] = useState(""),
    [pending, setPending] = useState<Pending>(),
    [preview, setPreview] = useState(""),
    [uploadAlt, setUploadAlt] = useState(""),
    [progress, setProgress] = useState(0),
    [commit, setCommit] = useState(""),
    [copyUrl, setCopyUrl] = useState(""),
    [references, setReferences] = useState<
      { path: string; title?: string; collection?: string; draft?: boolean }[]
    >([]),
    [dragging, setDragging] = useState(false);
  const lock = useRef(false),
    xhr = useRef<XMLHttpRequest | null>(null),
    fileInput = useRef<HTMLInputElement>(null),
    retryUntil = useRef(0);
  useEffect(() => {
    onBusy?.(busy);
    onDirty?.(
      busy || !!pending || (!!selected && alt !== (selected.alt || "")),
    );
    const before = (event: BeforeUnloadEvent) => {
      if (busy || pending || (selected && alt !== (selected.alt || "")))
        event.preventDefault();
    };
    window.addEventListener("beforeunload", before);
    return () => window.removeEventListener("beforeunload", before);
  }, [busy, pending, selected, alt, onBusy, onDirty]);
  useEffect(() => {
    if (!pending) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(pending.blob);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [pending?.blob]);
  useEffect(() => () => xhr.current?.abort(), []);
  function fail(error: unknown) {
    setError((error as Error).message);
    if (error instanceof MediaApiError) {
      setReferences(error.references || []);
      if (error.retryAfter)
        retryUntil.current = Date.now() + error.retryAfter * 1000;
    }
  }
  async function load() {
    setLoading(true);
    setError("");
    try {
      const result = await mediaRequest();
      setItems(result.items);
      setWarnings(result.warnings || []);
      setSelected((current) =>
        current
          ? result.items.find((item: MediaItem) => item.name === current.name)
          : undefined,
      );
    } catch (error) {
      fail(error);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  function begin() {
    if (lock.current) return false;
    if (loading) {
      setError(
        "Wait for the library to finish loading before changing images.",
      );
      return false;
    }
    if (Date.now() < retryUntil.current) {
      setError(
        "GitHub rate limit: wait until " +
          new Date(retryUntil.current).toLocaleTimeString() +
          " before trying again.",
      );
      return false;
    }
    lock.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    setReferences([]);
    return true;
  }
  function finish() {
    lock.current = false;
    setBusy(false);
    xhr.current = null;
  }
  async function choose(file?: File) {
    if (!file || !begin()) return;
    if (pending && !confirm("Replace the image awaiting upload?")) {
      finish();
      return;
    }
    try {
      setPending(await optimiseImage(file));
      setUploadAlt("");
      setMessage(
        "Image optimised locally. Review the preview before uploading.",
      );
    } catch (error) {
      fail(error);
    } finally {
      finish();
      if (fileInput.current) fileInput.current.value = "";
    }
  }
  async function upload() {
    if (!pending || !begin()) return;
    setProgress(0);
    try {
      const result = await uploadMedia(
        {
          name: pending.name,
          uploadId: pending.uploadId,
          alt: uploadAlt,
          content: pending.content,
        },
        setProgress,
        (value) => (xhr.current = value),
      );
      setItems((previous) => [
        result.item,
        ...previous.filter((item) => item.name !== result.item.name),
      ]);
      setSelected(result.item);
      setAlt(result.item.alt || "");
      setCommit(result.item.commitSha || "");
      setPending(undefined);
      setMessage(
        "Image committed to GitHub. It can be selected now; its public URL requires a successful deployment.",
      );
    } catch (error) {
      fail(error);
    } finally {
      finish();
    }
  }
  async function saveAlt() {
    if (!selected || !begin()) return;
    try {
      const { item } = await mediaRequest(selected.name, "PUT", {
        sha: selected.sha,
        alt,
        revision: selected.revision,
      });
      setItems((previous) =>
        previous.map((value) => (value.name === item.name ? item : value)),
      );
      setSelected(item);
      setAlt(item.alt || "");
      setCommit(item.commitSha || "");
      setMessage(
        "Default image description saved to GitHub. Existing posts retain their own alt text.",
      );
    } catch (error) {
      fail(error);
    } finally {
      finish();
    }
  }
  async function remove() {
    if (
      !selected ||
      !confirm(
        `Delete “${selected.name}”? Images used by saved posts cannot be deleted. Public removal still requires deployment.`,
      ) ||
      !begin()
    )
      return;
    try {
      const result = await mediaRequest(selected.name, "DELETE", {
        sha: selected.sha,
      });
      setItems((previous) =>
        previous.filter((value) => value.name !== selected.name),
      );
      setSelected(undefined);
      setCommit(result.commitSha || "");
      setMessage(
        "Image deletion committed to GitHub. The public file will be removed after deployment.",
      );
    } catch (error) {
      fail(error);
    } finally {
      finish();
    }
  }
  async function copy() {
    if (!selected) return;
    const url = new URL(selected.url, location.origin).href;
    setCopyUrl(url);
    try {
      await navigator.clipboard.writeText(url);
      setMessage(
        "Public image URL copied. New uploads need deployment before this URL is available.",
      );
    } catch {
      setMessage("Select and copy the public URL below.");
    }
  }
  function select(item: MediaItem) {
    if (
      selected &&
      alt !== (selected.alt || "") &&
      !confirm("Leave the unsaved default description?")
    )
      return;
    setSelected(item);
    setAlt(item.alt || "");
    setError("");
    setMessage("");
    setReferences([]);
    setCopyUrl("");
  }
  const visible = items
    .filter((item) =>
      `${item.name} ${item.alt || ""}`
        .toLowerCase()
        .includes(query.toLowerCase()),
    )
    .sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name)
        : (b.uploadedAt || "").localeCompare(a.uploadedAt || "") ||
          a.name.localeCompare(b.name),
    );
  return (
    <div className="cms-media" aria-busy={busy || loading}>
      {!onSelect && (
        <header className="admin-heading">
          <div>
            <p className="admin-eyebrow">WEBSITE IMAGES</p>
            <h1>Media Library</h1>
            <p>
              Upload artwork, add descriptions and choose images for your posts.
            </p>
          </div>
        </header>
      )}
      {error && (
        <div className="cms-feedback" role="alert">
          <p>{error}</p>
          {references.length > 0 && (
            <>
              <strong>Used by these saved posts:</strong>
              <ul>
                {references.map((ref) => (
                  <li key={ref.path}>
                    {ref.title || ref.path}
                    {ref.collection &&
                      ` · ${config.collections[ref.collection]?.label || ref.collection}`}
                    {ref.draft !== undefined &&
                      ` · ${ref.draft ? "Draft" : "Published in repository"}`}
                  </li>
                ))}
              </ul>
              <p>
                Remove the image from these posts and save them before deleting
                it.
              </p>
            </>
          )}
        </div>
      )}
      {message && <p role="status">{message}</p>}
      {warnings.length > 0 && (
        <aside className="cms-feedback">
          <strong>Some files are not managed images</strong>
          <ul>
            {warnings.map((warning, index) => (
              <li key={index}>{warning}</li>
            ))}
          </ul>
        </aside>
      )}
      {commit && <DeploymentStatus sha={commit} />}
      <section
        className={`admin-card cms-media-upload ${dragging ? "is-dragging" : ""}`}
        aria-label="Upload an image"
        onDragOver={(event) => {
          event.preventDefault();
          if (!busy) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          if (!busy) {
            if (event.dataTransfer.files.length > 1)
              setError("Choose one image at a time.");
            else void choose(event.dataTransfer.files[0]);
          }
        }}
      >
        <h2>Upload an image</h2>
        <p>
          Drop a JPEG, PNG or WebP image here, or choose a file. Static images
          only, up to 12 MiB. Images are resized to at most 2000px and optimised
          as WebP before uploading.
        </p>
        <label className="cms-file-label">
          Choose image
          <input
            ref={fileInput}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={busy || loading}
            onChange={(event) => void choose(event.target.files?.[0])}
          />
        </label>
        {pending && (
          <div className="cms-upload-review">
            <img src={preview} alt="Image awaiting upload" />
            <div>
              <label htmlFor="upload-name">Image name</label>
              <input
                id="upload-name"
                value={pending.name}
                maxLength={200}
                disabled={busy}
                onChange={(event) =>
                  setPending({
                    ...pending,
                    name: event.target.value,
                    filename: mediaFilename(
                      event.target.value,
                      pending.uploadId,
                    ),
                  })
                }
              />
              <small>Stored filename: {pending.filename}</small>
              <p>
                {pending.width} × {pending.height}px ·{" "}
                {(pending.size / 1024).toFixed(1)} KiB · WebP
              </p>
              <label htmlFor="upload-alt">Default alt text</label>
              <textarea
                id="upload-alt"
                maxLength={500}
                value={uploadAlt}
                disabled={busy}
                onChange={(event) => setUploadAlt(event.target.value)}
              />
              <p>
                Describe the artwork’s key information. Leave blank only for
                decorative images.
              </p>
              <button
                type="button"
                disabled={busy || loading || !pending.name.trim()}
                onClick={() => void upload()}
              >
                Upload image
              </button>{" "}
              <button
                type="button"
                disabled={busy}
                onClick={() => setPending(undefined)}
              >
                Discard upload
              </button>
            </div>
          </div>
        )}
        {busy && (
          <div role="status">
            <p>
              {xhr.current
                ? progress < 100
                  ? "Uploading image…"
                  : "Transferred. Validating and committing to GitHub…"
                : "Processing image request…"}
            </p>
            {xhr.current && (
              <>
                <progress
                  aria-label="Upload transfer progress"
                  max={100}
                  value={progress}
                />
                <button type="button" onClick={() => xhr.current?.abort()}>
                  Cancel upload
                </button>
              </>
            )}
          </div>
        )}
      </section>
      <section
        className="admin-card cms-media-directory"
        aria-label="Image library"
      >
        <div className="admin-tools">
          <label>
            Search images
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <label>
            Sort images
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value)}
            >
              <option value="date">Newest uploads first</option>
              <option value="name">Filename A–Z</option>
            </select>
          </label>
          <button
            type="button"
            disabled={busy || loading}
            onClick={() => void load()}
          >
            Refresh images
          </button>
        </div>
        <p role="status">
          {loading ? "Loading images…" : `${visible.length} images shown`}
        </p>
        {!loading && !error && !visible.length && (
          <div className="admin-empty">
            <h2>
              {query ? "No matching images" : "Your image library is empty"}
            </h2>
            <p>
              {query
                ? "Try another filename or description."
                : "Upload promotional artwork to get started."}
            </p>
          </div>
        )}
        <div className="cms-media-grid">
          {visible.map((item) => (
            <button
              type="button"
              key={item.name}
              className="cms-media-tile"
              aria-pressed={selected?.name === item.name}
              disabled={busy}
              onClick={() => select(item)}
            >
              <img
                src={`/api/admin/media/${item.name}/preview`}
                alt=""
                loading="lazy"
              />
              <span>{item.name}</span>
              <small>
                {item.width && item.height
                  ? `${item.width} × ${item.height}px · `
                  : ""}
                {(item.size / 1024).toFixed(1)} KiB
              </small>
            </button>
          ))}
        </div>
      </section>
      {selected && (
        <section
          className="admin-card cms-media-details"
          aria-label="Selected image details"
        >
          <h2>Image details</h2>
          <div className="cms-upload-review">
            <img src={`/api/admin/media/${selected.name}/preview`} alt={alt} />
            <div>
              <dl>
                <dt>Filename</dt>
                <dd>{selected.name}</dd>
                <dt>Dimensions</dt>
                <dd>
                  {selected.width && selected.height
                    ? `${selected.width} × ${selected.height}px`
                    : "Not recorded (unmanaged upload)"}
                </dd>
                <dt>Size and format</dt>
                <dd>{(selected.size / 1024).toFixed(1)} KiB · WebP</dd>
                <dt>Uploaded</dt>
                <dd>
                  {selected.uploadedAt
                    ? new Date(selected.uploadedAt).toLocaleString("en-AU")
                    : "Not recorded"}
                </dd>
              </dl>
              <label htmlFor="media-alt">
                {onSelect ? "Alt text for this selection" : "Default alt text"}
              </label>
              <textarea
                id="media-alt"
                value={alt}
                maxLength={500}
                disabled={busy}
                onChange={(event) => setAlt(event.target.value)}
              />
              <p>
                Posts can use their own descriptions. Saving a library default
                does not change existing post alt text.
              </p>
              <div className="cms-media-actions">
                {onSelect && (
                  <button
                    type="button"
                    className="cms-primary"
                    disabled={busy}
                    onClick={() => onSelect(selected, alt)}
                  >
                    Use image
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy || alt === (selected.alt || "")}
                  onClick={() => void saveAlt()}
                >
                  Save default description
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void copy()}
                >
                  Copy URL
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void remove()}
                >
                  Delete image
                </button>
              </div>
              {copyUrl && (
                <label>
                  Public image URL
                  <input
                    readOnly
                    value={copyUrl}
                    onFocus={(event) => event.target.select()}
                  />
                </label>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
