// Browser-side "is this name allowed?" check for sign-up (Zac 2026-12-24: block the sign-up until the player picks a
// proper name, on every sign-up path). It asks the shared account database's public-name precheck
// (`mazer.mazer_username_precheck_v1(p_username text)` -> `{ ok, reason, listVersion }`, anon-callable, reads only the
// word list so it cannot reveal whether a name is taken) BEFORE the sign-up form posts, so the password the player typed
// is still in the form and nothing reloads.
//
// Fail open on purpose: the function missing (SQL not applied yet or rolled back), a network error, a non-answer or
// anything slower than the timeout means "no verdict", never "blocked". The database trigger on the profile table is the
// atomic backstop (a refused name never leaves a half-made account), and a refusal that comes back through the provider
// is mapped in signupFeedback.ts. This module never returns the matched word and never offers a replacement name.
//
// Pure apart from the injected `fetchImpl` and timer; no React, no next imports (the sign-up form wires the config).

export type UsernamePrecheckReason = "length" | "charset" | "letter" | "blocked" | "reserved";

export type UsernamePrecheckResult =
  | { ok: true; source: "server" | "unavailable" }
  | { ok: false; reason: UsernamePrecheckReason };

export const USERNAME_PRECHECK_RPC = "mazer_username_precheck_v1";
export const USERNAME_PRECHECK_SCHEMA = "mazer";
/** Longest the sign-up waits for the answer; slower than this counts as "no verdict" and the form goes on. */
export const USERNAME_PRECHECK_TIMEOUT_MS = 4000;

const REASONS: readonly UsernamePrecheckReason[] = ["length", "charset", "letter", "blocked", "reserved"];

/** The server's `{ok, reason, listVersion}` answer: a refusal reason, null for ok, undefined for anything else. */
export function parseUsernamePrecheckAnswer(value: unknown): UsernamePrecheckReason | null | undefined {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  if (record.ok === true && (record.reason === null || record.reason === undefined)) {
    return null;
  }
  if (record.ok === false && typeof record.reason === "string" && (REASONS as readonly string[]).includes(record.reason)) {
    return record.reason as UsernamePrecheckReason;
  }
  return undefined;
}

export type UsernamePrecheckConfig = { url: string; anonKey: string };

export type UsernamePrecheckOptions = {
  config: UsernamePrecheckConfig | null;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
};

const UNAVAILABLE: UsernamePrecheckResult = { ok: true, source: "unavailable" };

/**
 * Asks the precheck about one name. Resolves (never rejects) with a refusal only when the server answered a valid refusal;
 * every other outcome resolves `{ ok: true }` so sign-up is never blocked by an outage.
 */
export async function precheckUsername(username: string, options: UsernamePrecheckOptions): Promise<UsernamePrecheckResult> {
  const { config } = options;
  const fetchImpl = options.fetchImpl ?? (typeof fetch === "function" ? fetch : null);
  if (!config || !config.url || !config.anonKey || !fetchImpl) {
    return UNAVAILABLE;
  }

  const timeoutMs = options.timeoutMs ?? USERNAME_PRECHECK_TIMEOUT_MS;
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    const headers: Record<string, string> = {
      apikey: config.anonKey,
      "Content-Type": "application/json",
      Accept: "application/json",
      "Content-Profile": USERNAME_PRECHECK_SCHEMA,
      "Accept-Profile": USERNAME_PRECHECK_SCHEMA,
    };
    // A JWT-shaped anon key is also the bearer token (what supabase-js sends); a newer non-JWT key is not.
    if (config.anonKey.startsWith("eyJ")) {
      headers.Authorization = `Bearer ${config.anonKey}`;
    }

    const request = (async () => {
      const response = await fetchImpl(`${config.url.replace(/\/+$/, "")}/rest/v1/rpc/${USERNAME_PRECHECK_RPC}`, {
        method: "POST",
        headers,
        body: JSON.stringify({ p_username: username }),
        cache: "no-store",
        signal: controller?.signal,
      });
      if (!response.ok) {
        // 404 / PGRST202: the function is not applied yet. 5xx: the service is down. Either way: no verdict.
        return UNAVAILABLE;
      }
      const answer = parseUsernamePrecheckAnswer(await response.json());
      if (answer === undefined) {
        return UNAVAILABLE;
      }
      return answer === null ? ({ ok: true, source: "server" } as const) : ({ ok: false, reason: answer } as const);
    })();

    const deadline = new Promise<UsernamePrecheckResult>((resolve) => {
      timer = setTimeout(() => {
        controller?.abort();
        resolve(UNAVAILABLE);
      }, timeoutMs);
    });

    return await Promise.race([request.catch(() => UNAVAILABLE), deadline]);
  } catch {
    return UNAVAILABLE;
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}
