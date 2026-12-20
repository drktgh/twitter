import { parseUser } from "../models/parsers.ts";
import type { AccountSettings, User } from "../models/types.ts";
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
  };
}
