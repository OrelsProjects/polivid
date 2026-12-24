import assert from "node:assert/strict";
import test from "node:test";
import { LISTEN_LINK_HOURS, listenUrl, readListenToken, signListenToken } from "./link";

process.env.AUTH_SECRET ??= "test-secret";

const ID = "3f2b8c1e-5d4a-4f6b-9a7c-1234567890ab";
const OTHER_ID = "3f2b8c1e-5d4a-4f6b-9a7c-1234567890ac";
const DAY = LISTEN_LINK_HOURS * 60 * 60 * 1000;

test("a listen link names the audio it was made for", () => {
  assert.deepEqual(readListenToken(signListenToken({ kind: "song", id: ID })), { kind: "song", id: ID });
  assert.deepEqual(readListenToken(signListenToken({ kind: "voice", id: ID })), { kind: "voice", id: ID });
  assert.match(listenUrl("https://polivid.ai", { kind: "song", id: ID }), /^https:\/\/polivid\.ai\/listen\/s\./);
});

test("a listen link stops working after a day", () => {
  const now = 1_798_000_000_000;
  const token = signListenToken({ kind: "song", id: ID }, now);
  assert.ok(readListenToken(token, now + DAY - 1000));
  assert.equal(readListenToken(token, now + DAY), null);
});

test("a changed listen link plays nothing", () => {
  const token = signListenToken({ kind: "song", id: ID });
  const [, id, expires, signature] = token.split(".");
  assert.equal(readListenToken(`s.${OTHER_ID}.${expires}.${signature}`), null);
  assert.equal(readListenToken(`v.${id}.${expires}.${signature}`), null);
  assert.equal(readListenToken(`s.${id}.zzzzzzz.${signature}`), null);
  for (const bad of ["", "s", "a.b.c.d", `${token}.x`, `${token}x`]) assert.equal(readListenToken(bad), null);
});
