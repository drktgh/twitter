import { describe, expect, test } from "bun:test";
import {
  DEFAULT_XCALLS_MANIFEST_URL,
  DEFAULT_XCHAT_MANIFEST_URL,
  GRPC_WEB_SERVICES,
  GRPC_WEB_TRAILER_FRAME,
  PROXSEE_HOST,
  TwitterClient,
  X_PAYMENTS_HOST,
  buildWebSessionBindHeaders,
  decodeGrpcWebFrames,
  encodeGrpcWebFrame,
  exportPublicKeySpkiBase64,
  extractCallSiteMetadata,
  extractOperationArgsFromSource,
  generateEcdsaSessionKeyPair,
  parseFederatedChunkSignals,
  parseFederatedManifest,
  parseKotlinApolloOperations,
  parseXCallsMediaGrant,
  rawEcdsaToDer,
  type TransportRequest,
  type TwitterTransport,
  type XApiCatalog,
} from "../src/index.ts";

function makeCatalog(names: readonly string[]): XApiCatalog {
  return {
    generatedAt: new Date().toISOString(),
    origin: "https://x.com",
    build: "test",
    entry: null,
    graphql: {
      endpoint: "https://api.x.com/graphql",
      operations: names.map((name) => ({
        name,
        id: `id_${name}`,
        kind: name.endsWith("Mutation") || name === "CreateTweet" ? "mutation" : "query",
        url: `https://api.x.com/graphql/id_${name}/${name}`,
        chunk: "assets/test.js",
        metadata: {
          forcePost: false,
          keepalive: false,
          asLoggedInAccount: false,
          getSendVariables: false,
          headers: {},
        },
        request: { method: "GET", url: "", headers: [] },
      })),
    },
    rest: [],
  };
}

describe("tweets wire fixes & AST requiredArguments / call-site metadata", () => {
  test("tweets.detail, tweets.get, and tweets.create send required non-null wire args", async () => {
    const requests: TransportRequest[] = [];
    const transport: TwitterTransport = {
      isAuthenticated: true,
      async request(req) {
        requests.push(req);
        return { ok: true, status: 200, url: req.url, headers: {}, text: "", json: { data: {} } };
      },
    };
    const client = new TwitterClient({
      transport,
      catalog: makeCatalog(["TweetDetail", "TweetResultByRestId", "CreateTweet"]),
    });

    await client.tweets.detail("12345");
    const detailUrl = new URL(requests[0]?.url ?? "");
    const detailVars = JSON.parse(detailUrl.searchParams.get("variables") ?? "{}") as Record<
      string,
      unknown
    >;
    expect(detailVars.focalTweetId).toBe("12345");
    expect(detailVars.withFocalTweet).toBe(true);
    expect(detailVars.withRuxInjections).toBe(false);
    expect(detailVars.rankingMode).toBe("Relevance");

    await client.tweets.get("12345");
    const getUrl = new URL(requests[1]?.url ?? "");
    const getVars = JSON.parse(getUrl.searchParams.get("variables") ?? "{}") as Record<
      string,
      unknown
    >;
    expect(getVars.withFocalTweet).toBe(false);

    await client.tweets.create("hello");
    const createBody = JSON.parse(String(requests[2]?.body ?? "{}")) as {
      variables: Record<string, unknown>;
    };
    expect(createBody.variables.isEdit).toBe(false);
  });

  test("extractOperationArgsFromSource marks Condition booleans and extractCallSiteMetadata captures flags", () => {
    const src = `
      const op = {
        kind: "Request",
        params: { name: "SampleQuery", providedVariables: {} },
        operation: {
          name: "SampleQuery",
          argumentDefinitions: [
            { kind: "LocalArgument", name: "id", defaultValue: null },
            { kind: "LocalArgument", name: "withExtra", defaultValue: false },
          ],
          selections: [{ kind: "Condition", condition: "withExtra", passingValue: true }],
        },
        fragment: { name: "SampleQuery", argumentDefinitions: [], selections: [] },
      };
      fetchQuery(SampleQuery, { networkCacheConfig: { metadata: { forcePost: true, headers: { "x-twitter-polling": "true" } } } });
    `;
    const extracted = extractOperationArgsFromSource(src, "SampleQuery");
    expect(extracted.requiredArguments).toEqual([
      { name: "id", defaultValue: null, isConditionBoolean: false },
      { name: "withExtra", defaultValue: false, isConditionBoolean: true },
    ]);

    const callSite = extractCallSiteMetadata(src);
    expect(callSite.SampleQuery?.forcePost).toBe(true);
    expect(callSite.SampleQuery?.headers["x-twitter-polling"]).toBe("true");
  });
});

