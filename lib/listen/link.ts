import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Links that play one piece of audio in any browser, with no sign-in: a song take, or a sample of a
 * designed voice. Agents hand them to the person. The files stay private in storage. The link itself is
 * the permission, so it names one file, can't be changed to name another, and stops working after a day.
 */
export const LISTEN_LINK_HOURS = 24;

export type ListenKind = "song" | "voice";

export interface ListenItem {
  kind: ListenKind;
  id: string;
}

const CODE: Record<ListenKind, string> = { song: "s", voice: "v" };
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const secret = () => {
  const value = process.env.AUTH_SECRET?.trim();
  if (!value) throw new Error("AUTH_SECRET is not set.");
  return value;
};

/** The "listen:" prefix keeps these apart from every other token signed with the same secret. */
const signatureOf = (body: string) => createHmac("sha256", secret()).update(`listen:${body}`).digest("base64url");

export const signListenToken = (item: ListenItem, now = Date.now()) => {
  const expires = Math.floor(now / 1000) + LISTEN_LINK_HOURS * 60 * 60;
  const body = `${CODE[item.kind]}.${item.id}.${expires.toString(36)}`;
  return `${body}.${signatureOf(body)}`;
};

/** The audio a link plays, or null when it was changed or has expired. */
export const readListenToken = (token: string, now = Date.now()): ListenItem | null => {
  const [code, id, expires, signature, ...rest] = token.split(".");
  if (!code || !id || !expires || !signature || rest.length > 0) return null;
  const given = Buffer.from(signature);
  const expected = Buffer.from(signatureOf(`${code}.${id}.${expires}`));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  if (!(Number.parseInt(expires, 36) * 1000 > now)) return null;
  const kind = code === CODE.song ? "song" : code === CODE.voice ? "voice" : null;
  return kind && ID.test(id) ? { kind, id } : null;
};

/** Only make one for audio the person owns: whoever has the link can play it. */
export const listenUrl = (origin: string, item: ListenItem) => `${origin}/listen/${signListenToken(item)}`;
