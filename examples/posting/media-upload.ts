import { readFileSync } from "node:fs";
import { createTwitterClient } from "../../src/index.ts";

/**
 * Posting — Chunked media upload (`INIT` -> `APPEND` -> `FINALIZE` -> `setAltText`)
 * attached directly to a new tweet.
 *
 * Run with:
 *   X_AUTH_TOKEN=your_token X_IMAGE_PATH=./tiger.png bun run examples/posting/media-upload.ts
 */
await using client = createTwitterClient({ cacheDir: ".cache" });
await client.login({
  authToken: process.env.X_AUTH_TOKEN ?? "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
  ct0: process.env.X_CT0,
});

const imagePath = process.env.X_IMAGE_PATH ?? "./tiger.png";
const imageBytes = readFileSync(imagePath);

const uploaded = await client.media.upload(imageBytes, {
  mimeType: "image/png",
  category: "tweet_image",
  altText: "Tiger resting in tall grass at golden hour",
});

const tweet = await client.tweets.create("Caught this shot right before sunset 🐅", {
  mediaIds: [uploaded.mediaId],
});

process.stdout.write(
  `${JSON.stringify(
    {
      mediaId: uploaded.mediaId,
      size: uploaded.size,
      tweetId: tweet?.id,
    },
    null,
    2,
  )}\n`,
);
