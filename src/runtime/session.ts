import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  createVirtual,
  type BrowserPreset,
  type CookieRecord,
  type StorageState,
  type VirtualSession,
} from "@drktgh/virtual";
import { TwitterAuthError } from "../errors.ts";
import { createTxIdGenerator, type TxIdGenerator } from "./tx-id.ts";

export interface VirtualRuntimeOptions {
  readonly browser: BrowserPreset;
  readonly cacheDir?: string;
  readonly bridgeBinaryPath?: string;
  readonly proxyUrl?: string;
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

  /** Lazily boot `@drktgh/virtual`, load `https://x.com`, and initialize live tx-id signing. */
  async ensureBooted(initialState?: StorageState): Promise<{
    readonly session: VirtualSession;
    readonly tx: TxIdGenerator;
  }> {
    if (this.session && this.tx) {
      return { session: this.session, tx: this.tx };
    }

    const session = await createVirtual({
      browser: this.options.browser,
      profile: "stealth",
      origin: "https://x.com",
      defaultNetworkMode: "passthrough",
      ...(this.options.cacheDir ? { cacheDir: resolve(this.options.cacheDir) } : {}),
      ...(this.options.bridgeBinaryPath ? { bridgeBinaryPath: this.options.bridgeBinaryPath } : {}),
      ...(this.options.proxyUrl ? { networkInterface: { proxyUrl: this.options.proxyUrl } } : {}),
      seed: this.options.seed ?? (Date.now() >>> 0),
      clockStartMs: Date.now(),
      limits: { timeoutMs: this.options.timeoutMs },
      profileOverrides: {
        timezone: this.options.timezone,
        language: this.options.locale,
        languages: [this.options.locale, "en-US", "en"],
      },
    });

    if (initialState) {
      await session.importState(initialState);
    }

    await session.goto("https://x.com");
    const tx = await createTxIdGenerator(session);
    await this.settleHydration(session);

    const [bearerHits, guestHits] = await Promise.all([
      session.network.grep(/Authorization[`'",\s:=]+(Bearer\s+[A-Za-z0-9%_=-]{40,})/i),
      session.network.grep(/[`'"](\/1\.1\/guest\/activate\.json)[`'"]/),
    ]);
    this.bearerToken = bearerHits[0]?.captures[0] ?? this.bearerToken;
    this.guestActivatePath = guestHits[0]?.captures[0] ?? this.guestActivatePath;

    this.session = session;
    this.tx = tx;
    await this.syncCookies();
    return { session, tx };
  }

  /** Advance hydration timers cleanly so lazy chunks and initial state finish booting. */
  async settleHydration(session: VirtualSession, maxSteps = 12): Promise<void> {
    for (let i = 0; i < maxSteps; i += 1) {
      await session.clock.advance(120);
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
    const res = await session.evalAsync<{ readonly status: number; readonly guest_token?: string }>(
      `async (url, auth, signedTx) => {
        const resp = await fetch(url, {
          method: "POST",
          credentials: "include",
          headers: {
            authorization: auth,
            "x-client-transaction-id": signedTx,
            "x-twitter-active-user": "yes",
            "x-twitter-client-language": "en",
          },
        });
        const json = await resp.json().catch(() => ({}));
        return { status: resp.status, guest_token: json.guest_token };
      }`,
      [guestUrl, this.bearerToken, txId],
      { maxWaitMs: 25_000 },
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
