import "./dom-env.ts";
import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SignupForm } from "../../src/components/auth/SignupForm.tsx";
import { SIGNUP_ERROR_COPY } from "../../src/components/auth/signupFeedback.ts";

// Drives the real sign-up form in jsdom with only the network substituted: the name precheck (a Supabase RPC) is a
// stub fetch. A refused name must stop the sign-up in the browser, before the server action posts, keep every typed
// value (the password included), say why and what to do on the name field, and never offer a name. Not a device check.

const realFetch = globalThis.fetch;
const realFormData = globalThis.FormData;
const env = process.env as Record<string, string | undefined>;
const savedEnv = { url: env.NEXT_PUBLIC_SUPABASE_URL, key: env.NEXT_PUBLIC_SUPABASE_ANON_KEY };

beforeEach(() => {
  // Node's FormData cannot read a jsdom form; the browser one can (the form reads its own fields on submit).
  globalThis.FormData = (globalThis as unknown as { window: { FormData: typeof FormData } }).window.FormData;
  env.NEXT_PUBLIC_SUPABASE_URL = "https://precheck.example.test";
  env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-key-for-test";
});

afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
  globalThis.FormData = realFormData;
  env.NEXT_PUBLIC_SUPABASE_URL = savedEnv.url;
  env.NEXT_PUBLIC_SUPABASE_ANON_KEY = savedEnv.key;
});

type Answer = { status?: number; body?: unknown; throws?: boolean };

function stubPrecheck(answer: Answer) {
  const requests: Array<{ url: string; body: unknown; headers: Record<string, string> }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push({
      url: String(input),
      body: JSON.parse(String(init?.body ?? "null")),
      headers: init?.headers as Record<string, string>,
    });
    if (answer.throws) {
      throw new TypeError("network down");
    }
    return new Response(JSON.stringify(answer.body ?? {}), { status: answer.status ?? 200 });
  }) as typeof fetch;
  return requests;
}

/**
 * Renders the form, types the values and counts real submit events. The first submit is the player's tap; a second one is
 * the form re-submitting itself after the check passed. That second one is cancelled so the server action never runs.
 */
function fillAndSubmit(name = "Somename") {
  render(<SignupForm />);
  const username = screen.getByLabelText("Username") as HTMLInputElement;
  const email = screen.getByLabelText("Email") as HTMLInputElement;
  const password = screen.getByLabelText("Password") as HTMLInputElement;
  fireEvent.change(username, { target: { value: name } });
  fireEvent.change(email, { target: { value: "member@example.test" } });
  fireEvent.change(password, { target: { value: "a long enough passphrase" } });
  const form = username.closest("form") as HTMLFormElement;
  let submits = 0;
  form.addEventListener("submit", (event) => {
    submits += 1;
    if (submits > 1) {
      event.preventDefault();
    }
  });
  fireEvent.submit(form);
  return { username, email, password, form, submitCount: () => submits };
}

test("a refused name stops the sign-up before it posts, keeps every typed value, and says why and what to do on the name field", async () => {
  const requests = stubPrecheck({ body: { ok: false, reason: "blocked", listVersion: 1 } });
  const { username, email, password, submitCount } = fillAndSubmit("Blockedname");

  const note = await screen.findByTestId("signup-username-note");
  assert.equal(note.textContent, "That name is not allowed. Names are shown to other players, so some words are blocked. Pick a different name, then press Create account again.");
  assert.equal(username.getAttribute("aria-invalid"), "true");
  assert.equal(username.getAttribute("aria-describedby"), note.id);
  // The same message in the in-flow notice (the house rule keeps errors out of red text).
  assert.equal(screen.getByTestId("auth-notice").textContent?.includes(note.textContent ?? "?"), true);
  assert.equal(screen.getByTestId("auth-notice").getAttribute("data-notice-id"), "signup.nameblocked");
  // Nothing posted, nothing lost, focus is back on the name.
  assert.equal(submitCount(), 1);
  assert.equal(username.value, "Blockedname");
  assert.equal(email.value, "member@example.test");
  assert.equal(password.value, "a long enough passphrase");
  assert.equal(document.activeElement, username);
  assert.equal(username.readOnly, false);
  // The message never repeats the name and never offers a generated one.
  assert.doesNotMatch(note.textContent ?? "", /Blockedname|suggest|try:|how about/i);

  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, "https://precheck.example.test/rest/v1/rpc/mazer_username_precheck_v1");
  assert.deepEqual(requests[0].body, { p_username: "Blockedname" });
  assert.equal(requests[0].headers["Content-Profile"], "mazer");
});

test("editing the name clears the message and its marker; the next tap checks the new name", async () => {
  stubPrecheck({ body: { ok: false, reason: "blocked", listVersion: 1 } });
  const { username, form, submitCount } = fillAndSubmit("Blockedname");
  await screen.findByTestId("signup-username-note");

  fireEvent.change(username, { target: { value: "Fresher" } });
  assert.equal(screen.queryByTestId("signup-username-note"), null);
  assert.equal(screen.queryByTestId("auth-notice"), null);
  assert.equal(username.getAttribute("aria-invalid"), null);
  assert.equal(username.getAttribute("aria-describedby"), null);

  const second = stubPrecheck({ body: { ok: true, reason: null, listVersion: 1 } });
  fireEvent.submit(form);
  await waitFor(() => assert.equal(submitCount(), 3));
  assert.deepEqual(second.map((request) => request.body), [{ p_username: "Fresher" }]);
});

test("a reserved name gets the reserved sentence", async () => {
  stubPrecheck({ body: { ok: false, reason: "reserved", listVersion: 1 } });
  fillAndSubmit("Reservedname");
  const note = await screen.findByTestId("signup-username-note");
  assert.equal(note.textContent, SIGNUP_ERROR_COPY.username_reserved);
});

test("an allowed name goes on to the sign-up with the same values", async () => {
  stubPrecheck({ body: { ok: true, reason: null, listVersion: 1 } });
  const { submitCount, password } = fillAndSubmit("Goodname");
  await waitFor(() => assert.equal(submitCount(), 2));
  assert.equal(screen.queryByTestId("signup-username-note"), null);
  assert.equal(password.value, "a long enough passphrase");
});

test("no verdict (function missing, service down, odd answer) never blocks the sign-up", async () => {
  for (const answer of [
    { status: 404, body: { code: "PGRST202" } },
    { status: 503, body: {} },
    { throws: true },
    { status: 200, body: { unexpected: true } },
  ] satisfies Answer[]) {
    stubPrecheck(answer);
    const { submitCount } = fillAndSubmit("Anyname");
    await waitFor(() => assert.equal(submitCount(), 2));
    assert.equal(screen.queryByTestId("signup-username-note"), null);
    cleanup();
  }
});
