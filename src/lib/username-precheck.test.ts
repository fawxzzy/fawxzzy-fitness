import assert from "node:assert/strict";
import test from "node:test";
import {
  parseUsernamePrecheckAnswer,
  precheckUsername,
  USERNAME_PRECHECK_TIMEOUT_MS,
  type UsernamePrecheckConfig,
} from "./username-precheck.ts";

const CONFIG: UsernamePrecheckConfig = { url: "https://project.example.test/", anonKey: "anon" };

function answering(status: number, body: unknown) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  return { fetchImpl, calls };
}

test("the server answer parses to a reason, null for ok, undefined for anything else", () => {
  assert.equal(parseUsernamePrecheckAnswer({ ok: true, reason: null, listVersion: 3 }), null);
  assert.equal(parseUsernamePrecheckAnswer({ ok: true }), null);
  for (const reason of ["length", "charset", "letter", "blocked", "reserved"]) {
    assert.equal(parseUsernamePrecheckAnswer({ ok: false, reason, listVersion: 3 }), reason);
  }
  for (const odd of [null, undefined, "ok", 7, [], {}, { ok: false }, { ok: false, reason: "taken" }, { ok: true, reason: "blocked" }, { ok: "yes" }]) {
    assert.equal(parseUsernamePrecheckAnswer(odd), undefined, JSON.stringify(odd));
  }
});

test("a refused name comes back as its reason; an allowed one as ok from the server", async () => {
  const refused = answering(200, { ok: false, reason: "blocked", listVersion: 1 });
  assert.deepEqual(await precheckUsername("Name", { config: CONFIG, fetchImpl: refused.fetchImpl }), { ok: false, reason: "blocked" });
  const allowed = answering(200, { ok: true, reason: null, listVersion: 1 });
  assert.deepEqual(await precheckUsername("Name", { config: CONFIG, fetchImpl: allowed.fetchImpl }), { ok: true, source: "server" });
});

test("the call is the anon RPC in the mazer schema with only the name in the body", async () => {
  const { fetchImpl, calls } = answering(200, { ok: true, reason: null });
  await precheckUsername("Some.Name", { config: CONFIG, fetchImpl });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://project.example.test/rest/v1/rpc/mazer_username_precheck_v1");
  assert.equal(calls[0].init.method, "POST");
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), { p_username: "Some.Name" });
  const headers = calls[0].init.headers as Record<string, string>;
  assert.equal(headers.apikey, "anon");
  assert.equal(headers["Content-Profile"], "mazer");
  assert.equal(headers["Accept-Profile"], "mazer");
  // A non-JWT key is sent as apikey only; a JWT-shaped one is also the bearer token (as supabase-js does).
  assert.equal(headers.Authorization, undefined);
  await precheckUsername("x", { config: { url: "https://p.test", anonKey: "eyJhbGciOi.payload.sig" }, fetchImpl });
  assert.equal((calls[1].init.headers as Record<string, string>).Authorization, "Bearer eyJhbGciOi.payload.sig");
});

test("no verdict never blocks: missing function, service errors, network failure, odd answers, no config", async () => {
  const unavailable = { ok: true, source: "unavailable" };
  for (const [status, body] of [[404, { code: "PGRST202" }], [400, { code: "42883" }], [500, {}], [503, {}], [200, { surprise: 1 }], [200, "text"]] as const) {
    const { fetchImpl } = answering(status, body);
    assert.deepEqual(await precheckUsername("Name", { config: CONFIG, fetchImpl }), unavailable, `${status}`);
  }
  const throwing = (async () => {
    throw new TypeError("offline");
  }) as typeof fetch;
  assert.deepEqual(await precheckUsername("Name", { config: CONFIG, fetchImpl: throwing }), unavailable);
  assert.deepEqual(await precheckUsername("Name", { config: null, fetchImpl: throwing }), unavailable);
  assert.deepEqual(await precheckUsername("Name", { config: { url: "", anonKey: "k" }, fetchImpl: throwing }), unavailable);
});

test("an answer slower than the timeout is no verdict, and the request is aborted", async () => {
  assert.equal(USERNAME_PRECHECK_TIMEOUT_MS, 4000);
  let aborted = false;
  const hanging = ((_input: RequestInfo | URL, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => {
        aborted = true;
        reject(new DOMException("aborted", "AbortError"));
      });
    })) as typeof fetch;
  const started = Date.now();
  const result = await precheckUsername("Name", { config: CONFIG, fetchImpl: hanging, timeoutMs: 40 });
  assert.deepEqual(result, { ok: true, source: "unavailable" });
  assert.equal(aborted, true);
  assert.ok(Date.now() - started < 2000);
});

test("a fetch that ignores the abort signal still stops waiting at the timeout", async () => {
  const stuck = (() => new Promise<Response>(() => undefined)) as typeof fetch;
  assert.deepEqual(await precheckUsername("Name", { config: CONFIG, fetchImpl: stuck, timeoutMs: 30 }), { ok: true, source: "unavailable" });
});
