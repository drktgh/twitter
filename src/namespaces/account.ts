import {
  buildWebSessionBindHeaders,
  exportPublicKeySpkiBase64,
  generateEcdsaSessionKeyPair,
} from "../crypto/e2ee.ts";
import { parseUser } from "../models/parsers/index.ts";
import type { AccountSettings, MultiAccountEntry, User } from "../models/types.ts";
import { getPath, type ClientCore } from "./index.ts";

export interface AccountNamespace {
  settings(): Promise<AccountSettings>;
  updateSettings(params: Readonly<Record<string, string | number | boolean>>): Promise<unknown>;
  updateProfile(params: {
    readonly name?: string;
    readonly url?: string;
    readonly location?: string;
    readonly description?: string;
  }): Promise<unknown>;
  verifyCredentials(): Promise<User | null>;
  /** Re-verify account password for elevated/sensitive actions (`/1.1/account/verify_password.json`). */
  elevate(password: string): Promise<unknown>;
  /** List signed-in accounts attached to the current multi-account cookie jar. */
  listMultiAccounts(): Promise<readonly MultiAccountEntry[]>;
  /** Switch the active account in the multi-account session (`/1.1/account/multi/switch.json`). */
  switchMultiAccount(userId: string): Promise<unknown>;
  /** Sign out of all attached multi-accounts (`/1.1/account/multi/logout_all.json`). */
  logoutAllMultiAccounts(): Promise<unknown>;
  /**
   * Bind the current web session using WebCrypto `ECDSA P-256 SHA-256` DER headers
   * (`CreateWebSessionBind` + `x-twitter-session-{tokenhash,signature,timestamp}`).
   */
  bindWebSession(options?: {
    readonly keyPair?: CryptoKeyPair;
    readonly tokenHash?: string;
    readonly timestampMs?: number;
    readonly variables?: Readonly<Record<string, unknown>>;
  }): Promise<{
    readonly keyPair: CryptoKeyPair;
    readonly spkiBase64: string;
    readonly response: unknown;
  }>;
}

function parseSettings(raw: unknown): AccountSettings {
  const rec = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    screenName: typeof rec.screen_name === "string" ? rec.screen_name : null,
    language: typeof rec.language === "string" ? rec.language : null,
    protected: rec.protected === true,
    discoverableByEmail: rec.discoverable_by_email === true,
    raw,
  };
}

function parseMultiAccounts(raw: unknown): MultiAccountEntry[] {
  const rec = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const users = Array.isArray(rec.users) ? rec.users : [];
  const out: MultiAccountEntry[] = [];
  for (const item of users) {
    if (!item || typeof item !== "object") continue;
    const u = item as Record<string, unknown>;
    const userId =
      typeof u.user_id === "string"
        ? u.user_id
        : typeof u.user_id === "number"
          ? String(u.user_id)
          : "";
    if (!userId) continue;
    out.push({
      userId,
      username: typeof u.screen_name === "string" ? u.screen_name : "",
      name: typeof u.name === "string" ? u.name : "",
      avatarUrl: typeof u.avatar_image_url === "string" ? u.avatar_image_url : null,
      isProtected: u.is_protected === true,
      raw: item,
    });
  }
  return out;
}

export function createAccountNamespace(core: ClientCore): AccountNamespace {
  return {
    async settings() {
      const raw = await core.rest("/1.1/account/settings.json", {
        method: "GET",
        requireAuth: true,
      });
      return parseSettings(raw);
    },

    updateSettings(params) {
      return core.rest("/1.1/account/settings.json", {
        method: "POST",
        contentType: "form",
        requireAuth: true,
        body: params,
      });
    },

    updateProfile(params) {
      return core.rest("/1.1/account/update_profile.json", {
        method: "POST",
        contentType: "form",
        requireAuth: true,
        body: params,
      });
    },

    async verifyCredentials() {
      const raw = await core.graphql(["viewerQuery", "Viewer"], { requireAuth: true });
      const node =
        getPath(raw, "data", "viewer", "user_results", "result") ??
        getPath(raw, "data", "viewer_v2", "user_results", "result");
      return node ? parseUser(node) : null;
    },

    elevate(password) {
      return core.rest("/1.1/account/verify_password.json", {
        method: "POST",
        contentType: "form",
        requireAuth: true,
        body: { password },
      });
    },

    async listMultiAccounts() {
      const raw = await core.rest("/1.1/account/multi/list.json", {
        method: "GET",
        requireAuth: true,
      });
      return parseMultiAccounts(raw);
    },

    switchMultiAccount(userId) {
      return core.rest("/1.1/account/multi/switch.json", {
        method: "POST",
        contentType: "form",
        requireAuth: true,
        body: { user_id: userId },
      });
    },

    logoutAllMultiAccounts() {
      return core.rest("/1.1/account/multi/logout_all.json", {
        method: "POST",
        contentType: "form",
        requireAuth: true,
        body: {},
      });
    },

    async bindWebSession(options = {}) {
      const keyPair = options.keyPair ?? (await generateEcdsaSessionKeyPair());
      const spkiBase64 = await exportPublicKeySpkiBase64(keyPair.publicKey);
      const tokenHash = options.tokenHash ?? spkiBase64;
      const headers = await buildWebSessionBindHeaders(
        keyPair.privateKey,
        tokenHash,
        options.timestampMs,
      );
      const response = await core.graphql("CreateWebSessionBind", {
        method: "POST",
        requireAuth: true,
        headers,
        variables: {
          public_key: spkiBase64,
          ...options.variables,
        },
      });
      return { keyPair, spkiBase64, response };
    },
  };
}
