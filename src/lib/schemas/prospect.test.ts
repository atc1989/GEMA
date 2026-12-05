import assert from "node:assert/strict";
import test from "node:test";

import { addSuspectSchema, normalizePhMobile } from "./prospect.ts";

test("PH mobile numbers reach the database in one shape", () => {
  assert.equal(normalizePhMobile("09171234567"), "+639171234567");
  assert.equal(normalizePhMobile("9171234567"), "+639171234567");
  assert.equal(normalizePhMobile("639171234567"), "+639171234567");
  assert.equal(normalizePhMobile("+639171234567"), "+639171234567");
  assert.equal(normalizePhMobile("0917 123 4567"), "+639171234567");
  assert.equal(normalizePhMobile("(0917) 123-4567"), "+639171234567");
});

test("a number that is not a PH mobile keeps its own digits", () => {
  assert.equal(normalizePhMobile("+14155552671"), "+14155552671");
});

test("one person typed two ways normalizes to one number, so the dedup index can see them", () => {
  assert.equal(normalizePhMobile("0917 123 4567"), normalizePhMobile("+639171234567"));
});

test("a suspect needs a name and the attestation", () => {
  const parsed = addSuspectSchema.safeParse({
    fullName: "Juan Dela Cruz",
    phone: "09171234567",
    consentAttested: true,
  });

  assert.equal(parsed.success, true);
  assert.equal(parsed.data?.fullName, "Juan Dela Cruz");
  assert.equal(parsed.data?.phone, "+639171234567");
});

test("an unticked attestation is refused, because consent is not something they fail to undo", () => {
  const parsed = addSuspectSchema.safeParse({
    fullName: "Juan Dela Cruz",
    phone: "09171234567",
    consentAttested: false,
  });

  assert.equal(parsed.success, false);
});

test("phone is optional, so a name-only suspect is accepted and stores no number", () => {
  const parsed = addSuspectSchema.safeParse({
    fullName: "Juan Dela Cruz",
    phone: "",
    consentAttested: true,
  });

  assert.equal(parsed.success, true);
  assert.equal(parsed.data?.phone, undefined);
});

test("a half-typed number is refused rather than stored as a stub", () => {
  const parsed = addSuspectSchema.safeParse({
    fullName: "Juan Dela Cruz",
    phone: "0917",
    consentAttested: true,
  });

  assert.equal(parsed.success, false);
});

test("a name of one character is refused", () => {
  const parsed = addSuspectSchema.safeParse({
    fullName: "J",
    phone: "",
    consentAttested: true,
  });

  assert.equal(parsed.success, false);
});
