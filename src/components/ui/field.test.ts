import assert from "node:assert/strict";
import test from "node:test";

import { Children, createElement as h, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { fieldAria } from "./field-aria.ts";

/**
 * These assert on rendered markup rather than on a returned object, because
 * the thing being fixed is an attribute that has to survive cloning and land
 * on the real DOM node. Checking the helper's return value alone would pass
 * while the attribute never reached the input.
 */
const wire = (
  props: { htmlFor?: string; error?: string; hint?: string },
  ...children: ReactNode[]
) =>
  // Children.toArray keys the list; without it React warns, which is an
  // artifact of rendering the control array bare here, not of <Field>.
  renderToStaticMarkup(
    h("div", null, ...Children.toArray(fieldAria({ ...props, children }).control as ReactNode)),
  );

test("an error is pointed at from the control", () => {
  const html = wire({ htmlFor: "fullName", error: "Enter their full name." }, h("input", { id: "fullName" }));

  assert.match(html, /aria-describedby="fullName-error"/);
  assert.match(html, /aria-invalid="true"/);
});

test("with no error the hint is what describes the control", () => {
  const html = wire({ htmlFor: "phone", hint: "Optional." }, h("input", { id: "phone" }));

  assert.match(html, /aria-describedby="phone-hint"/);
  assert.doesNotMatch(html, /aria-invalid/);
});

test("the error displaces the hint, so the reason is read instead of the advice", () => {
  const html = wire(
    { htmlFor: "phone", hint: "Optional.", error: "That number is already on your list." },
    h("input", { id: "phone" }),
  );

  assert.match(html, /aria-describedby="phone-error"/);
  assert.doesNotMatch(html, /phone-hint/);
});

test("a field with neither gets no aria-describedby at all", () => {
  const html = wire({ htmlFor: "fullName" }, h("input", { id: "fullName" }));

  assert.doesNotMatch(html, /aria-describedby/);
  assert.doesNotMatch(html, /aria-invalid/);
});

test("a control wrapped in a layout div is still wired, and the div is not", () => {
  const html = wire(
    { htmlFor: "manualCode", error: "No such code." },
    h("div", { className: "flex gap-2" }, h("input", { id: "manualCode" }), h("button", null, "Go")),
  );

  // The input carries it...
  assert.match(html, /<input[^>]*id="manualCode"[^>]*aria-describedby="manualCode-error"/);
  // ...and the wrapper does not, because aria-invalid on a <div> is invalid ARIA.
  assert.doesNotMatch(html, /<div class="flex gap-2"[^>]*aria-/);
});

test("a control that sets its own aria-invalid keeps it", () => {
  const html = wire(
    { htmlFor: "newPassword", error: "Too short." },
    h("input", { id: "newPassword", "aria-invalid": false }),
  );

  assert.doesNotMatch(html, /aria-invalid="true"/);
  // The describedby is still added — the caller only opted out of the flag.
  assert.match(html, /aria-describedby="newPassword-error"/);
});

test("a control's own aria-describedby is merged, never clobbered", () => {
  const html = wire(
    { htmlFor: "code", error: "Wrong code." },
    h("input", { id: "code", "aria-describedby": "code-extra" }),
  );

  assert.match(html, /aria-describedby="code-extra code-error"/);
});

test("no htmlFor means no guessing: nothing is wired", () => {
  const html = wire({ error: "Nope." }, h("input", { id: "whatever" }));

  assert.doesNotMatch(html, /aria-describedby/);
  assert.doesNotMatch(html, /aria-invalid/);
});

test("ids are derived from htmlFor so the paragraphs can match them", () => {
  const { errorId, hintId } = fieldAria({ htmlFor: "slotId", children: null });

  assert.equal(errorId, "slotId-error");
  assert.equal(hintId, "slotId-hint");
  assert.deepEqual(fieldAria({ children: null }), { control: null, errorId: undefined, hintId: undefined });
});

test("odd children render without throwing", () => {
  assert.doesNotThrow(() => wire({ htmlFor: "x", error: "E" }, "just a string", null, undefined));
  assert.doesNotThrow(() => wire({ htmlFor: "x" }, h("input", { id: "a" }), h("input", { id: "b" })));
});

test("a control nowhere in the tree leaves the markup untouched", () => {
  const html = wire({ htmlFor: "missing", error: "E" }, h("div", null, h("input", { id: "other" })));

  assert.doesNotMatch(html, /aria-describedby/);
  assert.doesNotMatch(html, /aria-invalid/);
});
