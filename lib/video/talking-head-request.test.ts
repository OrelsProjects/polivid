import assert from "node:assert/strict";
import test from "node:test";
import { generationModelById, modelFitsMode } from "./models";
import { cropForFormat, MOTION_PROMPT_LIMIT, talkingHeadBody, talkingHeadMotion, ugcStillPrompt } from "./talking-head-request";

test("Avatar 6 is sent only the fields OpenRouter lists, with the picture and voice as references", () => {
  const body = talkingHeadBody({
    model: "heygen/heygen-avatar-6",
    prompt: "Talks to camera.",
    resolution: "1080p",
    imageUrl: "data:image/jpeg;base64,AAAA",
    audioUrl: "https://example.com/speech.mp3",
  });
  assert.deepEqual(Object.keys(body).sort(), ["input_references", "model", "prompt", "resolution"]);
  assert.deepEqual(body.input_references, [
    { type: "image_url", image_url: { url: "data:image/jpeg;base64,AAAA" } },
    { type: "audio_url", audio_url: { url: "https://example.com/speech.mp3" } },
  ]);
});

test("the motion prompt is only what the person wrote", () => {
  assert.equal(talkingHeadMotion("Walks through a kitchen, pointing at the stove."), "Walks through a kitchen, pointing at the stove.");
  assert.equal(talkingHeadMotion("x".repeat(5000)).length, MOTION_PROMPT_LIMIT);
  // Avatar 6 needs a prompt. With nothing written it is only told to speak, with no props or style added.
  assert.equal(talkingHeadMotion(""), "The person speaks to the camera.");
  assert.equal(talkingHeadMotion(undefined), "The person speaks to the camera.");
});

test("a UGC still adds nothing the person didn't give", () => {
  const bare = ugcStillPrompt({ hasProduct: false });
  assert.doesNotMatch(bare, /product|selfie|room|setting|hold/i);
  // Neutral about what the character is: a cartoon stays a cartoon, and no style is added.
  assert.equal(
    bare,
    "The character is the one in the subject reference pictures. Keep the same look and art style. Make one single picture: one frame that shows the character once, looking at the viewer, as the first frame of a video where they talk. No collage, grid, split screen, panels, or repeated copies of the character.",
  );
  assert.doesNotMatch(bare, /person|face|hair|skin|photo|realistic|cartoon/i);
  assert.match(ugcStillPrompt({ hasProduct: true }), /product from the last reference picture/);
  assert.match(ugcStillPrompt({ hasProduct: false, direction: "On a beach at sunset." }), /On a beach at sunset\.$/);
});

test("a UGC still shows the pictures given with the direction, the way the direction says", () => {
  const one = ugcStillPrompt({ hasProduct: false, pictures: 1, direction: "Holding the bottle in a kitchen." });
  assert.match(one, /The next reference picture goes with the direction\. Keep the exact shape, colors, and label/);
  assert.match(one, /things to show in the one frame, not frames to copy/);
  assert.match(one, /Holding the bottle in a kitchen\.$/);
  // With nothing written, the pictures are still used.
  assert.match(ugcStillPrompt({ hasProduct: false, pictures: 3 }), /next 3 reference pictures go with the direction: show what is in them with the character/);
  // A product photo stays last, where the prompt says to find it.
  const both = ugcStillPrompt({ hasProduct: true, pictures: 2, direction: "At a desk." });
  assert.ok(both.indexOf("next 2 reference pictures") < both.indexOf("product from the last reference picture"));
});

test("a UGC still is one frame, even when the direction asks for zooms and cuts", () => {
  // The real request that came back as a four-panel collage of zoom levels.
  const prompt = ugcStillPrompt({
    hasProduct: false,
    pictures: 1,
    direction: "In a recording room, just like in the image. Have some youtube zoom ins and outs.",
  });
  assert.match(prompt, /Make one single picture: one frame that shows the character once/);
  assert.match(prompt, /No collage, grid, split screen, panels, or repeated copies of the character\./);
  // The direction is still passed in full, after being told which parts of it are not for the picture.
  assert.match(prompt, /leave out anything in it about camera moves, zooms, cuts, or editing[^:]*\): In a recording room, just like in the image\. Have some youtube zoom ins and outs\.$/);
  // Every UGC still gets the one-frame line, with or without a direction or pictures.
  for (const input of [{ hasProduct: false }, { hasProduct: true }, { hasProduct: false, pictures: 3 }]) {
    assert.match(ugcStillPrompt(input), /Make one single picture/);
  }
});

test("a picture is cropped to the video's shape, with even sides, keeping the top of a portrait", () => {
  assert.deepEqual(cropForFormat(1024, 1024, "9:16"), { width: 576, height: 1024, x: 224, y: 0 });
  assert.deepEqual(cropForFormat(1080, 1920, "1:1"), { width: 1080, height: 1080, x: 0, y: 280 });
  assert.deepEqual(cropForFormat(1920, 1080, "16:9"), { width: 1920, height: 1080, x: 0, y: 0 });
});

test("talking-head models film only avatar and UGC, and those modes film with nothing else", () => {
  const avatar = generationModelById("avatar-6");
  const wan = generationModelById("wan");
  assert.ok(avatar && wan);
  assert.equal(modelFitsMode(avatar, "avatar"), true);
  assert.equal(modelFitsMode(avatar, "ugc"), true);
  assert.equal(modelFitsMode(avatar, "prompt"), false);
  assert.equal(modelFitsMode(avatar, undefined), false);
  assert.equal(modelFitsMode(wan, "avatar"), false);
  assert.equal(modelFitsMode(wan, "shorts"), true);
});
