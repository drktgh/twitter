import { createDemoClient, printSection } from "../_shared/demo-env.ts";

/**
 * Posting — Chunked media upload (`INIT` -> `APPEND` -> `FINALIZE` -> `setAltText`)
 * attached directly to a new tweet.
 *
 * Run with:
 *   bun run examples/posting/media-upload.ts
 */
const { client, requests } = createDemoClient();

// 5 KB bogus payload split into 2 KB chunks to demonstrate multi-segment APPEND.
const fakeImageBytes = new Uint8Array(5 * 1024).fill(0x42);

const upload = await client.media.upload(fakeImageBytes, {
  mimeType: "image/png",
  category: "tweet_image",
  altText: "Demo placeholder image uploaded in chunks",
  chunkSizeBytes: 2 * 1024,
});
printSection("Upload result", {
  mediaId: upload.mediaId,
  size: upload.size,
  expiresAfterSecs: upload.expiresAfterSecs,
});

const tweet = await client.tweets.create("Posting with chunked media attached!", {
  mediaIds: [upload.mediaId],
});
printSection("Tweet with media", { id: tweet?.id, text: tweet?.text });

printSection(
  "Upload + tweet sequence",
  requests.map((r) => `${r.method} ${r.url}`),
);
