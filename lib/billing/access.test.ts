import assert from "node:assert/strict";
import test from "node:test";
import { canCreate } from "./access";

test("only admin and partner accounts may create", () => {
  const before = process.env.ADMIN_EMAILS;
  process.env.ADMIN_EMAILS = "owner@example.com";
  try {
    assert.equal(canCreate({ email: "owner@example.com", partnerId: null }), true);
    assert.equal(canCreate({ email: "Owner@Example.com", partnerId: null }), true);
    assert.equal(canCreate({ email: "someone@example.com", partnerId: null }), false);
    assert.equal(canCreate({ email: "user@partners.invalid", partnerId: "writestack" }), true);
    process.env.ADMIN_EMAILS = "";
    assert.equal(canCreate({ email: "owner@example.com", partnerId: null }), false);
  } finally {
    process.env.ADMIN_EMAILS = before;
  }
});
