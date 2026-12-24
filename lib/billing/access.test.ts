import assert from "node:assert/strict";
import test from "node:test";
import { isAdminEmail } from "@/lib/auth/view-as";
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

test("an email in CREATOR_EMAILS may create but is not an admin", () => {
  const before = { admin: process.env.ADMIN_EMAILS, creator: process.env.CREATOR_EMAILS };
  process.env.ADMIN_EMAILS = "owner@example.com";
  process.env.CREATOR_EMAILS = " Friend@Example.com, ,second@example.com";
  try {
    assert.equal(canCreate({ email: "friend@example.com", partnerId: null }), true);
    assert.equal(canCreate({ email: "SECOND@example.com", partnerId: null }), true);
    assert.equal(canCreate({ email: "someone@example.com", partnerId: null }), false);
    assert.equal(canCreate({ email: "", partnerId: null }), false);
    assert.equal(isAdminEmail("friend@example.com"), false);
    process.env.CREATOR_EMAILS = "";
    assert.equal(canCreate({ email: "friend@example.com", partnerId: null }), false);
  } finally {
    process.env.ADMIN_EMAILS = before.admin ?? "";
    process.env.CREATOR_EMAILS = before.creator ?? "";
  }
});
