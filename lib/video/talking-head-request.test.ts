import assert from "node:assert/strict";
import test from "node:test";
import { generationModelById, modelFitsMode } from "./models";
import {
  cropForFormat,
  MOTION_PROMPT_LIMIT,
  normalizeStillBrief,
  stillBriefRequest,
  talkingHeadBody,
  talkingHeadMotion,
  ugcStillPrompt,
} from "./talking-head-request";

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

test("the vision model is told which pictures are already known, and to name pictures in the direction", () => {
  const request = stillBriefRequest({ own: 2, pictures: 1, hasProduct: true }, "In a recording room, just like in the image.");
  assert.match(request, /^These 4 pictures, in order,/);
  assert.match(request, /Pictures 1 to 2 are known to show that character\./);
  assert.match(request, /Picture 4 is known to be a product to show\./);
  assert.match(request, /The person's direction for the video: "In a recording room, just like in the image\."/);
  assert.match(request, /Name every picture it relies on as "picture N"/);
  assert.match(request, /Leave out anything about camera moves, zooms, cuts/);
  for (const role of ["character", "place", "thing", "outfit", "pose", "other"]) assert.match(request, new RegExp(`- ${role}:`));
  assert.match(stillBriefRequest({ own: 1, pictures: 1, hasProduct: false }, ""), /Picture 1 is known to show that character\.\nThe person gave no direction\./);
});

test("the vision model's answer is made into one entry per picture, and what is known wins", () => {
  const counts = { own: 1, pictures: 2, hasProduct: true };
  const brief = normalizeStillBrief(
    {
      pictures: [
        // It may not relabel the character's own picture or the product, and may skip or invent pictures.
        { picture: 1, role: "place", shows: "A man at a desk." },
        { picture: 2, role: "place", shows: "  A studio with\n blue-lit bookshelves  " },
        { picture: 4, role: "outfit", shows: "A serum bottle" },
        { picture: 9, role: "thing", shows: "Not a picture that was sent" },
      ],
      direction: "  In the studio from picture 2,   at the desk.  ",
    },
    counts,
    "In a recording room, just like in the image. Have some youtube zoom ins and outs.",
  );
  assert.deepEqual(brief.pictures, [
    { picture: 1, role: "character", shows: "A man at a desk." },
    { picture: 2, role: "place", shows: "A studio with blue-lit bookshelves" },
    { picture: 3, role: "other", shows: "" },
    { picture: 4, role: "thing", shows: "A serum bottle" },
  ]);
  assert.equal(brief.direction, "In the studio from picture 2, at the desk.");
  // A useless answer still gives a brief to draw from, with the person's own words.
  const empty = normalizeStillBrief(null, { own: 1, pictures: 1, hasProduct: false }, " On a beach. ");
  assert.deepEqual(empty.pictures.map((item) => item.role), ["character", "other"]);
  assert.equal(empty.direction, "On a beach.");
  assert.equal(normalizeStillBrief({ pictures: [{ picture: 2, role: "wallpaper" }] }, { own: 1, pictures: 1, hasProduct: false }, "").pictures[1].role, "other");
});

test("with a brief, each picture is introduced by what it is for and the direction names them", () => {
  // The real request, as the vision model is expected to read it.
  const prompt = ugcStillPrompt({
    hasProduct: false,
    direction: "In a recording room, just like in the image. Have some youtube zoom ins and outs.",
    brief: {
      pictures: [
        { picture: 1, role: "character", shows: "A man in a black top." },
        { picture: 2, role: "place", shows: "A studio with blue-lit bookshelves" },
      ],
      direction: "The character sits in the studio from picture 2, facing the camera.",
    },
  });
  assert.match(prompt, /^Picture 1 shows the character\. Keep how they look, and the same art style\. Make one single picture/);
  assert.match(
    prompt,
    /Picture 2 is the place: A studio with blue-lit bookshelves\. Put the character there, in place of the background of their own pictures\. Anyone who appears in picture 2 is left out\./,
  );
  assert.match(prompt, /Direction for this frame: The character sits in the studio from picture 2, facing the camera\.$/);
  // The rewritten direction replaces the person's words, so the zooms never reach the image model.
  assert.doesNotMatch(prompt, /zoom ins and outs/);

  const full = ugcStillPrompt({
    hasProduct: true,
    brief: {
      pictures: [
        { picture: 1, role: "character", shows: "" },
        { picture: 2, role: "character", shows: "" },
        { picture: 3, role: "outfit", shows: "A red jacket." },
        { picture: 4, role: "pose", shows: "Leaning on a counter" },
        { picture: 5, role: "character", shows: "" },
        { picture: 6, role: "other", shows: "" },
        { picture: 7, role: "thing", shows: "A serum bottle" },
      ],
      direction: "",
    },
  });
  assert.match(full, /^Pictures 1, 2 and 5 show the character, the same one each time\./);
  assert.match(full, /Picture 3 is what the character wears: A red jacket\./);
  assert.match(full, /Picture 4 shows how the character is posed and framed: Leaning on a counter\./);
  assert.match(full, /Picture 6 goes with the direction:/);
  assert.match(full, /Picture 7 is a thing to show: A serum bottle\. Keep its exact shape, colors, and label\.$/);
  assert.doesNotMatch(full, /Direction for this frame/);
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
