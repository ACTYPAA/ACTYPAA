import {
  mediaFilename,
  sourceInfo,
  boundedDimensions,
  MAX_SOURCE_BYTES,
  MAX_MEDIA_BYTES,
  MAX_MEDIA_SIDE,
} from "../lib/media.js";
export type MediaItem = {
  name: string;
  url: string;
  sha: string;
  revision?: string;
  size: number;
  width?: number;
  height?: number;
  mime: string;
  alt?: string;
  uploadedAt?: string;
  commitSha?: string;
};
export class MediaApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
    public references: {
      path: string;
      title?: string;
      collection?: string;
      draft?: boolean;
    }[] = [],
    public retryAfter?: number,
  ) {
    super(message);
  }
}
export async function mediaRequest(path = "", method = "GET", body?: unknown) {
  let response: Response;
  try {
    response = await fetch(`/api/admin/media${path ? "/" + path : ""}`, {
      method,
      cache: "no-store",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(60000),
    });
  } catch {
    throw new MediaApiError(
      "The result could not be confirmed. Refresh the library before retrying.",
      502,
      "uncertain_write",
    );
  }
  if (response.redirected || response.status === 401)
    throw new MediaApiError(
      "Sign-in expired. Reload the page to sign in.",
      401,
    );
  let value;
  try {
    value = await response.json();
  } catch {
    throw new MediaApiError(
      "Unable to read the response. Refresh the library before retrying.",
      502,
      "uncertain_write",
    );
  }
  if (!response.ok)
    throw new MediaApiError(
      value.error || "Media request failed.",
      response.status,
      value.code,
      value.references,
      value.retryAfter,
    );
  return value;
}
export function uploadMedia(
  body: unknown,
  progress: (value: number) => void,
  onReady: (xhr: XMLHttpRequest) => void,
): Promise<{ item: MediaItem }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    onReady(xhr);
    xhr.open("POST", "/api/admin/media");
    xhr.setRequestHeader("Content-Type", "application/json");
    xhr.timeout = 60000;
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable)
        progress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onerror =
      xhr.ontimeout =
      xhr.onabort =
        () =>
          reject(
            new MediaApiError(
              "Upload interrupted. It may already be committed; refresh the library before retrying this same upload.",
              502,
              "uncertain_write",
            ),
          );
    xhr.onload = () => {
      let value;
      try {
        value = JSON.parse(xhr.responseText);
      } catch {
        reject(
          new MediaApiError(
            "Unreadable response. Check sign-in and refresh the library before retrying.",
            502,
            "uncertain_write",
          ),
        );
        return;
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(value);
      else
        reject(
          new MediaApiError(
            value.error || "Upload failed.",
            xhr.status,
            value.code,
            value.references,
            value.retryAfter,
          ),
        );
    };
    xhr.send(JSON.stringify(body));
  });
}
export async function optimiseImage(file: File) {
  if (file.size > MAX_SOURCE_BYTES)
    throw Error("Choose an image smaller than 12 MiB.");
  if (!file.size) throw Error("This image is empty.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const info = sourceInfo(bytes);
  boundedDimensions(info.width, info.height, 8192, 24_000_000);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw Error(
      "The browser could not decode this image. Try exporting it as JPEG, PNG or WebP.",
    );
  }
  try {
    boundedDimensions(bitmap.width, bitmap.height, 8192, 24_000_000);
    let scale = Math.min(
      1,
      MAX_MEDIA_SIDE / bitmap.width,
      MAX_MEDIA_SIDE / bitmap.height,
    );
    let blob: Blob | null = null;
    const canvas = document.createElement("canvas");
    for (let attempt = 0; attempt < 5; attempt++) {
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d", { alpha: true });
      if (!context)
        throw Error("Image optimisation is unavailable in this browser.");
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/webp", attempt === 0 ? 0.82 : 0.74),
      );
      if (!blob || blob.type !== "image/webp")
        throw Error(
          "This browser cannot export WebP. Please use a current browser.",
        );
      if (blob.size <= MAX_MEDIA_BYTES) break;
      scale *= 0.8;
    }
    if (!blob || blob.size > MAX_MEDIA_BYTES)
      throw Error(
        "This artwork is still too large after optimisation. Try a smaller source image.",
      );
    const content = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1]);
      reader.onerror = () =>
        reject(Error("Unable to read the optimised image."));
      reader.readAsDataURL(blob!);
    });
    const uploadId = crypto.randomUUID();
    return {
      name: file.name,
      uploadId,
      filename: mediaFilename(file.name, uploadId),
      blob,
      content,
      width: canvas.width,
      height: canvas.height,
      size: blob.size,
    };
  } finally {
    bitmap.close();
  }
}
export function mediaPreview(url: string, prefix: string) {
  try {
    const name = url.startsWith(prefix) ? url.slice(prefix.length) : "";
    return /^[a-z0-9]+(?:-[a-z0-9]+)*\.webp$/.test(name)
      ? `/api/admin/media/${name}/preview`
      : url;
  } catch {
    return url;
  }
}
