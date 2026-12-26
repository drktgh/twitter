import { noopLogger, type TwitterLogger } from "../logger.ts";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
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
import {
  createRustBridgeTransport,
  type RustBridgeTransport,
  type VirtualRpcTransport,
} from "@drktgh/virtual/transport";
import { TwitterAuthError } from "../errors.ts";
import {
  resolveClientIdentity,
  type ResolvedClientIdentity,
  type TlsTransportPreference,
} from "./identities.ts";
import {
  captureNetworkSnapshot,
  detectEntryUrlFromSnapshot,
  detectEntryUrlLightweight,
  loadLatestRuntimeDiscoveryCache,
  loadRuntimeDiscoveryCache,
  readAdaptiveBootState,
  refreshNetworkSnapshot,
  saveRuntimeDiscoveryCache,
  type NetworkLogSnapshot,
  type RuntimeDiscoveryCacheEntry,
} from "./adaptive/index.ts";
import { createTxIdGenerator, type TxIdGenerator } from "./tx-id.ts";

const DEFAULT_BLOCKED_BOOT_PATTERNS = [
  "*://video.twimg.com/*",
  "*://*.twimg.com/*.png*",
  "*://*.twimg.com/*.jpg*",
  "*://*.twimg.com/*.jpeg*",
  "*://*.twimg.com/*.webp*",
  "*://*.twimg.com/*.woff2*",
  "*://api.x.com/1.1/jot/*",
  "*://x.com/i/api/1.1/jot/*",
  "*://analytics.x.com/*",
  "*://accounts.google.com/*",
  "*://*.sentry.io/*",
  "*://api.x.com/1.1/flow/timeline.json*",
  "*://api.x.com/1.1/help/settings.json*",
  "*://api.x.com/1.1/hashflags.json*",
  "*://api.x.com/1.1/session/update.json*",
  "*://abs.twimg.com/hashflags/*",
] as const;

// During full-page password login, allow `help/settings.json`, `session/update.json` (X's onboarding
// scribe sequence), and `Chirp-*.woff2` fonts so login boot matches real Chrome HAR traffic.
const FULL_PAGE_LOGIN_BLOCKED_PATTERNS = [
  "*://video.twimg.com/*",
  "*://*.twimg.com/*.png*",
  "*://*.twimg.com/*.jpg*",
  "*://*.twimg.com/*.jpeg*",
  "*://*.twimg.com/*.webp*",
  "*://api.x.com/1.1/jot/*",
  "*://x.com/i/api/1.1/jot/*",
  "*://analytics.x.com/*",
  "*://accounts.google.com/*",
  "*://*.sentry.io/*",
  "*://api.x.com/1.1/flow/timeline.json*",
  "*://api.x.com/1.1/hashflags.json*",
  "*://abs.twimg.com/hashflags/*",
] as const;

function generateSessionSeed(): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return ((buf[0] ?? 1) & 0x7fff_ffff) || 1;
}

const DEBUG_TIMING = () => process.env.DEBUG_TIMING === "1";
function logTiming(label: string, startedMs: number, extra?: string): void {
  if (!DEBUG_TIMING()) return;
  const ms = Math.round(performance.now() - startedMs);
  process.stderr.write(`[timing] ${label}: ${ms}ms${extra ? ` (${extra})` : ""}\n`);
}


export interface LightweightBootHtml {
  readonly entryUrl: string | null;
  readonly verificationMeta: string | null;
  readonly animSvgs: readonly string[];
  readonly minimalHtml: string | null;
}

/**
 * Extract the minimal SSR verification `<meta>`, `<svg id="loading-x-anim-*">`, and
 * `entry-client*.js` URL from raw `x.com` HTML so saved-session boots can skip executing
 * X's multi-MB SPA scripts while keeping `x-client-transaction-id` keys 100% live.
 */
