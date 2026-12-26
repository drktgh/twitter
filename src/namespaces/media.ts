import { TwitterApiError } from "../errors.ts";
import type { MediaUploadResult } from "../models/types.ts";
import type { MediaUploadOptions } from "../types.ts";
import { getPath, type ClientCore } from "./index.ts";

const UPLOAD_HOST = "https://upload.x.com";
const DEFAULT_CHUNK_SIZE = 2 * 1024 * 1024;
const DEFAULT_VIDEO_CHUNK_SIZE = 5 * 1024 * 1024;
const DEFAULT_MAX_RETRIES = 2;
const RETRYABLE_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

export interface MediaSubtitleEntry {
  readonly media_id: string;
  readonly language_code: string;
  readonly display_name: string;
}

export interface MediaNamespace {
  upload(data: Uint8Array | ArrayBuffer, options: MediaUploadOptions): Promise<MediaUploadResult>;
  uploadFromUrl(
    sourceUrl: string,
    options?: Omit<MediaUploadOptions, "mimeType"> & { readonly mimeType?: string },
  ): Promise<MediaUploadResult>;
  setAltText(mediaId: string, altText: string): Promise<unknown>;
  addSubtitles(
    mediaId: string,
    mediaCategory: string,
    subtitles: readonly MediaSubtitleEntry[],
  ): Promise<unknown>;
  deleteMediaTags(tweetId: string): Promise<unknown>;
}

function inferCategory(mimeType: string): NonNullable<MediaUploadOptions["category"]> {
  if (mimeType === "image/gif") return "tweet_gif";
  if (mimeType.startsWith("video/")) return "amplify_video";
  return "tweet_image";
}

function throwIfAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) return;
  const reason = signal.reason;
  if (reason instanceof Error) throw reason;
  throw new Error(typeof reason === "string" ? reason : "Media upload aborted");
}

