import { TwitterApiError } from "../errors.ts";
import type { MediaUploadResult } from "../models/types.ts";
import type { MediaUploadOptions } from "../types.ts";
import { getPath, type ClientCore } from "./index.ts";

const UPLOAD_HOST = "https://upload.x.com";
const DEFAULT_CHUNK_SIZE = 2 * 1024 * 1024;

export interface MediaNamespace {
  upload(data: Uint8Array | ArrayBuffer, options: MediaUploadOptions): Promise<MediaUploadResult>;
  setAltText(mediaId: string, altText: string): Promise<unknown>;
}

function inferCategory(mimeType: string): NonNullable<MediaUploadOptions["category"]> {
  if (mimeType === "image/gif") return "tweet_gif";
  if (mimeType.startsWith("video/")) return "tweet_video";
  return "tweet_image";
}

export function createMediaNamespace(core: ClientCore): MediaNamespace {
  const ns: MediaNamespace = {
    async upload(input, options) {
      const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
      const chunkSize = options.chunkSizeBytes ?? DEFAULT_CHUNK_SIZE;
      const category = options.category ?? inferCategory(options.mimeType);

      const initRaw = await core.rest("/i/media/upload.json", {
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
      });

      const mediaIdVal = getPath(initRaw, "media_id_string") ?? getPath(initRaw, "media_id");
      const mediaId =
        typeof mediaIdVal === "string" || typeof mediaIdVal === "number" ? String(mediaIdVal) : "";
      if (!mediaId) {
        throw new TwitterApiError("Media upload INIT did not return media_id_string", {
          status: 500,
          url: `${UPLOAD_HOST}/i/media/upload.json`,
          body: initRaw,
        });
      }

      let segmentIndex = 0;
      for (let offset = 0; offset < bytes.byteLength; offset += chunkSize) {
        const chunk = bytes.subarray(offset, Math.min(bytes.byteLength, offset + chunkSize));
        await core.rest("/i/media/upload.json", {
          host: UPLOAD_HOST,
          method: "POST",
          contentType: "multipart",
          requireAuth: true,
          query: {
            command: "APPEND",
            media_id: mediaId,
            segment_index: segmentIndex,
          },
          multipart: [
            {
              name: "media",
              value: chunk,
              filename: "blob",
              contentType: options.mimeType,
            },
          ],
        });
        segmentIndex += 1;
      }

      let finalRaw = await core.rest("/i/media/upload.json", {
        host: UPLOAD_HOST,
        method: "POST",
        contentType: "form",
        requireAuth: true,
        body: { command: "FINALIZE", media_id: mediaId },
      });

      let state = getPath(finalRaw, "processing_info", "state");
      const maxPolls = options.maxPollAttempts ?? 15;
      for (let attempt = 0; attempt < maxPolls && (state === "pending" || state === "in_progress"); attempt += 1) {
        const checkAfter = Number(getPath(finalRaw, "processing_info", "check_after_secs") ?? 1);
        await new Promise((resolve) => setTimeout(resolve, Math.max(100, checkAfter * 1000)));
        finalRaw = await core.rest("/i/media/upload.json", {
          host: UPLOAD_HOST,
          method: "GET",
          requireAuth: true,
          query: { command: "STATUS", media_id: mediaId },
        });
        state = getPath(finalRaw, "processing_info", "state");
      }

      if (state === "failed") {
        throw new TwitterApiError("Media processing failed", {
          status: 500,
          url: `${UPLOAD_HOST}/i/media/upload.json`,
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
  };

  return ns;
}