export function extractLightweightBootHtml(html: string, origin: string): LightweightBootHtml {
  const entryMatch =
    /(?:src|href)=["']([^"']*entry-client[^"']*\.js(?:[?#][^"']*)?)["']/i.exec(html);
  let entryUrl: string | null = null;
  if (entryMatch?.[1]) {
    try {
      entryUrl = new URL(entryMatch[1], origin).href;
    } catch {
      entryUrl = entryMatch[1];
    }
  }

  const metaMatch =
    /<meta[^>]*name=["']twitter-site-verification["'][^>]*content=["']([^"']+)["'][^>]*>/i.exec(
      html,
    ) ??
    /<meta[^>]*content=["']([^"']+)["'][^>]*name=["']twitter-site-verification["'][^>]*>/i.exec(
      html,
    );
  const verificationMeta = metaMatch?.[1] ?? null;

  const byId = new Map<string, string>();
  const svgRe = /<svg[^>]*id=["'](loading-x-anim-\d+)["'][^>]*>[\s\S]*?<\/svg>/gi;
  let m: RegExpExecArray | null;
  while ((m = svgRe.exec(html)) !== null) {
    const id = m[1];
    if (id && !byId.has(id)) {
      byId.set(id, m[0]);
    }
  }
  const animSvgs = [...byId.values()];

  const minimalHtml =
    verificationMeta && animSvgs.length > 0
      ? `<!doctype html><html><head><meta name="twitter-site-verification" content="${verificationMeta.replace(/"/g, "&quot;")}"></head><body><div id="loading-x-anim-svgs">${animSvgs.join("")}</div></body></html>`
      : null;

  return { entryUrl, verificationMeta, animSvgs, minimalHtml };
}

export function normalizeClientLanguage(locale: string): string {
  const primary = locale.split("-")[0]?.trim().toLowerCase();
  return primary && primary.length > 0 ? primary : "en";
}

export function formatAcceptLanguage(locale: string): string {
  const cleaned = locale.trim();
  if (!cleaned) return "en-US,en;q=0.9";
  const parts = cleaned.split(/[-_]/).filter(Boolean);
  const lang = (parts[0] ?? "en").toLowerCase();
  const region = parts[1]?.toUpperCase();
  if (region) return `${lang}-${region},${lang};q=0.9`;
  return lang === "en" ? "en-US,en;q=0.9" : `${lang};q=0.9,en;q=0.8`;
}

function computeTimezoneOffsetMinutes(timeZone: string): number {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      timeZoneName: "shortOffset",
    }).formatToParts(new Date());
    const tzName = parts.find((p) => p.type === "timeZoneName")?.value ?? "";
    if (tzName === "GMT" || tzName === "UTC") return 0;
    const match = tzName.match(/^GMT([+-])(\d{1,2})(?::?(\d{2}))?$/i);
    if (match) {
      const sign = match[1] === "+" ? -1 : 1; // Date.getTimezoneOffset() is UTC - local
      const hours = Number(match[2] ?? 0);
      const mins = Number(match[3] ?? 0);
      return sign * (hours * 60 + mins);
    }
  } catch {
    // Fall back to host timezone offset if Intl cannot parse the requested zone.
  }
  return new Date().getTimezoneOffset();
}

/**
 * Spawn a reusable `virtual_bridge` transport that can be passed via `virtualTransport`
 * across multiple {@link VirtualRuntime} / `TwitterClient` instances to share V8 bytecode
 * cache, cross-session immutable asset cache, and warmed TLS/HTTP2 connection pools.
 */
export function createSharedVirtualTransport(bridgeBinaryPath?: string): RustBridgeTransport {
  return createRustBridgeTransport(bridgeBinaryPath ?? resolveDefaultBridgeBinary());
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
  readonly cacheResponses?: boolean;
  readonly bridgeBinaryPath?: string;
  readonly virtualTransport?: VirtualRpcTransport;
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
  readonly logger?: TwitterLogger;
}

/**
 * Manages the live `@drktgh/virtual` browser session, dynamic Bearer/tx-id discovery,
 * RFC-6265 cookies (`auth_token`, `ct0`, `gt`), and storage state persistence.
 */
/**
 * Sync the virtual clock to host wall time without leaving positive future drift.
 * Because virtual's `clock.sync()` is monotonic and cannot rewind, if prior
 * `clock.advance()` or organic input calls pushed virtual `Date.now()` ahead of
 * host `Date.now()`, wait for wall time to catch up before syncing.
 */
export async function syncClockAligned(
  session: VirtualSession,
  maxWaitMs = 15_000,
): Promise<void> {
  if (typeof session.clock.sync !== "function") return;
  const res = await session.clock.sync();
  const v8Now =
    typeof res?.nowMs === "number" && Number.isFinite(res.nowMs) ? res.nowMs : undefined;
  if (v8Now === undefined) return;
  const overshootMs = v8Now - Date.now();
  if (overshootMs > 0) {
    const waitMs = Math.min(Math.ceil(overshootMs) + 5, maxWaitMs);
    await new Promise((r) => setTimeout(r, waitMs));
    await session.clock.sync();
  }
}

export class VirtualRuntime implements AsyncDisposable {
  private session: VirtualSession | null = null;
  private tx: TxIdGenerator | null = null;
  private bootPromise: Promise<{
    readonly session: VirtualSession;
    readonly tx: TxIdGenerator;
  }> | null = null;
  private bearerToken: string | null = null;
  private guestActivatePath = "/1.1/guest/activate.json";
  private csrfToken: string | null = null;
  private guestToken: string | null = null;
  private authenticated = false;
  private hydrated = false;
  private fullPageLoaded = false;
  private lastSnapshot: NetworkLogSnapshot | null = null;
  private entryUrl: string | null = null;
  private cachedDiscovery: RuntimeDiscoveryCacheEntry | null = null;
  private readonly options: VirtualRuntimeOptions;
  readonly logger: TwitterLogger;

  constructor(options: VirtualRuntimeOptions) {
    this.options = options;
    this.logger = options.logger ?? noopLogger;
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

  get networkSnapshot(): NetworkLogSnapshot | null {
    return this.lastSnapshot;
  }

  get discoveredEntryUrl(): string | null {
    return this.entryUrl;
  }

  get discoveryCache(): RuntimeDiscoveryCacheEntry | null {
    return this.cachedDiscovery;
  }

  get cacheDirPath(): string | null {
    return this.options.cacheDir ?? null;
  }

  /** Clear the cached guest token so the next request re-activates a fresh one. */
  invalidateGuestToken(): void {
    this.guestToken = null;
  }

  /** Lazily boot `@drktgh/virtual`, load `https://x.com`, and initialize live tx-id signing. */
  async ensureBooted(
    initialState?: StorageState,
    options?: { readonly fullPage?: boolean },
  ): Promise<{
    readonly session: VirtualSession;
    readonly tx: TxIdGenerator;
  }> {
    if (this.session && this.tx) {
      if (options?.fullPage && !this.fullPageLoaded) {
        await this.ensureFullPageLoaded();
      }
      return { session: this.session, tx: this.tx };
    }
    if (this.bootPromise) {
      const booted = await this.bootPromise;
      if (options?.fullPage && !this.fullPageLoaded) {
        await this.ensureFullPageLoaded();
      }
      return booted;
    }

    const pending = this.performBoot(initialState, options);
    this.bootPromise = pending;
    try {
      return await pending;
    } finally {
      if (this.bootPromise === pending) {
        this.bootPromise = null;
      }
    }
  }

  private async performBoot(
    initialState?: StorageState,
    options?: { readonly fullPage?: boolean },
  ): Promise<{
    readonly session: VirtualSession;
    readonly tx: TxIdGenerator;
  }> {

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
      ...this.options.profileOverrides,
      locale: {
        timezone: this.options.timezone,
        timezoneOffsetMinutes: computeTimezoneOffsetMinutes(this.options.timezone),
        language: this.options.locale,
        languages,
        ...this.options.profileOverrides?.locale,
      },
      ...(this.options.browser === "chrome-desktop"
        ? {
            webgl: {
              vendor: "Google Inc. (Intel)",
              renderer:
                "ANGLE (Intel, Intel(R) UHD Graphics (0x0000A7A9) Direct3D11 vs_5_0 ps_5_0, D3D11)",
              ...this.options.profileOverrides?.webgl,
            },
          }
        : {}),
    };

    const identity = this.identity;
    const tCreate = performance.now();
    const session = await createVirtual(
      {
        browser: this.options.browser,
        profile: "stealth",
        origin: identity.origin,
        defaultNetworkMode: this.options.replayHar ? "replay" : "passthrough",
        cacheResponses: this.options.cacheResponses ?? true,
        ...(this.options.cacheDir ? { cacheDir: resolve(this.options.cacheDir) } : {}),
        ...(bridgeBinaryPath ? { bridgeBinaryPath } : {}),
        ...(this.options.replayHar ? { replayHar: this.options.replayHar } : {}),
        network,
        seed: this.options.seed ?? generateSessionSeed(),
        clockStartMs: Date.now(),
        limits,
        profileOverrides,
      },
      this.options.virtualTransport,
    );
    logTiming(
      "boot.createVirtual",
      tCreate,
      `shared=${Boolean(this.options.virtualTransport)} bin=${bridgeBinaryPath ?? "auto"}`,
    );

    let createdTx: TxIdGenerator | null = null;
    try {
    const rulesToAdd: NetworkRule[] = [];
    if (this.options.blockHeavyAssets !== false) {
      const patterns = options?.fullPage
        ? FULL_PAGE_LOGIN_BLOCKED_PATTERNS
        : DEFAULT_BLOCKED_BOOT_PATTERNS;
      for (const pattern of patterns) {
        rulesToAdd.push({
          urlPattern: pattern,
          action: { kind: "block", reason: "boot-heavy-asset" },
        });
      }
    }
    if (this.options.networkRules) {
      rulesToAdd.push(...this.options.networkRules);
    }
    const tRules = performance.now();
    if (rulesToAdd.length > 0) {
      const batchNetwork = session.network as {
        addRules?: (rules: NetworkRule[]) => Promise<void>;
      };
      if (typeof batchNetwork.addRules === "function") {
        await batchNetwork.addRules(rulesToAdd);
      } else {
        await Promise.all(rulesToAdd.map((rule) => session.network.addRule(rule)));
      }
    }

    logTiming("boot.addRules", tRules, `count=${rulesToAdd.length}`);

    const latestCached =
      this.options.cacheDir && !this.options.replayHar
        ? loadLatestRuntimeDiscoveryCache(this.options.cacheDir)
        : null;
    const canTryLightweightBoot = Boolean(
      !options?.fullPage &&
      typeof session.fetch === "function" &&
      latestCached?.entryUrl &&
      latestCached?.txModuleUrl &&
      latestCached?.bearerToken &&
      latestCached?.guestActivatePath,
    );

    let lightEntryUrl: string | null = null;
    let preCachedDiscovery: RuntimeDiscoveryCacheEntry | null = null;
    let usedLightweightBoot = false;

    const tGoto = performance.now();
    if (canTryLightweightBoot && latestCached) {
      try {
        const htmlResp = await session.fetch(identity.origin, {
          method: "GET",
          destination: "document",
          credentials: "include",
          timeoutMs: this.options.timeoutMs,
        });
        if (htmlResp.ok && htmlResp.body) {
          const extracted = extractLightweightBootHtml(htmlResp.body, identity.origin);
          if (extracted.entryUrl === latestCached.entryUrl && extracted.minimalHtml) {
            await session.loadHtml(extracted.minimalHtml, identity.origin);
            await session.clock.sync?.();
            lightEntryUrl = extracted.entryUrl;
            preCachedDiscovery = latestCached;
            usedLightweightBoot = true;
            this.fullPageLoaded = false;
            logTiming(
              "boot.goto",
              tGoto,
              `lightweight=true status=${htmlResp.status} svgs=${extracted.animSvgs.length} scripts=0`,
            );
          }
        }
      } catch {
        // Fall back to full session.goto() below.
      }
    }

    if (!usedLightweightBoot) {
      const gotoRes = await session.goto(identity.origin);
      this.fullPageLoaded = true;
      const syncStarted = Date.now();
      await session.clock.sync?.();
      this.logger.debug({ phase: "goto", hostNow: syncStarted }, "virtual clock synced");
      logTiming(
        "boot.goto",
        tGoto,
        `lightweight=false status=${gotoRes.status} scripts=${gotoRes.scriptsExecuted} fromCache=${gotoRes.fromCache}`,
      );
      lightEntryUrl = this.options.cacheDir ? await detectEntryUrlLightweight(session) : null;
      preCachedDiscovery =
        this.options.cacheDir && lightEntryUrl
          ? loadRuntimeDiscoveryCache(this.options.cacheDir, lightEntryUrl)
          : null;
    }

    const tSnap = performance.now();
    const warmBootHit = Boolean(
      preCachedDiscovery?.txModuleUrl &&
      preCachedDiscovery?.bearerToken &&
      preCachedDiscovery?.guestActivatePath,
    );
    let snapshot: NetworkLogSnapshot | null = warmBootHit
      ? null
      : await captureNetworkSnapshot(session);
    let snapBytes = 0;
    if (snapshot) {
      for (const b of snapshot.byUrl.values()) snapBytes += b.length;
    }
    logTiming(
      "boot.snapshot",
      tSnap,
      warmBootHit
        ? "skipped (warm cache)"
        : `entries=${snapshot?.entries.length ?? 0} bytes=${snapBytes}`,
    );
    const entryUrl = lightEntryUrl ?? (snapshot ? detectEntryUrlFromSnapshot(snapshot) : null);
    const cachedDiscovery =
      preCachedDiscovery ??
      (this.options.cacheDir && entryUrl
        ? loadRuntimeDiscoveryCache(this.options.cacheDir, entryUrl)
        : null);

    const tTx = performance.now();
    const tx = await createTxIdGenerator(session, {
      ...(snapshot ? { snapshot } : {}),
      ...(cachedDiscovery?.txModuleUrl ? { cachedModuleUrl: cachedDiscovery.txModuleUrl } : {}),
    });
    createdTx = tx;
    logTiming("boot.createTxId", tTx, `cached=${Boolean(cachedDiscovery?.txModuleUrl)}`);

    const tPost = performance.now();
    if (cachedDiscovery?.bearerToken && cachedDiscovery?.guestActivatePath) {
      this.bearerToken = cachedDiscovery.bearerToken;
      this.guestActivatePath = cachedDiscovery.guestActivatePath;
    } else {
      const tHydrate = performance.now();
      await this.settleHydration(session);
      await syncClockAligned(session);
      this.hydrated = true;
      logTiming("boot.settleHydration", tHydrate);
      const [adaptive, postSnapshot] = await Promise.all([
        readAdaptiveBootState(session),
        refreshNetworkSnapshot(session, snapshot),
      ]);
      snapshot = postSnapshot;
      const [bearerHits, guestHits] = await Promise.all([
        postSnapshot.grep(/Authorization[`'",\s:=]+(Bearer\s+[A-Za-z0-9%_=-]{40,})/i),
        postSnapshot.grep(/[`'"](\/1\.1\/guest\/activate\.json)[`'"]/),
      ]);
      this.bearerToken = adaptive?.bearerToken ?? bearerHits[0]?.captures[0] ?? this.bearerToken;
      this.guestActivatePath = guestHits[0]?.captures[0] ?? this.guestActivatePath;
    }

    logTiming(
      "boot.postDiscovery",
      tPost,
      `cached=${Boolean(cachedDiscovery?.bearerToken && cachedDiscovery?.guestActivatePath)}`,
    );
    this.lastSnapshot = snapshot;
    this.entryUrl = entryUrl;
    this.cachedDiscovery = cachedDiscovery;

    if (this.options.cacheDir && entryUrl) {
      saveRuntimeDiscoveryCache(this.options.cacheDir, {
        entryUrl,
        txModuleUrl: tx.moduleUrl,
        ...(this.bearerToken ? { bearerToken: this.bearerToken } : {}),
        guestActivatePath: this.guestActivatePath,
      });
      this.cachedDiscovery = loadRuntimeDiscoveryCache(this.options.cacheDir, entryUrl);
    }

    if (initialState) {
      await session.importState(initialState);
    }

    this.session = session;
    this.tx = tx;
    await session.clock.sync?.();
    this.logger.debug({ phase: "boot", hydrated: this.hydrated }, "boot complete and clock synced");
    await this.syncCookies();
    return { session, tx };
    } catch (err) {
      if (createdTx) {
        await Promise.resolve(createdTx[Symbol.asyncDispose]()).catch(() => {});
      }
      await Promise.resolve(session[Symbol.asyncDispose]()).catch(() => {});
      throw err;
    }
  }

  /**
   * Advance the virtual clock until X's client hydration stops mutating the document.
   * Castle's DOM snapshot and late-injected stylesheets only become available after
   * React hydration and its scheduled timers have stabilized.
   */
  /** Upgrade a lightweight-booted session to a full `goto()` when full SPA DOM is required. */
  async ensureFullPageLoaded(): Promise<void> {
    if (this.fullPageLoaded || !this.session) return;
    const tUpgrade = performance.now();
    await this.session.goto(this.identity.origin);
    this.fullPageLoaded = true;
    await this.session.clock.sync?.();
    if (this.tx) {
      try { await this.tx[Symbol.asyncDispose](); } catch { /* ignore */ }
      this.tx = await createTxIdGenerator(this.session, {
        ...(this.cachedDiscovery?.txModuleUrl
          ? { cachedModuleUrl: this.cachedDiscovery.txModuleUrl }
          : {}),
      });
    }
    logTiming("boot.upgradeFullGoto", tUpgrade);
  }

  async ensureHydrated(force = false): Promise<void> {
    if (this.hydrated || !this.session) return;
    await this.ensureFullPageLoaded();
    const tHydrate = performance.now();
    const warmCache = Boolean(
      this.cachedDiscovery?.castleSdkUrl &&
      this.cachedDiscovery?.castlePublicKey &&
      this.cachedDiscovery?.bearerToken,
    );
    await this.settleHydration(this.session, 10, 350);
    await syncClockAligned(this.session);
    this.logger.debug({ phase: "hydrate", warmCache, force }, "virtual clock synced after hydration");
    logTiming("boot.settleHydration", tHydrate, `warm=${warmCache}`);
    this.hydrated = true;
  }

  async settleHydration(session: VirtualSession, maxSteps = 10, stepMs = 350): Promise<void> {
    // Never call `runAllTimers()` here: X schedules 30-minute background timers,
    // which would fast-forward V8's `Date.now()` +30 minutes into the future and
    // trigger Castle timestamp-skew rejections on `begin_login`. Bounded steps flush
    // React hydration & stylesheet timers while keeping wall-clock drift minimal.
    let previous = "";
    let stableSteps = 0;
    for (let step = 0; step < maxSteps; step += 1) {
      await session.clock.advance(stepMs);
      const signature = await session.eval<string>(`(() => {
        const sheets = document.styleSheets;
        let rules = 0;
        for (let i = 0; i < sheets.length; i += 1) {
          try { rules += sheets[i].cssRules.length; } catch {}
        }
        const headCount = document.head?.childElementCount ?? 0;
        const bodyCount = document.body?.childElementCount ?? 0;
        const rootCount = document.body?.firstElementChild?.childElementCount ?? 0;
        const hasVerifyMeta = document.querySelector('meta[name="twitter-site-verification"]') ? 1 : 0;
        return [
          document.scripts.length,
          sheets.length,
          rules,
          headCount,
          bodyCount,
          rootCount,
          hasVerifyMeta,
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
        hostOnly: false,
        httpOnly: true,
        secure: true,
        sameSite: "none",
        expiresMs: expiresMs,
      },
    ];
    if (ct0) {
      cookies.push({
        name: "ct0",
        value: ct0,
        domain: "x.com",
        path: "/",
        hostOnly: false,
        httpOnly: false,
        secure: true,
        sameSite: "lax",
        expiresMs: expiresMs,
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
    const { session } = await this.ensureBooted();
    if (typeof session.fetch === "function") {
      await session
        .fetch("https://x.com/home", {
          method: "GET",
          destination: "document",
          credentials: "include",
          timeoutMs: 15_000,
        })
        .catch(() => null);
    } else {
      await session.eval(
        `async () => {
          await fetch("https://x.com/home", {
            method: "GET",
            credentials: "include",
          }).catch(() => null);
        }`,
        [],
        { maxWaitMs: 15_000, advanceClock: false },
      );
    }
    await this.syncCookies();
    if (!this.csrfToken) {
      throw new TwitterAuthError("Missing ct0 CSRF cookie required for authenticated X requests");
    }
    return this.csrfToken;
  }

  /** Ensure a guest token (`gt`) exists for logged-out requests. */
  async ensureGuestToken(): Promise<string> {
    if (this.guestToken) return this.guestToken;
    const { session } = await this.ensureBooted();
    if (!this.bearerToken) {
      throw new TwitterAuthError("Could not dynamically discover X Bearer token");
    }
    const guestUrl = `https://api.x.com${this.guestActivatePath}`;
    const res = await session.eval<{ readonly status: number; readonly guest_token?: string }>(
      `async (url, auth) => {
        const resp = await fetch(url, {
          method: "POST",
          credentials: "omit",
          headers: {
            authorization: auth,
          },
        });
        const json = await resp.json().catch(() => ({}));
        return { status: resp.status, guest_token: json.guest_token };
      }`,
      [guestUrl, this.bearerToken],
      { maxWaitMs: Math.max(this.options.timeoutMs, 25_000), advanceClock: false },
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
    if (typeof session.fetch === "function") {
      const resp = await session.fetch(url, {
        method: "GET",
        credentials: "include",
        timeoutMs: limitMs,
      });
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status} fetching ${url}`);
      }
      return resp.body;
    }
    return session.eval<string>(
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
      { maxWaitMs: limitMs + 2_000, advanceClock: false },
    );
  }

  /** Read live runtime feature switches exposed on `window.__INITIAL_DATA__`. */
  async readRuntimeFeatureFlags(): Promise<Record<string, unknown>> {
    const { session } = await this.ensureBooted();
    await this.ensureFullPageLoaded();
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
      let forkedTx: TxIdGenerator | null = null;
      try {
        forkedTx = await createTxIdGenerator(forkedSession);
        return await VirtualRuntime.fromForkedSession(this.options, forkedSession, forkedTx, {
          bearerToken: this.bearerToken,
          guestActivatePath: this.guestActivatePath,
        });
      } catch (err) {
        if (forkedTx) {
          await Promise.resolve(forkedTx[Symbol.asyncDispose]()).catch(() => {});
        }
        await Promise.resolve(forkedSession[Symbol.asyncDispose]()).catch(() => {});
        throw err;
      }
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
      if (c.expiresMs !== null && c.expiresMs !== undefined && c.expiresMs < nowMs) continue;
      const domain = (c.domain || "").replace(/^\./, "").toLowerCase();
      const domainMatches = c.hostOnly
        ? host === domain
        : host === domain || host.endsWith(`.${domain}`);
      if (!domainMatches) continue;
      const cookiePath = c.path || "/";
      const pathMatches =
        path === cookiePath ||
        (path.startsWith(cookiePath) &&
          (cookiePath.endsWith("/") || path[cookiePath.length] === "/"));
      if (!pathMatches) continue;
      pairs.push(`${c.name}=${c.value}`);
    }
    return pairs.join("; ");
  }

  /** Export the session's cookies and storage state. */
  async exportStorageState(): Promise<StorageState> {
    const { session } = await this.ensureBooted();
    return session.exportState();
  }

  /** Save session cookies and storage state to disk atomically with owner-only permissions. */
  async saveSession(path: string): Promise<void> {
    const fullPath = resolve(path);
    const state = await this.exportStorageState();
    mkdirSync(dirname(fullPath), { recursive: true, mode: 0o700 });
    const tmpPath = `${fullPath}.${process.pid}.${Date.now()}.tmp`;
    writeFileSync(tmpPath, JSON.stringify(state, null, 2), { mode: 0o600 });
    renameSync(tmpPath, fullPath);
    try {
      chmodSync(fullPath, 0o600);
    } catch {
      // Ignore chmod errors on non-POSIX filesystems.
    }
  }

  /** Close the underlying `@drktgh/virtual` session and tx-id handle. */
  async close(): Promise<void> {
    const tx = this.tx;
    const session = this.session;
    this.tx = null;
    this.session = null;
    this.lastSnapshot = null;
    this.entryUrl = null;
    this.cachedDiscovery = null;
    this.hydrated = false;
    this.fullPageLoaded = false;
    try {
      if (tx) {
        await tx[Symbol.asyncDispose]();
      }
    } finally {
      if (session) {
        await session[Symbol.asyncDispose]();
      }
    }
  }

  async [Symbol.asyncDispose](): Promise<void> {
    await this.close();
  }
}
