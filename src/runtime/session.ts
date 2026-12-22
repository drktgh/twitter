import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  createVirtual,
  type BrowserPreset,
  type CookieRecord,
  type DiagnoseReport,
  type NetworkInterfaceOptions,
  type NetworkRule,
  type ProfileOverrides,
  type ResourceLimits,
  type StorageState,
  type VirtualSession,
} from "@drktgh/virtual";
import { TwitterAuthError } from "../errors.ts";
import {
  resolveClientIdentity,
  type ResolvedClientIdentity,
  type TlsTransportPreference,
} from "./identities.ts";
import {
  captureNetworkSnapshot,
  detectEntryUrlFromSnapshot,
  loadRuntimeDiscoveryCache,
  readAdaptiveBootState,
  saveRuntimeDiscoveryCache,
} from "./adaptive.ts";
import { createTxIdGenerator, type TxIdGenerator } from "./tx-id.ts";

const DEFAULT_BLOCKED_BOOT_PATTERNS = [
  "*://video.twimg.com/*",
  "*://*.twimg.com/*.png*",
  "*://*.twimg.com/*.jpg*",
  "*://*.twimg.com/*.jpeg*",
  "*://*.twimg.com/*.webp*",
  "*://*.twimg.com/*.woff2*",
] as const;

export function normalizeClientLanguage(locale: string): string {
  const primary = locale.split("-")[0]?.trim().toLowerCase();
  return primary && primary.length > 0 ? primary : "en";
}