function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  throwIfAborted(signal);
  return new Promise((resolve, reject) => {
    const onAbort = (): void => {
      clearTimeout(timer);
      const reason = signal?.reason;
      reject(
        reason instanceof Error
          ? reason
          : new Error(typeof reason === "string" ? reason : "Media upload aborted"),
      );
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

async function withRetries<T>(
  fn: () => Promise<T>,
  maxRetries: number,
  signal?: AbortSignal,
): Promise<T> {
  let attempt = 0;
  while (true) {
    throwIfAborted(signal);
    try {
      return await fn();
    } catch (err) {
      const retryable = err instanceof TwitterApiError && RETRYABLE_STATUSES.has(err.status);
      if (!retryable || attempt >= maxRetries) {
        throw err;
      }
      const backoffMs = err.rateLimit?.retryAfterMs ?? Math.min(5_000, 300 * 2 ** attempt);
      attempt += 1;
      await sleepAbortable(Math.max(50, backoffMs), signal);
    }
  }
}

export function createMediaNamespace(core: ClientCore): MediaNamespace {
  const log = core.logger;
  const ns: MediaNamespace = {
    async upload(input, options) {
      throwIfAborted(options.signal);
      const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
      const isVideo = options.mimeType.startsWith("video/");
      const rawChunkSize =
        options.chunkSizeBytes ?? (isVideo ? DEFAULT_VIDEO_CHUNK_SIZE : DEFAULT_CHUNK_SIZE);
      const chunkSize =
        Number.isFinite(rawChunkSize) && rawChunkSize >= 1
          ? Math.floor(rawChunkSize)
          : isVideo
            ? DEFAULT_VIDEO_CHUNK_SIZE
            : DEFAULT_CHUNK_SIZE;
      const category = options.category ?? inferCategory(options.mimeType);
      const uploadPath = options.useV2 ? "/i/media/upload2.json" : "/i/media/upload.json";
      log.debug(
        {
          uploadPath,
          totalBytes: bytes.byteLength,
          mimeType: options.mimeType,
          category: options.category,
        },
        "media upload INIT",
      );
      const rawMaxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
      const maxRetries =
        Number.isFinite(rawMaxRetries) && rawMaxRetries >= 0
          ? Math.floor(rawMaxRetries)
          : DEFAULT_MAX_RETRIES;

      const initRaw = await withRetries(
        () =>
          core.rest(uploadPath, {
            host: UPLOAD_HOST,
            method: "POST",
            contentType: "form",
            requireAuth: true,
            body: {
              command: "INIT",
              total_bytes: String(bytes.byteLength),
              media_type: options.mimeType,
              media_category: category,
            },
          }),
        maxRetries,
        options.signal,
      );

      const mediaIdVal = getPath(initRaw, "media_id_string") ?? getPath(initRaw, "media_id");
      const mediaId =
        typeof mediaIdVal === "string" || typeof mediaIdVal === "number" ? String(mediaIdVal) : "";
      log.debug({ mediaId, uploadPath }, "media upload INIT complete");
      if (!mediaId) {
        throw new TwitterApiError("Media upload INIT did not return media_id_string", {
          status: 500,
          url: `${UPLOAD_HOST}${uploadPath}`,
          body: initRaw,
        });
      }

      let segmentIndex = 0;
      for (let offset = 0; offset < bytes.byteLength; offset += chunkSize) {
        const chunk = bytes.subarray(offset, Math.min(bytes.byteLength, offset + chunkSize));
        const currentIndex = segmentIndex;
        await withRetries(
          () =>
            core.rest(uploadPath, {
              host: UPLOAD_HOST,
              method: "POST",
              contentType: "multipart",
              requireAuth: true,
              query: {
                command: "APPEND",
                media_id: mediaId,
                segment_index: currentIndex,
              },
              multipart: [
                {
                  name: "media",
                  value: chunk,
                  filename: "blob",
                  contentType: options.mimeType,
                },
              ],
            }),
          maxRetries,
          options.signal,
        );
        segmentIndex += 1;
      }

      let finalRaw = await withRetries(
        () =>
          core.rest(uploadPath, {
            host: UPLOAD_HOST,
            method: "POST",
            contentType: "form",
            requireAuth: true,
            body: { command: "FINALIZE", media_id: mediaId },
          }),
        maxRetries,
        options.signal,
      );

      let state = getPath(finalRaw, "processing_info", "state");
      const rawMaxPolls = options.maxPollAttempts ?? 15;
      const maxPolls =
        Number.isFinite(rawMaxPolls) && rawMaxPolls >= 0 ? Math.floor(rawMaxPolls) : 15;
      for (
        let attempt = 0;
        attempt < maxPolls && (state === "pending" || state === "in_progress");
        attempt += 1
      ) {
        const rawCheckAfter = Number(getPath(finalRaw, "processing_info", "check_after_secs") ?? 1);
        const checkAfter =
          Number.isFinite(rawCheckAfter) && rawCheckAfter >= 0 ? rawCheckAfter : 1;
        await sleepAbortable(Math.max(100, checkAfter * 1000), options.signal);
        finalRaw = await withRetries(
          () =>
            core.rest(uploadPath, {
              host: UPLOAD_HOST,
              method: "GET",
              requireAuth: true,
              query: { command: "STATUS", media_id: mediaId },
            }),
          maxRetries,
          options.signal,
        );
        state = getPath(finalRaw, "processing_info", "state");
      }

      if (state === "failed") {
        throw new TwitterApiError("Media processing failed", {
          status: 500,
          url: `${UPLOAD_HOST}${uploadPath}`,
          body: finalRaw,
        });
      }

      if (state === "pending" || state === "in_progress") {
        throw new TwitterApiError(`Media processing timed out while still ${state}`, {
          status: 504,
          url: `${UPLOAD_HOST}${uploadPath}`,
          body: finalRaw,
        });
      }

      if (options.altText) {
        await ns.setAltText(mediaId, options.altText);
      }

      const sizeVal = getPath(finalRaw, "size");
      const expiresVal = getPath(finalRaw, "expires_after_secs");
      return {
        mediaId,
        size: typeof sizeVal === "number" ? sizeVal : bytes.byteLength,
        expiresAfterSecs: typeof expiresVal === "number" ? expiresVal : null,
        processingState: typeof state === "string" ? state : null,
        raw: finalRaw,
      };
    },

    async uploadFromUrl(sourceUrl, options = {}) {
      throwIfAborted(options.signal);
      const resp = await fetch(sourceUrl, { signal: options.signal });
      if (!resp.ok) {
        throw new TwitterApiError(
          `Failed to download media from ${sourceUrl} (HTTP ${resp.status})`,
          {
            status: resp.status,
            url: sourceUrl,
          },
        );
      }
      const headerMime = resp.headers.get("content-type")?.split(";")[0]?.trim();
      const mimeType = options.mimeType ?? (headerMime || "application/octet-stream");
      const bytes = new Uint8Array(await resp.arrayBuffer());
      return ns.upload(bytes, { ...options, mimeType });
    },

    setAltText(mediaId, altText) {
      return core.rest("/1.1/media/metadata/create.json", {
        method: "POST",
        contentType: "json",
        requireAuth: true,
        body: {
          media_id: mediaId,
          alt_text: { text: altText },
        },
      });
    },

    addSubtitles(mediaId, mediaCategory, subtitles) {
      return core.rest("/1.1/media/subtitles/create.json", {
        method: "POST",
        contentType: "json",
        requireAuth: true,
        body: {
          media_id: mediaId,
          media_category: mediaCategory,
          subtitle_info: { subtitles },
        },
      });
    },

    deleteMediaTags(tweetId) {
      return core.rest("/1.1/media/media_tags/delete.json", {
        method: "POST",
        contentType: "form",
        requireAuth: true,
        body: { tweet_id: tweetId },
      });
    },
  };

  return ns;
}
