import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RiseIn } from "@/components/ui/RiseIn";
import { CountUpNumber } from "@/components/ui/CountUpNumber";

test("a RiseIn row renders a list item that starts low and transparent", () => {
  const html = renderToStaticMarkup(createElement(RiseIn, { index: 2, "data-row": "a" }, "Row"));
  assert.match(html, /^<li /);
  assert.match(html, /data-rise-in="true"/);
  assert.match(html, /data-row="a"/);
  assert.match(html, /opacity:0/);
  assert.match(html, /transform:translateY\(8px\)/);
});

test("CountUpNumber writes the final value, formatted, on the server (right without JavaScript)", () => {
  const html = renderToStaticMarkup(createElement(CountUpNumber, { value: 12450, format: (n: number) => n.toLocaleString("en-US") }));
  assert.match(html, />12,450</);
  assert.match(html, /data-count-up="12450"/);
  assert.match(renderToStaticMarkup(createElement(CountUpNumber, { value: 7 })), />7</);
});
