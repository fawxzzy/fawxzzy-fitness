import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

test("Create account says the password rule before the person types, tied to the field", () => {
  const source = read("./SignupForm.tsx");
  assert.match(source, /PASSWORD_HINT = `\$\{NEW_PASSWORD_MINIMUM\}\+ characters`/);
  assert.match(source, /<p id=\{PASSWORD_HINT_ID\} className="fx-fld__hint">\{PASSWORD_HINT\}<\/p>/);
  assert.match(source, /aria-describedby=\{PASSWORD_HINT_ID\}/);
  // The hint is a quiet line, never red text: the rule violation itself still goes through the in-flow notice.
  assert.doesNotMatch(read("../../app/globals.css").match(/\.fx-fld__hint \{[^}]*\}/)?.[0] ?? "", /danger|red|error/i);
});

test("a disabled primary button reads as off (muted outline), not as a half-faded copy of the enabled one", () => {
  const css = read("../../app/globals.css");
  const disabled = css.match(/\.fx-dock:disabled:not\(\[data-busy="true"\]\) \{[^}]*\}/)?.[0] ?? "";
  assert.ok(disabled, "the disabled dock rule exists");
  assert.doesNotMatch(disabled, /opacity/, "no opacity fade over the green fill");
  assert.match(disabled, /background: rgb\(var\(--fx-text\) \/ 0\.07\)/);
  assert.match(disabled, /color: rgb\(var\(--fx-text\) \/ 0\.62\)/);
  // Enabled keeps the solid green fill.
  assert.match(css, /\.fx-dock \{[^}]*background: rgb\(var\(--fx-primary\)\);/);
});

// Zac 2026-12-24: block the sign-up until the player picks a proper name. The check runs in the browser BEFORE the server
// action posts, so the password stays in the form; the message sits on the name field (neutral, linked) and in the notice.
test("the sign-up form asks the name precheck before it posts and keeps the name message calm, linked and clearable", () => {
  const source = read("./SignupForm.tsx");
  assert.match(source, /import \{ precheckUsername, type UsernamePrecheckConfig \} from "@\/lib\/username-precheck"/);
  // The first submit is held; only the re-submit after a passed check reaches the action.
  assert.match(source, /if \(!nameAlreadyChecked\) \{\s*event\.preventDefault\(\);\s*void checkNameThenSubmit\(event\.currentTarget, nextUsername\);/);
  assert.match(source, /precheckPassedRef\.current = true;\s*form\.requestSubmit\(\);/);
  // The check runs before the remembered-login write of a real submit.
  assert.ok(source.indexOf("void checkNameThenSubmit(event.currentTarget") < source.indexOf("stashRememberedLoginBeforeSignup();"));
  // A refusal: marker, notice by reason, focus back on the name; the password is never touched.
  assert.match(source, /setNotice\(authNotice\(signupNameReasonNoticeId\(result\.reason\)\)\);\s*setNameFocusTick\(\(tick\) => tick \+ 1\);/);
  // Focus lands after the notice's own scroll, so the name and its note stay on screen on a 320x568 phone.
  assert.match(source, /input\.focus\(\{ preventScroll: true \}\);[\s\S]*requestAnimationFrame[\s\S]*input\.scrollIntoView\(\{ block: "start" \}\)/);
  assert.doesNotMatch(source, /setPassword\(""\)/);
  // The name field carries its own message: a describedby link, aria-invalid, cleared when the name is edited.
  assert.match(source, /aria-describedby=\{usernameNote \? USERNAME_NOTE_ID : undefined\}/);
  assert.match(source, /<p id=\{USERNAME_NOTE_ID\} className="fx-fld__note"/);
  assert.match(source, /if \(invalidField === "username"\) \{\s*setInvalidField\(null\);/);
  // Never a generated-name fallback.
  assert.doesNotMatch(source, /suggest|generate|random.?name/i);
  // The name-rule notices mark the name field.
  for (const id of ["signup.nameblocked", "signup.namereserved", "signup.nameletter"]) {
    assert.ok(source.includes('"' + id + '": "username"'), id);
  }
});

test("the field note is neutral text: no red, no danger token (house rule: no red error text)", () => {
  const css = read("../../app/globals.css");
  const rule = css.match(/\.fx-fld__note \{[^}]*\}/)?.[0] ?? "";
  assert.ok(rule, "the .fx-fld__note rule exists");
  assert.doesNotMatch(rule, /danger|red|error/i);
  assert.match(rule, /color: rgb\(var\(--fx-text\)/);
});
