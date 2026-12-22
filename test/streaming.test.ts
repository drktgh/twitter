import { describe, expect, test } from "bun:test";
import { createTwitterClient } from "../src/client.ts";
import type { XApiCatalog } from "../src/discovery/catalog/index.ts";
import { parseNdjsonStream, parseSseStream } from "../src/runtime/streaming.ts";
import type { StreamRequest, TransportRequest, TransportResponse, TwitterTransport } from "../src/types.ts";

async function* chunkBytes(parts: readonly string[]): AsyncGenerator<Uint8Array, void, void> {
  const enc = new TextEncoder();
  for (const p of parts) {
    yield enc.encode(p);
  }
}

describe("streaming parsers & transports", () => {
  test("parseNdjsonStream handles split UTF-8 lines, CRLF, concatenated objects, and trailing tail", async () => {
    const out: unknown[] = [];
    for await (const item of parseNdjsonStream(
      chunkBytes([
        '{"a":1}\r\n{"b":"hé',
        'llo"}\n{"c":3}{"d":4}\n\n',
        '{"tail":true}',
      ]),
    )) {
      out.push(item);
    }
    expect(out).toEqual([{ a: 1 }, { b: "héllo" }, { c: 3 }, { d: 4 }, { tail: true }]);
  });

  test("parseSseStream handles event names, multi-line data, id, retry, comments, and final flush", async () => {
    const events = [];
    for await (const evt of parseSseStream(
      chunkBytes([
        ": keepalive\n",
        "event: dm_update\nid: 42\nretry: 1500\ndata: line1\ndata: line2\n\n",
        "data: trailing",
      ]),
    )) {
      events.push(evt);
    }
    expect(events).toEqual([
      { event: "dm_update", data: "line1\nline2", id: "42", retry: 1500 },
      { event: "message", data: "trailing", id: null, retry: null },
    ]);
  });

  test("grok.chatStream, dms.streamEvents, and notifications.stream flow cleanly through client", async () => {
    const streams: StreamRequest[] = [];
    const requests: TransportRequest[] = [];
    const catalog: XApiCatalog = {
      generatedAt: new Date().toISOString(),
      origin: "https://x.com",
      build: "stream",
      entry: null,
      graphql: { endpoint: "https://api.x.com/graphql", operations: [] },
      rest: [],
    };
    const transport: TwitterTransport = {
      isAuthenticated: true,
      async request(req): Promise<TransportResponse> {
        requests.push(req);
        return { ok: true, status: 200, url: req.url, headers: {}, text: "{}", json: {} };
      },
      async *stream(req) {
        streams.push(req);
        const enc = new TextEncoder();
        if (req.url.includes("/2/grok/add_response.json")) {
          yield enc.encode('{"result":{"message":"Hi"}}\n{"result":{"message":"!"}}\n');
        } else {
          yield enc.encode("event: config\ndata: {\"session_id\":\"lp_1\"}\n\n");
        }
      },
    };

    const client = createTwitterClient({ catalog, transport });

    const grokFrames: unknown[] = [];
    for await (const frame of client.grok.chatStream({ message: "hi" }, { requestId: "req-123" })) {
      grokFrames.push(frame);
    }
    expect(grokFrames.length).toBe(2);
    expect(streams[0]?.headers?.["x-xai-request-id"]).toBe("req-123");

    const dmEvents = [];
    for await (const evt of client.dms.streamEvents(["/dm_update"])) {
      dmEvents.push(evt);
    }
    expect(dmEvents[0]?.event).toBe("config");
    expect(streams[1]?.url).toContain("topic=%2Fdm_update");

    await client.dms.updateLivePipelineSubscriptions("lp_1", { subTopics: ["/dm_update"] });
    expect(requests[0]?.headers?.["livepipeline-session"]).toBe("lp_1");

    const notifEvents = [];
    for await (const evt of client.notifications.stream()) {
      notifEvents.push(evt);
    }
    expect(notifEvents.length).toBe(1);
    expect(streams[2]?.url).toContain("topic=%2Ftweet_engagement");
  });
});
