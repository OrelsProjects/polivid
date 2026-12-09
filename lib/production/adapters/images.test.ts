import assert from "node:assert/strict";
import test from "node:test";
import { bytesFromImage, createImageAdapter, imageRequestBody } from "./images";

test("reference pictures are sent as image-to-image inputs", () => {
  const body = imageRequestBody({
    modelId: "openai/gpt-image-2.5-sunburst",
    prompt: "Maya at the table.",
    format: "9:16",
    refs: [
      { role: "subject_ref", mime: "image/png", bytes: Uint8Array.from([1, 2, 3]) },
      { role: "style_ref", url: "data:image/jpeg;base64,AAAA" },
      { role: "first_frame", url: "data:image/png;base64,BBBB" },
    ],
  });
  assert.equal(body.aspect_ratio, "9:16");
  assert.equal(body.input_references?.length, 2);
  assert.equal(
    body.input_references?.some((ref) => ref.image_url.url.includes("BBBB")),
    false,
  );
  assert.equal(body.input_references?.[0]?.type, "image_url");
  assert.match(body.input_references?.[0]?.image_url.url ?? "", /^data:image\/png;base64,/);
  assert.equal(body.input_references?.[1]?.image_url.url, "data:image/jpeg;base64,AAAA");
});

test("plain prompts send no reference field", () => {
  const body = imageRequestBody({ modelId: "openai/gpt-image-2.5-flare", prompt: "A door." });
  assert.equal("input_references" in body, false);
  assert.equal(body.aspect_ratio, "9:16");
});

test("Seedream gets a resolution and at most its own number of references", () => {
  const refs = Array.from({ length: 12 }, (_, index) => ({ role: "subject_ref" as const, url: `data:image/png;base64,R${index}` }));
  const body = imageRequestBody({ modelId: "bytedance-seed/seedream-5-5", prompt: "Maya.", format: "9:16", refs });
  assert.equal(body.resolution, "2K");
  assert.equal(body.aspect_ratio, "9:16");
  assert.equal(body.input_references?.length, 10);
  const lite = imageRequestBody({ modelId: "bytedance-seed/seedream-5-0-lite", prompt: "Maya.", refs });
  assert.equal(lite.input_references?.length, 12);
});

test("other image models send no resolution", () => {
  const body = imageRequestBody({ modelId: "openai/gpt-image-2.5-sunburst", prompt: "A door." });
  assert.equal("resolution" in body, false);
});

test("the provider's picture is kept byte for byte, in its own file type", async () => {
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0xff, 0xd9]);
  const b64 = Buffer.from(jpeg).toString("base64");
  const plain = await bytesFromImage({ b64_json: b64, media_type: "image/jpeg" });
  assert.equal(plain.mime, "image/jpeg");
  assert.deepEqual(new Uint8Array(plain.bytes), jpeg);
  const dataUrl = await bytesFromImage({ b64_json: `data:image/jpeg;base64,${b64}` });
  assert.equal(dataUrl.mime, "image/jpeg");
  assert.deepEqual(new Uint8Array(dataUrl.bytes), jpeg);
});

test("a Seedream answer comes back from the adapter unmodified", async (t) => {
  const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
  const sent: unknown[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: { body: string }) => {
    sent.push(JSON.parse(init.body));
    return new Response(
      JSON.stringify({ data: [{ b64_json: Buffer.from(png).toString("base64"), media_type: "image/png" }], usage: { cost: 0.035 } }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  });
  const previous = process.env.OPENROUTER_API_KEY;
  process.env.OPENROUTER_API_KEY = "test";
  try {
    const job = await createImageAdapter().submit(
      { modelId: "bytedance-seed/seedream-5-5", prompt: "Maya.", format: "9:16", refs: [] },
      "key-1",
    );
    assert.equal(job.status, "completed");
    assert.deepEqual(new Uint8Array(job.outputs[0]!.bytes!), png);
    assert.equal(job.outputs[0]!.mime, "image/png");
    assert.equal((sent[0] as { model: string }).model, "bytedance-seed/seedream-5-5");
  } finally {
    process.env.OPENROUTER_API_KEY = previous;
  }
});