describe("federated remote crawler (chat.x.com & call.x.com)", () => {
  test("parseFederatedManifest resolves assets against publicPath (not remoteEntry dir)", () => {
    const parsed = parseFederatedManifest(
      {
        id: "xchat",
        name: "xchat",
        metaData: {
          publicPath: "https://abs.twimg.com/x-web/xchat/embed/",
          remoteEntry: { name: "abc123/remoteEntry.js" },
        },
        exposes: [
          {
            id: "xchat:xchat",
            assets: {
              js: {
                async: ["assets/xchat-init-123.js", "assets/en-abc.js", "assets/fr-xyz.js"],
              },
            },
          },
        ],
      },
      DEFAULT_XCHAT_MANIFEST_URL,
    );
    expect(parsed?.trustedCdn).toBe(true);
    expect(parsed?.assetUrls).toEqual([
      "https://abs.twimg.com/x-web/xchat/embed/assets/xchat-init-123.js",
    ]);
    expect(DEFAULT_XCALLS_MANIFEST_URL).toBe("https://call.x.com/embed-v1.json");
  });

  test("parseKotlinApolloOperations & parseFederatedChunkSignals extract live ops, WS, Juicebox, and gRPC", () => {
    const sample = `
      class Foo {
        id(){return "Qh3fZRjPPtPoHYR_2sCZsA"}operationId(){return this.id()}
        nm(){return "GenerateXChatTokenMutation"}operationName(){return this.nm()}
      }
      const ws = "wss://chat-ws.x.com/ws?token=";
      const wasm = "juicebox-sdk_bg-BPr87NJR.wasm";
      const r1 = "https://realm-a.x.com/";
      const svc = "/xai.xchat_calling.v1.XChatCallingService";
      const b = "/xcalls/batch";
    `;
    const apollo = parseKotlinApolloOperations(sample, "assets/dm-core.js");
    expect(apollo).toHaveLength(1);
    expect(apollo[0]?.name).toBe("GenerateXChatTokenMutation");
    expect(apollo[0]?.id).toBe("Qh3fZRjPPtPoHYR_2sCZsA");
    expect(apollo[0]?.kind).toBe("mutation");

    const sig = parseFederatedChunkSignals(sample, "assets/dm-core.js");
    expect(sig.wsUrls).toContain("wss://chat-ws.x.com/ws?token=");
    expect(sig.wasmAssets).toContain("juicebox-sdk_bg-BPr87NJR.wasm");
    expect(sig.juiceboxRealms).toContain("https://realm-a.x.com/");
    expect(sig.grpcServices).toContain("xai.xchat_calling.v1.XChatCallingService");
    expect(sig.batchPaths).toContain("/xcalls/batch");
  });

  test("parseXCallsMediaGrant validates SFU and P2P grants", () => {
    const grant = parseXCallsMediaGrant({
      gw_url: "https://gw.pscp.tv",
      ice_urls: ["turn:turn.x.com:3478"],
      room_id: "room-1",
      stream_jwt: "jwt-1",
      stream_name: "stream-1",
    });
    expect(grant?.gatewayUrl).toBe("https://gw.pscp.tv");
    expect(grant?.iceUrls).toEqual(["turn:turn.x.com:3478"]);
    expect(parseXCallsMediaGrant({ gw_url: "", ice_urls: [], stream_jwt: "" })).toBeNull();
  });
});

describe("native protocols: gRPC-Web, Web Session Bind, Proxsee/Janus & X Money", () => {
  test("gRPC-Web frame encode/decode round-trip and trailer parsing", () => {
    const dataPayload = new TextEncoder().encode("hello");
    const trailerPayload = new TextEncoder().encode("grpc-status: 0\r\ngrpc-message: ok\r\n");
    const f1 = encodeGrpcWebFrame(dataPayload, 0x00);
    const f2 = encodeGrpcWebFrame(trailerPayload, GRPC_WEB_TRAILER_FRAME);
    const combined = new Uint8Array(f1.byteLength + f2.byteLength);
    combined.set(f1, 0);
    combined.set(f2, f1.byteLength);

    const decoded = decodeGrpcWebFrames(combined);
    expect(decoded.messages).toHaveLength(1);
    expect(new TextDecoder().decode(decoded.messages[0])).toBe("hello");
    expect(decoded.status).toBe(0);
    expect(decoded.message).toBe("ok");
    expect(GRPC_WEB_SERVICES.GROK_BUILD_BILLING).toBe("grok_api_v2.GrokBuildBilling");
  });

  test("WebCrypto ECDSA P-256 DER session binding produces valid headers", async () => {
    const kp = await generateEcdsaSessionKeyPair();
    const spki = await exportPublicKeySpkiBase64(kp.publicKey);
    expect(spki.length).toBeGreaterThan(40);
    const headers = await buildWebSessionBindHeaders(kp.privateKey, spki, 1700000000000);
    expect(headers["x-twitter-session-tokenhash"]).toBe(spki);
    expect(headers["x-twitter-session-timestamp"]).toBe("1700000000000");
    expect(headers["x-twitter-session-signature"].length).toBeGreaterThan(60);

    const der = rawEcdsaToDer(new Uint8Array(64).fill(1));
    expect(der[0]).toBe(0x30);
  });

  test("Proxsee, GuestService, Janus, and X Money target real live hosts", async () => {
    const requests: TransportRequest[] = [];
    const transport: TwitterTransport = {
      isAuthenticated: true,
      async request(req) {
        requests.push(req);
        return {
          ok: true,
          status: 200,
          url: req.url,
          headers: {},
          text: "",
          json: { data: { authenticate_periscope: "periscope-jwt" }, cookie: "pscp-cookie" },
        };
      },
    };
    const client = new TwitterClient({
      transport,
      catalog: makeCatalog(["proxseeSpacesLoginQuery", "paymentsSessionRefreshAuthTokenMutation"]),
    });

    const login = await client.spaces.proxseeLogin();
    expect(login.cookie).toBe("pscp-cookie");
    expect(requests[1]?.url).toBe(`${PROXSEE_HOST}/api/v2/loginTwitterToken`);
    expect(requests[1]?.headers?.["x-periscope-user-agent"]).toBe("Twitter/m5");

    const janus = client.spaces.createJanusClient("https://gw.pscp.tv/janus", "jwt");
    await janus.createSession();
    expect(requests[2]?.url).toBe("https://gw.pscp.tv/janus");

    await client.money.paymentsRest("/v1/status", { auth: { authToken: "xp-tok" } });
    expect(requests[3]?.url).toBe(`${X_PAYMENTS_HOST}/v1/status`);
    expect(requests[3]?.headers?.["x-xp-auth-token"]).toBe("xp-tok");
  });
});
