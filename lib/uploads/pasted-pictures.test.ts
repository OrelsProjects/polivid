import assert from "node:assert/strict";
import test from "node:test";
import { pastedPictures, PASTE_SCOPE_SELECTOR, type ClipboardLike } from "./pasted-pictures";

type Fake = { type: string; name: string };
const file = (type: string, name = "image.png"): Fake => ({ type, name });

const clipboard = (input: { files?: Fake[]; items?: Fake[]; plain?: string; html?: string }): ClipboardLike<Fake> => ({
  files: input.files ?? [],
  items: (input.items ?? []).map((item) => ({ kind: "file", type: item.type, getAsFile: () => item })),
  getData: (format) => (format === "text/plain" ? (input.plain ?? "") : format === "text/html" ? (input.html ?? "") : ""),
});

test("a pasted screenshot is a picture to upload", () => {
  const shot = file("image/png");
  assert.deepEqual(pastedPictures(clipboard({ files: [shot] })), { files: [shot], unsupported: false });
  // Some browsers list a pasted picture only as an item.
  assert.deepEqual(pastedPictures(clipboard({ items: [shot] })).files, [shot]);
});

test("plain text, and nothing at all, are left to paste as usual", () => {
  assert.deepEqual(pastedPictures(clipboard({ plain: "Hello there" })), { files: [], unsupported: false });
  assert.deepEqual(pastedPictures(clipboard({})), { files: [], unsupported: false });
  assert.deepEqual(pastedPictures(null), { files: [], unsupported: false });
});

test("a picture copied from a web page, and a file copied from a folder, are pictures", () => {
  const web = file("image/png");
  assert.deepEqual(pastedPictures(clipboard({ files: [web], html: '<img src="https://example.com/a.png">' })).files, [web]);
  const fromFolder = file("image/jpeg", "product.jpg");
  assert.deepEqual(pastedPictures(clipboard({ files: [fromFolder], plain: "product.jpg" })).files, [fromFolder]);
});

test("text copied from a document stays text, even though it carries a picture of itself", () => {
  const snapshot = file("image/png");
  const pasted = pastedPictures(clipboard({ files: [snapshot], plain: "Q1\t120", html: "<table><tr><td>Q1</td><td>120</td></tr></table>" }));
  assert.deepEqual(pasted, { files: [], unsupported: false });
});

test("only picture types the upload takes are kept, in order, and other files are ignored", () => {
  const png = file("image/png", "a.png");
  const webp = file("image/webp", "b.webp");
  const pasted = pastedPictures(clipboard({ files: [png, file("application/pdf", "c.pdf"), webp] }));
  assert.deepEqual(pasted, { files: [png, webp], unsupported: false });
  assert.deepEqual(pastedPictures(clipboard({ files: [file("application/pdf", "c.pdf")] })), { files: [], unsupported: false });
});

test("a picture of a type that can't be uploaded is reported, not dropped silently", () => {
  assert.deepEqual(pastedPictures(clipboard({ files: [file("image/gif", "a.gif")] })), { files: [], unsupported: true });
  assert.deepEqual(pastedPictures(clipboard({ files: [file("image/tiff"), file("image/png")] })).unsupported, false);
});

test("a form is a paste scope without being marked", () => {
  assert.equal(PASTE_SCOPE_SELECTOR, "form, [data-paste-scope]");
});
