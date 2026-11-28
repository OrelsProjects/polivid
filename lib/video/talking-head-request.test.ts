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
    "Picture 1 shows the character. Keep how they look, and the same art style. Make one single picture: one frame that shows the character once, looking at the viewer, as the first frame of a video where they talk. No collage, grid, split screen, panels, or repeated copies of the character.",
  );
  assert.doesNotMatch(bare, /person|face|hair|skin|photo|realistic|cartoon/i);
  assert.match(ugcStillPrompt({ hasProduct: false, direction: "On a beach at sunset." }), /On a beach at sunset\.$/);
});

test("a UGC still names every picture by its place in the list the image model gets", () => {
  // One picture of the character, one with the direction.
  const one = ugcStillPrompt({ characterPictures: 1, pictures: 1, hasProduct: false, direction: "Holding the bottle in a kitchen." });
  assert.match(one, /^Picture 1 shows the character\./);
  assert.match(one, /Picture 2 goes with the direction: it shows something to use/);
  assert.match(one, /Use it the way the direction says\./);
  assert.match(one, /Holding the bottle in a kitchen\.$/);
  // Several angles of the character, several direction pictures, and a product, counted in order.
  const all = ugcStillPrompt({ characterPictures: 3, pictures: 2, hasProduct: true, direction: "At a desk." });
  assert.match(all, /^Pictures 1 to 3 show the character, the same one each time\./);
  assert.match(all, /Pictures 4 to 5 go with the direction: each shows something to use/);
  assert.match(all, /Picture 6 is a product: include it, keeping its exact shape, colors, and label\./);
  // A product with nothing else is picture 2.
  assert.match(ugcStillPrompt({ hasProduct: true }), /Picture 2 is a product/);
  // With nothing written, the pictures are still used.
  assert.match(ugcStillPrompt({ pictures: 3, hasProduct: false }), /Pictures 2 to 4 go with the direction.*With no direction about it, show what it shows with the character\./);
});

test("a place taken from a picture replaces the character's own background, without the person in it", () => {
  // The real request: the character's own picture, plus another presenter's room to use as the background.
  const prompt = ugcStillPrompt({
    characterPictures: 1,
    pictures: 1,
    hasProduct: false,
    direction: "In a recording room, just like in the image. Have some youtube zoom ins and outs.",
  });
  assert.match(prompt, /put the character in that place, in place of the background of picture 1\./);
  assert.match(prompt, /Anyone else who appears in that picture is left out: only the character is in the frame\./);
  assert.match(ugcStillPrompt({ characterPictures: 2, pictures: 2, hasProduct: false, direction: "x" }), /in place of the background of their own pictures\..*in those pictures is left out/);
});

test("a UGC still is one frame, even when the direction asks for zooms and cuts", () => {
  // The same request came back as a four-panel collage of zoom levels.
  const prompt = ugcStillPrompt({
    pictures: 1,
    hasProduct: false,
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