export function resolveDefaultBridgeBinary(): string | undefined {
  if (process.env.VIRTUAL_BRIDGE_BIN) {
    return undefined;
  }
  const candidates = [
    resolve(import.meta.dir, "../../../virtual/target/release/virtual_bridge"),
    resolve(import.meta.dir, "../../../virtual/target/debug/virtual_bridge"),
    resolve(process.cwd(), "../virtual/target/release/virtual_bridge"),
    resolve(process.cwd(), "../virtual/target/debug/virtual_bridge"),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

export interface VirtualRuntimeOptions {
  readonly browser: BrowserPreset;
  readonly identity?: ResolvedClientIdentity;
  readonly tlsProfile?: TlsTransportPreference;
  readonly cacheDir?: string;
  readonly bridgeBinaryPath?: string;
  readonly proxyUrl?: string;
  readonly network?: NetworkInterfaceOptions;
  readonly profileOverrides?: ProfileOverrides;
  readonly limits?: ResourceLimits;
  readonly replayHar?: string;
  readonly blockHeavyAssets?: boolean;
  readonly networkRules?: readonly NetworkRule[];
  readonly locale: string;
  readonly timezone: string;
  readonly timeoutMs: number;
  readonly seed?: number;
}

/**
 * Manages the live `@drktgh/virtual` browser session, dynamic Bearer/tx-id discovery,
 * RFC-6265 cookies (`auth_token`, `ct0`, `gt`), and storage state persistence.
 */
export class VirtualRuntime implements AsyncDisposable {
  private session: VirtualSession | null = null;
  private tx: TxIdGenerator | null = null;
  private bearerToken: string | null = null;
  private guestActivatePath = "/1.1/guest/activate.json";
  private csrfToken: string | null = null;
  private guestToken: string | null = null;
  private authenticated = false;
  private readonly options: VirtualRuntimeOptions;

  constructor(options: VirtualRuntimeOptions) {
    this.options = options;
  }

  /** Build a {@link VirtualRuntime} pre-attached to a forked {@link VirtualSession}. */
  static async fromForkedSession(
    options: VirtualRuntimeOptions,
    session: VirtualSession,
    tx: TxIdGenerator,
    inherited: {
      readonly bearerToken: string | null;
      readonly guestActivatePath: string;
    },
  ): Promise<VirtualRuntime> {
    const rt = new VirtualRuntime(options);
    rt.session = session;
    rt.tx = tx;
    rt.bearerToken = inherited.bearerToken;
    rt.guestActivatePath = inherited.guestActivatePath;
    await rt.syncCookies();
    return rt;
  }

  get isAuthenticated(): boolean {
    return this.authenticated;
  }

  get hasCsrfToken(): boolean {
    return Boolean(this.csrfToken);
  }

  get hasGuestToken(): boolean {
    return Boolean(this.guestToken);
  }

  get discoveredBearerToken(): string | null {
    return this.bearerToken;
  }

  get locale(): string {
    return this.options.locale;
  }

  get timezone(): string {
    return this.options.timezone;
  }

  get timeoutMs(): number {
    return this.options.timeoutMs;
  }

  get identity(): ResolvedClientIdentity {
    return this.options.identity ?? resolveClientIdentity("web");
  }

  get browser(): BrowserPreset {
    return this.options.browser;
  }

  get tlsProfile(): TlsTransportPreference {
    return this.options.tlsProfile ?? "auto";
  }

  get resolvedBridgeBinaryPath(): string | null {
    return this.options.bridgeBinaryPath ?? resolveDefaultBridgeBinary() ?? null;
  }

  /** Clear the cached guest token so the next request re-activates a fresh one. */
  invalidateGuestToken(): void {
    this.guestToken = null;
  }

  /** Lazily boot `@drktgh/virtual`, load `https://x.com`, and initialize live tx-id signing. */
  async ensureBooted(initialState?: StorageState): Promise<{
    readonly session: VirtualSession;
    readonly tx: TxIdGenerator;
  }> {
    if (this.session && this.tx) {
      return { session: this.session, tx: this.tx };
    }

    const bridgeBinaryPath = this.options.bridgeBinaryPath ?? resolveDefaultBridgeBinary();
    const network: NetworkInterfaceOptions = {
      timeoutMs: this.options.timeoutMs,
      ...this.options.network,
      ...(this.options.proxyUrl ? { proxyUrl: this.options.proxyUrl } : {}),
    };
    const limits: ResourceLimits = {
      timeoutMs: this.options.timeoutMs,
      ...this.options.limits,
    };
    const primaryLang = normalizeClientLanguage(this.options.locale);
    const languages = Array.from(
      new Set([this.options.locale, "en-US", primaryLang, "en"].filter((v) => v.length > 0)),
    );
    const profileOverrides: ProfileOverrides = {
      timezone: this.options.timezone,
      timezoneOffsetMinutes: new Date().getTimezoneOffset(),
      language: this.options.locale,
      languages,
      webglVendor: "Google Inc. (Intel)",
      webglRenderer:
        "ANGLE (Intel, Intel(R) UHD Graphics (0x0000A7A9) Direct3D11 vs_5_0 ps_5_0, D3D11)",
      ...this.options.profileOverrides,
    };

    const identity = this.identity;
    const defaultSeed =
      crypto.getRandomValues(new Uint32Array(1))[0] ?? (Date.now() >>> 0);
    const session = await createVirtual({
      browser: this.options.browser,
      profile: "stealth",
      origin: identity.origin,
      defaultNetworkMode: this.options.replayHar ? "replay" : "passthrough",
      ...(this.options.cacheDir ? { cacheDir: resolve(this.options.cacheDir) } : {}),
      ...(bridgeBinaryPath ? { bridgeBinaryPath } : {}),
      ...(this.options.replayHar ? { replayHar: this.options.replayHar } : {}),
      network,
      seed: this.options.seed ?? defaultSeed,
      clockStartMs: Date.now(),
      limits,
      profileOverrides,
    });

    const rulesToAdd: NetworkRule[] = [];
    if (this.options.blockHeavyAssets !== false) {
      for (const pattern of DEFAULT_BLOCKED_BOOT_PATTERNS) {
        rulesToAdd.push({
          url_pattern: pattern,
          action: { kind: "block", reason: "boot-heavy-asset" },
        });
      }
    }
    if (this.options.networkRules) {
      rulesToAdd.push(...this.options.networkRules);
    }
    if (rulesToAdd.length > 0) {
      if (typeof session.network.addRules === "function") {
        await session.network.addRules(rulesToAdd);
      } else {
        await Promise.all(rulesToAdd.map((rule) => session.network.addRule(rule)));
      }
    }

    if (initialState) {
      await session.importState(initialState);
    }

    await session.goto(identity.origin);
    const bootSnapshot = await captureNetworkSnapshot(session);
    const entryUrl = detectEntryUrlFromSnapshot(bootSnapshot);
    const cachedDiscovery =
      this.options.cacheDir && entryUrl
        ? loadRuntimeDiscoveryCache(this.options.cacheDir, entryUrl)
        : null;

    const tx = await createTxIdGenerator(session, {
      snapshot: bootSnapshot,
      ...(cachedDiscovery?.txModuleUrl ? { cachedModuleUrl: cachedDiscovery.txModuleUrl } : {}),
    });
    await this.settleHydration(session);

    if (cachedDiscovery?.bearerToken && cachedDiscovery?.guestActivatePath) {
      this.bearerToken = cachedDiscovery.bearerToken;
      this.guestActivatePath = cachedDiscovery.guestActivatePath;
    } else {
      const [adaptive, postSnapshot] = await Promise.all([
        readAdaptiveBootState(session),
        captureNetworkSnapshot(session),
      ]);
      const [bearerHits, guestHits] = await Promise.all([
        postSnapshot.grep(/Authorization[`'",\s:=]+(Bearer\s+[A-Za-z0-9%_=-]{40,})/i),
        postSnapshot.grep(/[`'"](\/1\.1\/guest\/activate\.json)[`'"]/),
      ]);
      this.bearerToken = adaptive?.bearerToken ?? bearerHits[0]?.captures[0] ?? this.bearerToken;
      this.guestActivatePath = guestHits[0]?.captures[0] ?? this.guestActivatePath;
    }

    if (this.options.cacheDir && entryUrl) {
      saveRuntimeDiscoveryCache(this.options.cacheDir, {
        entryUrl,
        txModuleUrl: tx.moduleUrl,
        ...(this.bearerToken ? { bearerToken: this.bearerToken } : {}),
        guestActivatePath: this.guestActivatePath,
      });
    }

    this.session = session;
    this.tx = tx;
    await this.syncCookies();
    return { session, tx };
  }

  /**
   * Advance the virtual clock until X's client hydration stops mutating the document.
   * Castle's DOM snapshot and late-injected stylesheets only become available after
   * React hydration and its scheduled timers have stabilized.
   */
  async settleHydration(session: VirtualSession, maxSteps = 12): Promise<void> {
    const runTimers = async (): Promise<void> => {
      if (typeof session.clock.runAllTimers === "function") {
        await session.clock.runAllTimers();
      }
    };
    await runTimers();
    let previous = "";
    let stableSteps = 0;
    for (let step = 0; step < maxSteps; step += 1) {
      await session.clock.advance(500);
      await runTimers();
      const signature = await session.eval<string>(`(() => {
        const sheets = document.styleSheets;
        let rules = 0;
        for (let i = 0; i < sheets.length; i += 1) {
          try { rules += sheets[i].cssRules.length; } catch {}
        }
        return [
          document.scripts.length,
          sheets.length,
          rules,
          document.querySelectorAll("*").length,
          document.documentElement?.outerHTML?.length ?? 0,
        ].join(":");
      })()`);
      if (signature === previous) stableSteps += 1;
      else stableSteps = 0;
      previous = signature;
      if (step >= 2 && stableSteps >= 2) break;
    }
  }

  /** Import `auth_token` (and optional `ct0`) cookie records into the session. */
  buildAuthStorageState(authToken: string, ct0?: string): StorageState {
    const expiresMs = Date.now() + 365 * 86_400_000;
    const cookies: CookieRecord[] = [
      {
        name: "auth_token",
        value: authToken,
        domain: "x.com",
        path: "/",
        host_only: false,
        http_only: true,
        secure: true,
        same_site: "none",
        expires_ms: expiresMs,
      },
    ];
    if (ct0) {
      cookies.push({
        name: "ct0",
        value: ct0,
        domain: "x.com",
        path: "/",
        host_only: false,
        http_only: false,
        secure: true,
        same_site: "lax",
        expires_ms: expiresMs,
      });
    }
    return { cookies: { entries: cookies }, storage: {} };
  }

  /** Load cookies and storage from a JSON session file. */
  loadStorageStateFromFile(path: string): StorageState {
    const fullPath = resolve(path);
    if (!existsSync(fullPath)) {
      throw new TwitterAuthError(`Session file does not exist: ${fullPath}`);
    }
    try {
      return JSON.parse(readFileSync(fullPath, "utf8")) as StorageState;
    } catch (err) {
      throw new TwitterAuthError(`Failed to parse session file: ${fullPath}`, { cause: err });
    }
  }

  /** Import a {@link StorageState} into the active (or newly booted) session. */
  async applyStorageState(state: StorageState): Promise<void> {
    if (!this.session) {
      await this.ensureBooted(state);
      return;
    }
    await this.session.importState(state);
    await this.syncCookies();
  }

  /** Refresh cached auth/CSRF/guest state from the virtual cookie jar. */
  async syncCookies(): Promise<void> {
    if (!this.session) return;
    const cookies = (await this.session.debug.cookies()) as readonly CookieRecord[];
    this.authenticated = cookies.some((c) => c.name === "auth_token" && Boolean(c.value));
    this.csrfToken = cookies.find((c) => c.name === "ct0")?.value ?? null;
    this.guestToken = cookies.find((c) => c.name === "gt")?.value ?? null;
  }

  /** Ensure a `ct0` CSRF cookie exists for authenticated OAuth2Session requests. */
  async ensureCsrfToken(): Promise<string> {
    if (this.csrfToken) return this.csrfToken;
    const { session, tx } = await this.ensureBooted();
    const txId = await tx.generateForUrl("https://x.com/home", "GET");
    await session.evalAsync(
      `async (signedTxId) => {
        await fetch("https://x.com/home", {
          method: "GET",
          credentials: "include",
          headers: { "x-client-transaction-id": signedTxId },
        }).catch(() => null);
      }`,
      [txId],
      { maxWaitMs: 15_000 },
    );
    await this.syncCookies();
    if (!this.csrfToken) {
      throw new TwitterAuthError("Missing ct0 CSRF cookie required for authenticated X requests");
    }
    return this.csrfToken;
  }

  /** Ensure a guest token (`gt`) exists for logged-out requests. */
  async ensureGuestToken(): Promise<string> {
    if (this.guestToken) return this.guestToken;
    const { session, tx } = await this.ensureBooted();
    if (!this.bearerToken) {
      throw new TwitterAuthError("Could not dynamically discover X Bearer token");
    }
    const guestUrl = `https://api.x.com${this.guestActivatePath}`;
    const txId = await tx.generateForUrl(guestUrl, "POST");
    const lang = normalizeClientLanguage(this.options.locale);
    const res = await session.evalAsync<{ readonly status: number; readonly guest_token?: string }>(
      `async (url, auth, signedTx, clientLang) => {
        const resp = await fetch(url, {
          method: "POST",
          credentials: "include",
          headers: {
            authorization: auth,
            "x-client-transaction-id": signedTx,
            "x-twitter-active-user": "yes",
            "x-twitter-client-language": clientLang,
          },
        });
        const json = await resp.json().catch(() => ({}));
        return { status: resp.status, guest_token: json.guest_token };
      }`,
      [guestUrl, this.bearerToken, txId, lang],
      { maxWaitMs: Math.max(this.options.timeoutMs, 25_000) },
    );
    if (!res.guest_token) {
      throw new TwitterAuthError(`Guest activation failed (status=${res.status})`);
    }
    this.guestToken = res.guest_token;
    await session.eval(
      '(gt) => { document.cookie = "gt=" + encodeURIComponent(gt) + "; domain=.x.com; path=/; secure"; }',
      [this.guestToken],
    );
    return this.guestToken;
  }

  /** Fetch text through the booted virtual session so proxy, TLS, and cache rules apply. */
  async fetchText(url: string, timeoutMs?: number): Promise<string> {
    const { session } = await this.ensureBooted();
    const limitMs = timeoutMs ?? this.options.timeoutMs;
    return session.evalAsync<string>(
      `async (u, t) => {
        const init = { credentials: "include" };
        if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
          init.signal = AbortSignal.timeout(t);
        }
        const r = await fetch(u, init);
        if (!r.ok) {
          throw new Error("HTTP " + r.status + " fetching " + u);
        }
        return r.text();
      }`,
      [url, limitMs],
      { maxWaitMs: limitMs + 2_000 },
    );
  }

  /** Read live runtime feature switches exposed on `window.__INITIAL_DATA__`. */
  async readRuntimeFeatureFlags(): Promise<Record<string, unknown>> {
    const { session } = await this.ensureBooted();
    const raw = await session.eval<unknown>(
      "window.__INITIAL_DATA__?.featureSwitchPayload?.features ?? window.__INITIAL_STATE__?.featureSwitch?.user?.config ?? {}",
    );
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    return raw as Record<string, unknown>;
  }

  /** Read the active Bearer token (throwing if discovery failed). */
  requireBearerToken(): string {
    if (!this.bearerToken) {
      throw new TwitterAuthError("X Bearer token was not discovered from loaded bundles");
    }
    return this.bearerToken;
  }

  /** Return the underlying `@drktgh/virtual` session diagnostics report. */
  async diagnose(): Promise<DiagnoseReport> {
    const { session } = await this.ensureBooted();
    return session.diagnose();
  }

  /** Export recorded network traffic as a HAR 1.2 JSON string. */
  async exportHar(): Promise<string> {
    const { session } = await this.ensureBooted();
    const har = await session.network.exportHar();
    return typeof har === "string" ? har : JSON.stringify(har, null, 2);
  }

  /** Fork a warm snapshot of the current virtual session into an independent runtime. */
  async fork(): Promise<VirtualRuntime> {
    const { session } = await this.ensureBooted();
    const snap = await session.snapshot();
    try {
      const forkedSession = await snap.fork();
      const forkedTx = await createTxIdGenerator(forkedSession);
      return await VirtualRuntime.fromForkedSession(this.options, forkedSession, forkedTx, {
        bearerToken: this.bearerToken,
        guestActivatePath: this.guestActivatePath,
      });
    } finally {
      await snap.dispose();
    }
  }

  /** Return a serialized RFC-6265 `Cookie` header matching `targetUrl`. */
  async getCookieHeaderForUrl(targetUrl: string): Promise<string> {
    const { session } = await this.ensureBooted();
    const parsed = new URL(targetUrl);
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname || "/";
    const isSecure = parsed.protocol === "https:" || parsed.protocol === "wss:";
    const nowMs = Date.now();
    const cookies = (await session.debug.cookies()) as readonly CookieRecord[];
    const pairs: string[] = [];
    for (const c of cookies) {
      if (!c.name) continue;
      if (c.secure && !isSecure) continue;
      if (c.expires_ms !== null && c.expires_ms !== undefined && c.expires_ms < nowMs) continue;
      const domain = (c.domain || "").replace(/^\./, "").toLowerCase();
      const domainMatches = c.host_only
        ? host === domain
        : host === domain || host.endsWith(`.${domain}`);
      if (!domainMatches) continue;
      const cookiePath = c.path || "/";
      if (!path.startsWith(cookiePath)) continue;
      pairs.push(`${c.name}=${c.value}`);
    }
    return pairs.join("; ");
  }

  /** Export the session's cookies and storage state. */
  async exportStorageState(): Promise<StorageState> {
    const { session } = await this.ensureBooted();
    return session.exportState();
  }

  /** Save session cookies and storage state to disk. */
  async saveSession(path: string): Promise<void> {
    const fullPath = resolve(path);
    const state = await this.exportStorageState();
    mkdirSync(dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, JSON.stringify(state, null, 2));
  }

  /** Close the underlying `@drktgh/virtual` session and tx-id handle. */
  async close(): Promise<void> {
    if (this.tx) {
      await this.tx[Symbol.asyncDispose]();
      this.tx = null;
    }
    if (this.session) {
      await this.session[Symbol.asyncDispose]();
      this.session = null;
    }
  }

  async [Symbol.asyncDispose](): Promise<void> {
    await this.close();
  }
}
