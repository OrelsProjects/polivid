# Tool catalog

Generated from `lib/tools`. Do not edit by hand. Run `npm run tools:docs` after changing a tool.

Each entry is what the Coach is told, plus the inputs and an example. Legacy tools are omitted.

Over MCP every tool outside Projects also takes `project`: the id or exact name of the project to work in. Left out, it is the main workspace.

## Make

### make_prompt_video

**Prompt to Video.** Generate a unique clip directly from a text prompt.

Spends credits. Long-running. Needs approval at 200 credits or more.

Use when:
- They want a filmed clip from a description, with no upload required.
- Optional reference pictures can lock a person or a look. Copy attached picture keys into referenceKeys.
- A character with a voice is added after filming as its own Voiceover clip. The footage itself has no voiceover. Pass characterId.
- Write the video prompt as numbered beats, one action each, in order. Do not describe later beats inside an earlier one.
- Pass vo as the brief's spoken lines, one beat per line. Pass none when the brief has no voiceover.
- When a brief lists frames:, pass those keys as referenceKeys in the same order.
- To control the shots yourself, pass cuts (seconds and camera per shot, from make_storyboard scenes). Otherwise clips sets only the shot count.

Don't use when:
- They pasted a script to be spoken. Use make_voiceover_video.
- They pasted lyrics. Use make_lyrics_video.
- They want a multi-scene film with dialogue control. Use start_production.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| smoothTransitions | no | Smooth transitions between clips: each clip starts on the last frame of the one before and moves on from it, with no cut. Defaults to on. Turn it off only when the person wants hard cuts between scenes. |
| prompt | yes | What to film. Numbered beats, one action each, in order. |
| format | yes | Frame. 9:16 for Reels, TikTok, and Shorts. 1:1 for feeds. 16:9 for YouTube. |
| length | yes | Length in seconds, from 2 to 90. |
| tier | no | Quality: low, pro, or ultra. Defaults to pro when omitted. |
| model | no | Footage model id from list_models. Overrides the model the tier would pick. Check its clip lengths, reference-picture support, and price in list_models first. |
| presetId | no | Visual preset id from list_presets or suggest_preset. auto lets the model pick. |
| visualDirection | no | Look and shot notes, at most 600 characters. |
| showText | no | Whether on-screen text and titles are allowed. Defaults to yes. |
| template | no | Template slug from list_templates, for this same mode. Recorded on the video; it does not change other settings. |
| clips | no | How many clips (shots) to film, 1 to 12. Omit to let the planner use the fewest the model needs. |
| cuts | no | Your own shot list, in order. Sets the number of shots and each one's length and camera, and skips the automatic planner. The seconds should add up to length. |
| brief | no | How to read the prompt. Only used together with cuts. |
| attachmentRoles | no | What each reference picture is: subject, person, product, location, storyboard, framing. Only used together with cuts. |
| characterId | no | Character id from list_characters: off, studio, or a saved character that has a picture. |
| voiceId | no | Premade voice id from list_voices. It speaks in place of the character's own voice. With no character, it narrates. Omit for the character's own voice. |
| characterLookId | no | Look id from get_character. Uses that look's pictures and wardrobe. Omit for the character's default pictures. |
| useCharacterClip | no | true also sends one of the character's clips to models that take video (Wan, Seedance, Hailuo). Other models ignore it. |
| referenceKeys | no | Upload keys for reference pictures of a person or a look. Copy keys from an attached-pictures note. |
| vo | no | Spoken lines, one beat per line. Pass none when the brief has no voiceover. |

Examples:

> A 15 second vertical clip of a cat on a roof at dusk.

```json
{"prompt":"A cat steps onto a tiled roof at dusk","format":"9:16","length":15,"tier":"pro"}
```

### make_voiceover_video

**Voiceover Video.** Turn a script or a link into a spoken video with an AI voice.

Spends credits. Long-running. Needs approval at 200 credits or more.

Use when:
- They have a script, or a link's worth of words, that should be spoken over footage.
- Aim for 150–170 spoken words per minute. Pass characterId when a saved character or the studio narrator should speak.
- Pass media stills for drawn, slowly moving pictures at a fraction of the cost of filming. Pass media loop to read the words over a looping background, the cheapest option. Both need a voice.
- Pass verbatim true when they want their words read exactly as written. The length then follows the script.
- In a verbatim script, text in [brackets] is never read. With media stills, each line is one picture and a bracket note says what it shows. [pause 1s] holds a silence with stills and loop.
- A prompt that is only a link is read and turned into the script.

Don't use when:
- The words are lyrics for a music video. Use make_lyrics_video.
- A photo of a person should say the lines to camera. Use make_avatar_video.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| smoothTransitions | no | Smooth transitions between clips: each clip starts on the last frame of the one before and moves on from it, with no cut. Defaults to on. Turn it off only when the person wants hard cuts between scenes. |
| prompt | yes | The script to speak, or the article text to turn into narration. |
| format | yes | Frame. 9:16 for Reels, TikTok, and Shorts. 1:1 for feeds. 16:9 for YouTube. |
| length | yes | Length in seconds, from 2 to 90. |
| tier | no | Quality: low, pro, or ultra. Defaults to pro when omitted. |
| model | no | Footage model id from list_models. Overrides the model the tier would pick. Check its clip lengths, reference-picture support, and price in list_models first. |
| presetId | no | Visual preset id from list_presets or suggest_preset. auto lets the model pick. |
| visualDirection | no | Look and shot notes, at most 600 characters. |
| showText | no | Whether on-screen text and titles are allowed. Defaults to yes. |
| template | no | Template slug from list_templates, for this same mode. Recorded on the video; it does not change other settings. |
| characterId | no | Character id from list_characters: off, studio, or a saved character that has a picture. |
| voiceId | no | Premade voice id from list_voices. It speaks in place of the character's own voice. With no character, it narrates. Omit for the character's own voice. |
| characterLookId | no | Look id from get_character. Uses that look's pictures and wardrobe. Omit for the character's default pictures. |
| useCharacterClip | no | true also sends one of the character's clips to models that take video (Wan, Seedance, Hailuo). Other models ignore it. |
| media | no | What illustrates it: video films every scene, stills draws and animates pictures, loop plays a background clip. Defaults to video. |
| verbatim | no | Read the prompt word for word instead of rewriting it to fit the length. |
| backgroundId | no | Built-in background for media loop (list_backgrounds). Defaults to aurora. |
| backgroundKey | no | Their own uploaded video to loop behind the words, instead of backgroundId. Media loop only. |
| sourceUrl | no | The page the script came from, kept as a record on the video. |

### make_shorts_video

**Shorts / TikToks.** Your character says your script to camera, in the look you pick. Add a background if you want one.

Spends credits. Long-running. Needs approval at 200 credits or more.

Use when:
- They want a Short, TikTok, or Reel where their character says a script to camera.
- Pass the script word for word as prompt. The character's voice speaks it as written.
- Pass characterId. It must be a saved character with a picture, not off or the studio narrator.
- Pass presetId for the look. Pass one picture key in referenceKeys only when they gave a background picture.

Don't use when:
- No character should appear on screen. Use make_voiceover_video.
- They gave a photo of someone who is not a saved character. Use make_avatar_video.
- They want several scenes or dialogue. Use start_production.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| smoothTransitions | no | Smooth transitions between clips: each clip starts on the last frame of the one before and moves on from it, with no cut. Defaults to on. Turn it off only when the person wants hard cuts between scenes. |
| prompt | yes | The script, word for word. The character says exactly this. |
| format | yes | Frame. 9:16 for Reels, TikTok, and Shorts. 1:1 for feeds. 16:9 for YouTube. |
| length | yes | Length in seconds, from 2 to 90. |
| tier | no | Quality: low, pro, or ultra. Defaults to pro when omitted. |
| model | no | Footage model id from list_models. Overrides the model the tier would pick. Check its clip lengths, reference-picture support, and price in list_models first. |
| presetId | no | Visual preset id from list_presets or suggest_preset. auto lets the model pick. |
| visualDirection | no | Look and shot notes, at most 600 characters. |
| showText | no | Whether on-screen text and titles are allowed. Defaults to yes. |
| template | no | Template slug from list_templates, for this same mode. Recorded on the video; it does not change other settings. |
| characterId | no | Character id from list_characters: off, studio, or a saved character that has a picture. |
| voiceId | no | Premade voice id from list_voices. It speaks in place of the character's own voice. With no character, it narrates. Omit for the character's own voice. |
| characterLookId | no | Look id from get_character. Uses that look's pictures and wardrobe. Omit for the character's default pictures. |
| useCharacterClip | no | true also sends one of the character's clips to models that take video (Wan, Seedance, Hailuo). Other models ignore it. |
| referenceKeys | no | Optional. One picture key for the background. Leave it out to let the look decide the setting. |

Examples:

> Make a 20 second TikTok where Orel reads this script in a bright office.

```json
{"prompt":"Writing your Notes around you is costing you subscribers.","format":"9:16","length":20,"tier":"pro"}
```

### make_motion_graphics

**Motion Graphics.** Give it a script or a recording, and Claude designs animated graphics that land on every word.

Spends credits. Long-running. Needs approval at 200 credits or more.

Use when:
- They want charts, titles, or a designed motion-graphics piece rather than filmed footage.
- They have a script: graphicsFrom script. It is read word for word in characterId's voice, or voiceId's, and Claude Opus 5.6 designs graphics that land on the words.
- They have a recording of themselves: graphicsFrom recording, with its key as mediaKey. The graphics follow what they say.
- They only have an idea: graphicsFrom brief. On the ultra tier, every number must come from a source they gave you. Do not invent figures.

Don't use when:
- They want a filmed scene. Use make_prompt_video.
- They want to see a person or a character on screen. Only the voice is used here.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| graphicsFrom | no | script reads the prompt aloud and designs to that voice, recording designs to mediaKey, brief writes the video from an idea. A voice runs up to 120 seconds. Omit for recording when mediaKey is passed, else brief. |
| prompt | no | script: the exact words to say. [A note in brackets] says what to show there and is not read; [pause 1s] holds a silence. recording: optional notes on what to show. brief: the idea, with any figures to show, and on ultra where each number came from. |
| format | yes | Frame. 9:16 for Reels, TikTok, and Shorts. 1:1 for feeds. 16:9 for YouTube. |
| length | no | Seconds. Only for a brief. A script or a recording sets its own length. |
| tier | no | Quality: low, pro, or ultra. Defaults to pro when omitted. |
| presetId | no | Visual preset id from list_presets or suggest_preset. auto lets the model pick. |
| visualDirection | no | The person's directions for the whole video, at most 600 characters. With a script or a recording they can name colors, pace, transitions, and animations: words that slam or wave, things that drop, slide, zoom, spin or flip in, float, pulse or shake, and confetti, sparks, a flash or a screen shake on a line. Pass only what they asked for. For one moment in a script, use a [note in brackets]. |
| showText | no | Whether on-screen text and titles are allowed. Defaults to yes. |
| template | no | Template slug from list_templates, for this same mode. Recorded on the video; it does not change other settings. |
| characterId | no | Character id from list_characters: off, studio, or a saved character that has a picture. |
| voiceId | no | Premade voice id from list_voices. It speaks in place of the character's own voice. With no character, it narrates. Omit for the character's own voice. |
| mediaKey | no | recording: the audio or video upload whose voice the graphics follow. Omit to use the attached one. |

### make_music_video

**Music to Video.** Turn a song into a music video that follows the track.

Spends credits. Long-running. Needs approval at 200 credits or more.

Use when:
- They uploaded a song, or attached one in chat, and want visuals that follow the track.
- mediaKey is the audio upload. If you omit it, the attached audio file is used.

Don't use when:
- They only pasted lyrics and need a new song. Use compose_song, then make_lyrics_video.
- They want captions on a clip. Use add_captions.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| prompt | no | How the visuals should feel. Optional. The track drives the motion. |
| mediaKey | no | Audio upload key. Omit to use the attached audio file. |
| format | yes | Frame. 9:16 for Reels, TikTok, and Shorts. 1:1 for feeds. 16:9 for YouTube. |
| length | yes | Length in seconds, from 2 to 90. |
| tier | no | Quality: low, pro, or ultra. Defaults to pro when omitted. |
| model | no | Footage model id from list_models. Overrides the model the tier would pick. Check its clip lengths, reference-picture support, and price in list_models first. |
| presetId | no | Visual preset id from list_presets or suggest_preset. auto lets the model pick. |
| visualDirection | no | Look and shot notes, at most 600 characters. |
| showText | no | Whether on-screen text and titles are allowed. Defaults to yes. |
| template | no | Template slug from list_templates, for this same mode. Recorded on the video; it does not change other settings. |

### make_avatar_video

**Talking Avatar.** A photo or one of your characters says your script to camera, lip-synced to the voice.

Spends credits. Long-running. Needs approval at 200 credits or more.

Use when:
- A photo of a person, or a saved character, should say a script to camera with real lip sync.
- HeyGen Avatar 6 animates one picture to the voice track. The script is spoken word for word and sets the length.
- Pass characterId to use that character's picture and voice. Pass characterLookId for one of its looks.
- mediaKey is a photo to use instead of the character's picture. With a character, the photo speaks in the character's voice. With no character, the studio voice reads it.

Don't use when:
- Nobody is on camera. Use make_voiceover_video.
- The character should hold a product, like a creator's ad. Use make_ugc_video.
- The character has verified clips of the account owner and they want their own filmed footage to say it. Use make_twin_video.
- The photo should only guide a filmed scene. Use make_prompt_video with referenceKeys.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| prompt | yes | The words to say to camera, word for word. |
| mediaKey | no | Optional photo upload key. Omit to use the character's picture, or the attached picture. |
| characterId | no | Character id from list_characters: off, studio, or a saved character that has a picture. |
| voiceId | no | Premade voice id from list_voices. It speaks in place of the character's own voice. With no character, it narrates. Omit for the character's own voice. |
| characterLookId | no | Look id from get_character. Uses that look's pictures and wardrobe. Omit for the character's default pictures. |
| format | yes | Frame. 9:16 for Reels, TikTok, and Shorts. 1:1 for feeds. 16:9 for YouTube. |
| tier | no | Quality: low, pro, or ultra. Defaults to pro when omitted. |
| model | no | Footage model id from list_models. Overrides the model the tier would pick. Check its clip lengths, reference-picture support, and price in list_models first. |
| visualDirection | no | Look and shot notes, at most 600 characters. |

Examples:

> Have Orel say this to camera as a vertical video.

```json
{"prompt":"Three things I learned shipping every week for a year.","format":"9:16","tier":"pro"}
```

### make_twin_video

**Twin Video.** Your own filmed clips say a new script in your voice, lip-synced. Needs a clip of yourself, verified as you.

Spends credits. Long-running. Needs approval at 200 credits or more.

Use when:
- They want a video of themselves saying a new script, made from their own filmed clips, so it looks like them on camera rather than an animated photo.
- The character's clips are lip-synced by sync.so to the script in the character's own voice. The script is spoken word for word and sets the length, up to 60 seconds.
- Pass characterId. The character must be verified for Twin Video: at least one clip that passed the check, and the owner's on-camera statement matched to it. get_character shows twin.ready and, when it isn't, twin.blocker says what is missing.
- voiceId is a premade voice to use instead of the character's own, for this video only. Omit it to use the character's voice.
- format can be 9:16, 1:1 or 16:9 when the clips are large enough for it. Vertical clips make 9:16 and 1:1.
- Tiers: low is 720p, pro is 1080p, ultra is lipsync-2-pro at 1080p. Low and pro cost the same.
- The result is one continuous take of the speaker, so apply_layout_style accepts it like a Talking Avatar video.

Don't use when:
- The character has no verified clips of the account owner. Twin Video is only for the owner's own footage. Use make_avatar_video with the character's picture instead.
- They want a photo to speak. Use make_avatar_video.
- They want the character to act out a scene. Use make_skit_video.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| prompt | yes | The words to say to camera, word for word. |
| characterId | no | Character id from list_characters: off, studio, or a saved character that has a picture. |
| voiceId | no | Premade voice id from list_voices. It speaks in place of the character's own voice. With no character, it narrates. Omit for the character's own voice. |
| format | yes | Frame. 9:16 for Reels, TikTok, and Shorts. 1:1 for feeds. 16:9 for YouTube. |
| tier | no | Quality: low, pro, or ultra. Defaults to pro when omitted. |

Examples:

> Make a Twin Video of me saying this, vertical.

```json
{"prompt":"Three things I learned shipping every week for a year.","characterId":"8a3f2c1e-5b7d-4e9a-9c2b-1d4e6f8a0b3c","format":"9:16","tier":"pro"}
```

### make_ugc_video

**UGC.** Your character talks to camera like a creator, lip-synced to their voice. Add pictures of a product, a place or an outfit.

Spends credits. Long-running. Needs approval at 200 credits or more.

Use when:
- They want a UGC ad, testimonial, or product review where their character talks about a product to camera, like a creator's selfie video.
- First a still is made of the character, with the product photo when there is one, then HeyGen Avatar 6 lip-syncs it to the character's voice. The script is spoken word for word and sets the length.
- Pass characterId. It must be a saved character with a picture. Pass characterLookId for one of its looks.
- mediaKey is the product photo. It is optional. If you omit it, the attached picture is used when there is one.
- Pass the script as they wrote it. Nothing is added to the picture or the motion beyond what they ask for.
- visualDirection is how the picture and the motion should look: the place, what they hold, how they move. Pass only what they asked for.

Don't use when:
- There is no character, only a product. Use make_image_video for a product clip.
- They want a filmed ad with several scenes. Use start_production.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| prompt | yes | What the character says about the product, word for word. |
| mediaKey | no | Optional product photo upload key. Omit to use the attached picture. |
| characterId | no | Character id from list_characters: off, studio, or a saved character that has a picture. |
| voiceId | no | Premade voice id from list_voices. It speaks in place of the character's own voice. With no character, it narrates. Omit for the character's own voice. |
| characterLookId | no | Look id from get_character. Uses that look's pictures and wardrobe. Omit for the character's default pictures. |
| format | yes | Frame. 9:16 for Reels, TikTok, and Shorts. 1:1 for feeds. 16:9 for YouTube. |
| tier | no | Quality: low, pro, or ultra. Defaults to pro when omitted. |
| model | no | Footage model id from list_models. Overrides the model the tier would pick. Check its clip lengths, reference-picture support, and price in list_models first. |
| visualDirection | no | Look and shot notes, at most 600 characters. |

Examples:

> Make a UGC ad of Dana holding this serum, in her bathroom.

```json
{"prompt":"My skin was so dry every winter. Then I tried this serum. Two weeks in, it's honestly glowing. Link's below.","format":"9:16","tier":"pro","visualDirection":"A bright bathroom, morning light."}
```

### make_skit_video

**Skit.** Your character acts out your script, one shot per beat, in their own voice.

Spends credits. Long-running. Needs approval at 200 credits or more.

Use when:
- Their character should act a script out, full body: props, places, pratfalls, a funny or cartoon skit, not a talking head.
- Each [note in brackets] says what the character does, and steers every sentence up to the next note. Notes are never read. Write one note per beat, then the line spoken over it.
- Every beat is filmed from the character's pictures, on Kling unless model picks another footage model. The character says each line on camera in their own voice, mouth matched to the words, and each shot runs while its line is heard, so the voice sets the length.
- Pass characterId. It must be a saved character with a picture and a voice.
- Skits are drawn by default: a photo character is drawn as a retro cartoon, and a character that's already drawn keeps its look. presetId picks another look, or own for the pictures as they are.
- 4 to 8 beats is a good skit. Every beat is filmed, so beats are the cost.
- skitPlan films an agreed plan exactly: one entry per beat, in order, with its shot, seconds, sound (empty for none) and hold (silent seconds after the line, usually 0). Use it when the person brought a plan from the Create page, or you agreed one together; the script must stay the same.

Don't use when:
- The character should talk to camera. Use make_avatar_video.
- The character should talk about a product, like a creator's ad. Use make_ugc_video.
- There is no saved character. Create one first.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| smoothTransitions | no | Smooth transitions between clips: each clip starts on the last frame of the one before and moves on from it, with no cut. Defaults to on. Turn it off only when the person wants hard cuts between scenes. |
| prompt | yes | The script: a [note] for what the character does, then the words spoken over it. |
| skitPlan | no | An agreed plan, one entry per beat in order. Leave it out to film each beat from its note. |
| characterId | no | Character id from list_characters: off, studio, or a saved character that has a picture. |
| voiceId | no | Premade voice id from list_voices. It speaks in place of the character's own voice. With no character, it narrates. Omit for the character's own voice. |
| presetId | no | The look. auto (default): a photo character is drawn in retro-cartoon, a drawn one stays as it is. own: film the character's pictures as they are. retro-cartoon, pixar (rounded 3D), claymation, pixel-art, ultra-realism: draw the character in that look first. |
| format | yes | Frame. 9:16 for Reels, TikTok, and Shorts. 1:1 for feeds. 16:9 for YouTube. |
| tier | no | Quality: low, pro, or ultra. Defaults to pro when omitted. |
| model | no | Footage model id from list_models. Overrides the model the tier would pick. Check its clip lengths, reference-picture support, and price in list_models first. |
| visualDirection | no | Look and shot notes, at most 600 characters. |

Examples:

> Make a funny skit of Quill losing a draft.

```json
{"prompt":"[Quill types fast, a coffee cup wobbles] Day one of my big essay.\n[The coffee spills on the keyboard, the screen goes black] Three hours of work. Gone.\n[Quill opens a backup and does a tiny victory dance] Back up your drafts.","format":"9:16","tier":"pro"}
```

### make_image_video

**Image to Video.** Animate a still image into a short video clip.

Spends credits. Long-running. Needs approval at 200 credits or more.

Use when:
- They want a still animated into a short clip. The picture becomes the first frame.
- mediaKey is that still. A character can narrate. Pass characterId when they attached one.
- Seedance films a lifelike face only from a still made with model seedream-5-5 from the prompt alone, with no referenceKeys, passed unmodified. It refuses a face drawn from a reference picture, so to keep someone's face, film on another model. Any other picture with a lifelike face is refused before filming, with a fix to call when there is one. Drawings, cartoons and pictures with no face can come from any model or an upload.

Don't use when:
- They want a new picture first. Use generate_image, then pass its key here.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| smoothTransitions | no | Smooth transitions between clips: each clip starts on the last frame of the one before and moves on from it, with no cut. Defaults to on. Turn it off only when the person wants hard cuts between scenes. |
| prompt | yes | The motion. What moves, and how. |
| mediaKey | no | Still-image upload key. Omit to use the attached picture. |
| format | yes | Frame. 9:16 for Reels, TikTok, and Shorts. 1:1 for feeds. 16:9 for YouTube. |
| length | yes | Length in seconds, from 2 to 90. |
| tier | no | Quality: low, pro, or ultra. Defaults to pro when omitted. |
| model | no | Footage model id from list_models. Overrides the model the tier would pick. Check its clip lengths, reference-picture support, and price in list_models first. |
| presetId | no | Visual preset id from list_presets or suggest_preset. auto lets the model pick. |
| visualDirection | no | Look and shot notes, at most 600 characters. |
| showText | no | Whether on-screen text and titles are allowed. Defaults to yes. |
| template | no | Template slug from list_templates, for this same mode. Recorded on the video; it does not change other settings. |
| characterId | no | Character id from list_characters: off, studio, or a saved character that has a picture. |
| voiceId | no | Premade voice id from list_voices. It speaks in place of the character's own voice. With no character, it narrates. Omit for the character's own voice. |
| characterLookId | no | Look id from get_character. Uses that look's pictures and wardrobe. Omit for the character's default pictures. |
| useCharacterClip | no | true also sends one of the character's clips to models that take video (Wan, Seedance, Hailuo). Other models ignore it. |

### make_av_cut

**Audio/Video to Video.** Find the most relevant clips from an audio or video file.

Spends credits. Long-running. Needs approval at 200 credits or more.

Use when:
- They uploaded audio or video and want the useful parts cut into a short clip.
- mediaKey is that file. If you omit it, the attached audio or video is used.

Don't use when:
- They want captions burned onto the whole video. Use add_captions.
- They want new footage. Use make_prompt_video.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| prompt | no | What the cut should keep. Optional. |
| mediaKey | no | Source audio or video upload key. Omit to use the attached file. |
| format | yes | Frame. 9:16 for Reels, TikTok, and Shorts. 1:1 for feeds. 16:9 for YouTube. |
| length | yes | Length in seconds, from 2 to 90. |
| tier | no | Quality: low, pro, or ultra. Defaults to pro when omitted. |
| model | no | Footage model id from list_models. Overrides the model the tier would pick. Check its clip lengths, reference-picture support, and price in list_models first. |
| presetId | no | Visual preset id from list_presets or suggest_preset. auto lets the model pick. |
| visualDirection | no | Look and shot notes, at most 600 characters. |
| showText | no | Whether on-screen text and titles are allowed. Defaults to yes. |
| template | no | Template slug from list_templates, for this same mode. Recorded on the video; it does not change other settings. |

### make_lyrics_video

**Lyrics to Music Video.** Generate a lyrics video from pasted lyrics. Optional pictures can lock a singer or a look.

Spends credits. Long-running. Needs approval at 200 credits or more.

Use when:
- They pasted lyrics, or a song take already exists.
- The prompt is the lyric lines. Optional pictures lock a singer or a look. Copy attached picture keys into referenceKeys.
- On this mode the character voice performs the lyric lines. Pass characterId, and pass songId when compose_song or list_songs already made the take.
- Lyrics stay on screen. Do not turn this into a silent clip.
- When a brief lists frames:, pass those keys as referenceKeys in the same order.

Don't use when:
- They uploaded a finished song file. Use make_music_video.
- There is no song yet and they want one generated. Call compose_song first, then pass songId here.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| prompt | yes | The lyric lines this video performs. |
| format | yes | Frame. 9:16 for Reels, TikTok, and Shorts. 1:1 for feeds. 16:9 for YouTube. |
| length | yes | Length in seconds, from 2 to 90. |
| tier | no | Quality: low, pro, or ultra. Defaults to pro when omitted. |
| model | no | Footage model id from list_models. Overrides the model the tier would pick. Check its clip lengths, reference-picture support, and price in list_models first. |
| presetId | no | Visual preset id from list_presets or suggest_preset. auto lets the model pick. |
| visualDirection | no | Look and shot notes, at most 600 characters. |
| showText | no | Whether on-screen text and titles are allowed. Defaults to yes. |
| template | no | Template slug from list_templates, for this same mode. Recorded on the video; it does not change other settings. |
| characterId | no | Character id from list_characters: off, studio, or a saved character that has a picture. |
| characterLookId | no | Look id from get_character. Uses that look's pictures and wardrobe. Omit for the character's default pictures. |
| useCharacterClip | no | true also sends one of the character's clips to models that take video (Wan, Seedance, Hailuo). Other models ignore it. |
| referenceKeys | no | Upload keys for reference pictures of a person or a look. Copy keys from an attached-pictures note. |
| songId | no | Song take id from compose_song or list_songs. Omit to compose during the video. |
| direction | no | Camera, pacing, and performance notes. |
| scene | no | Location, set, and wardrobe. |
| directionKeys | no | Upload keys of shot reference pictures for the direction. |
| sceneKeys | no | Upload keys of pictures of the location, set, or wardrobe. |
| cuts | no | Your own shot list, in order. Sets the number of shots and each one's length and camera, and skips the automatic planner. The seconds should add up to length. |

### add_captions

**Add Captions to Video.** Captions drawn into a video you upload, timed to the words as they are spoken.

Spends credits. Long-running. Needs approval at 200 credits or more.

Use when:
- They want captions on a video they uploaded.
- mediaKey is that video. If you omit it, the attached video is used.
- Keep captions to three to five words per line, in the middle third, high contrast.

Don't use when:
- There is no video file. Do not invent one.
- They want a new visual style. Captions do not take a visual preset.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| prompt | no | Optional notes. Leave empty to caption the upload as-is. |
| mediaKey | no | Video upload key. Omit to use the attached video. |
| format | yes | Frame. 9:16 for Reels, TikTok, and Shorts. 1:1 for feeds. 16:9 for YouTube. |
| length | yes | Length in seconds, from 2 to 90. |
| tier | no | Quality: low, pro, or ultra. Defaults to pro when omitted. |
| template | no | Template slug from list_templates, for this same mode. Recorded on the video; it does not change other settings. |

### quick_edit_video

**Quick Edit.** Rotate, flip, resize, loop, or change the volume of a video you upload.

Spends credits. Long-running. Needs approval at 200 credits or more.

Use when:
- They want one plain change to a video they uploaded: rotate it, flip it, resize it, loop it, or change its volume.
- mediaKey is that video. If you omit it, the attached video is used.
- Pass op and value together. rotate: 90, 180, 270. flip: horizontal, vertical. resize: 9:16:crop, 9:16:pad, 1:1:crop, 1:1:pad, 16:9:crop, 16:9:pad. loop: 2 to 5. volume: 0 (mute), 50, 150, 200.

Don't use when:
- There is no video file. Do not invent one.
- They want captions. Use add_captions.
- They want to cut, reorder, or add layers. Open the editor instead.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| mediaKey | no | Video upload key. Omit to use the attached video. |
| op | yes | The change to make. |
| opValue | no | The setting for that change. Omit for its default. |
| template | no | Template slug from list_templates, for this same mode. Recorded on the video; it does not change other settings. |

Examples:

> This clip is sideways, fix it.

```json
{"op":"rotate","opValue":"90"}
```

### make_direct_video

**Direct Prompt.** Your prompt goes to the video model exactly as you typed it. Nothing is planned, rewritten, or added.

Spends credits. Long-running. Needs approval at 200 credits or more.

Use when:
- They wrote the exact prompt for the video model and want it sent untouched: no planning, no look, no voice, one clip.
- Pick the model with model (list_models). The length must be one that model films.

Don't use when:
- They described an idea and want it planned into shots. Use make_prompt_video.
- They want narration or a character voice. Use make_voiceover_video or make_prompt_video.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| prompt | yes | The whole prompt for the video model. Sent exactly as written. |
| format | yes | Frame. 9:16 for Reels, TikTok, and Shorts. 1:1 for feeds. 16:9 for YouTube. |
| length | yes | Length in seconds, from 2 to 90. |
| tier | no | Quality: low, pro, or ultra. Defaults to pro when omitted. |
| model | no | Footage model id from list_models. Overrides the model the tier would pick. Check its clip lengths, reference-picture support, and price in list_models first. |
| template | no | Template slug from list_templates, for this same mode. Recorded on the video; it does not change other settings. |

Examples:

> Send this exact prompt to Kling 4: 'macro shot of rain on a leaf, 4k'

```json
{"prompt":"macro shot of rain on a leaf, 4k","format":"9:16","length":5,"model":"kling-4"}
```

### make_character_swap

**Character Swap.** Replace someone in a video you upload with your character, or have your character copy its moves.

Spends credits. Long-running. Needs approval at 200 credits or more.

Use when:
- They want their character in a video they uploaded. mediaKey is that video; omit it to use the attached one, but pass it when known so the price shows before approval.
- method replace (default) edits their video and keeps everything else. The prompt says what to replace, naming the character: 'Replace the monkey with Greg'.
- method moves makes a new clip of the character doing the video's moves. The scene is not kept.
- Pass swapModel kling-4.0 only if they ask for it; it costs at least half more. Kling 4.5 can't swap.
- Pass characterId (and characterLookId), or one picture key in referenceKeys for someone not saved.
- To swap in several saved characters at once (replace only, up to 4), pass cast and name each one in the prompt: 'Replace the monkey with Greg and the man with Dana'. With several, the video keeps its own voices.
- Lengths: 3 to 10 seconds for now. For a longer video, pass keep with the parts to use (they are joined in order); ask the person which part they want if it isn't clear. The price follows the seconds used. Its sound is kept unless keepSound is false.

Don't use when:
- They want a new clip made from a description. Use make_prompt_video.
- They want a still animated. Use make_image_video.
- They want the character to say a script to camera. Use make_shorts_video or make_avatar_video.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| mediaKey | no | Upload key of the performance video. Omit to use the attached video. |
| characterId | no | Character id from list_characters: off, studio, or a saved character that has a picture. |
| characterLookId | no | Look id from get_character. Uses that look's pictures and wardrobe. Omit for the character's default pictures. |
| cast | no | replace only: every saved character to swap in, up to 4, each named in the prompt. Takes the place of characterId. |
| referenceKeys | no | One picture key of who should appear, when they are not a saved character. |
| method | no | replace edits their video and swaps in the character (15s per part). moves makes a new clip of the character doing the video's moves (30s per part). Longer videos are done in parts and joined. Defaults to replace. |
| swapModel | no | replace only: the Kling version that edits the video. moves always runs on Kling 3.0. Defaults to kling-3.0. |
| prompt | no | For replace: what to replace, naming the character, e.g. 'Replace the monkey with Greg'. Empty replaces the main person. For moves: optional wardrobe or style notes. |
| orientation | no | moves only. video follows the video's framing, 30s per part. image keeps the picture's framing, 10s per part. Defaults to video. |
| keep | no | Parts of the video to use, in seconds, in order and not overlapping, e.g. [{"start": 2, "end": 9}]. They are joined into one clip. Use it to cut a longer video down: together they must be 3 to 10 seconds. Leave it out to use the whole video. |
| keepSound | no | Keep the video's own sound. Defaults to true. |
| characterVoice | no | Re-voice the speech in the video in the character's own voice, keeping the words and timing. Defaults to true. Needs the character to have a voice and keepSound to be true. |
| tier | no | Quality: low, pro, or ultra. Defaults to pro when omitted. |

Examples:

> Replace the monkey in this video with Greg.

```json
{"mediaKey":"uploads/u1/street.mp4","characterId":"c-1","prompt":"Replace the monkey with Greg","tier":"pro"}
```

> Have my character do the dance in this video.

```json
{"mediaKey":"uploads/u1/dance.mp4","characterId":"c-1","method":"moves","tier":"pro"}
```

### start_production

**Start this production.** Start a staged production for a multi-scene film. Starting the plan costs 1 credit. Filming spends credits when the preview is approved.

Spends credits. Long-running. Needs approval at 200 credits or more.

Use when:
- They asked for a multi-scene film, dialogue, or tighter control than a single Create video.
- Pass characterId when an attached character should speak every line and add its picture as a reference.
- Set voiceover to false when they want no spoken lines. Omit it so the plan keeps its voices.
- Pass hints to fix the scene count, scene lengths, music, sfx, ambience, narrator voice, transitions, or model.
- After planning, get_production shows every shot and sound; the production_* tools change them before approve_production.
- With a Seedance model in hints, every still is drawn with Seedream. Seedance refuses lifelike faces drawn from attached pictures, from a character, or from the shot before, so use another model for those.

Don't use when:
- A short first cut is enough. Use the matching make_* tool.
- They only want the Create form filled in. Use app_open_create.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| text | yes | The idea, outline, or script to produce. |
| format | no | Frame. Defaults to 9:16. |
| durationSec | no | Target length in seconds, from 5 to 180. Defaults to 30. |
| mode | no | review stops for the person. auto continues. Defaults to review. |
| presetId | no | Visual preset id from list_presets or suggest_preset. auto lets the model pick. |
| visualDirection | no | Look and shot notes, at most 600 characters. |
| characterId | no | Character id from list_characters: off, studio, or a saved character that has a picture. |
| characterLookId | no | Look id from get_character. Uses that look's pictures and wardrobe. Omit for the character's default pictures. |
| voiceover | no | Set false when they want no spoken voiceover. Omit to keep the voices written into the plan. |
| creativeDelegation | no | True lets the planner make creative calls on its own instead of asking. Defaults to false. |
| budgetUsd | no | Spend cap in US dollars for filming, up to 500. Omit for no cap. |
| referenceKeys | no | Upload keys for reference pictures of a person or a look. Copy keys from an attached-pictures note. |
| hints | no | Hard planning constraints. Leave a field out to let the planner decide it. |

Examples:

> A three-scene story about a night bus.

```json
{"text":"Three scenes on a night bus, two people, one decision.","format":"9:16","durationSec":45,"mode":"review"}
```

### apply_layout_style

**Apply a layout style.** Re-edit a finished Talking Avatar, UGC or Twin video in a layout style, the way Shorts creators cut. Its own take is reused, so nothing is filmed again. Spends credits for the pictures it draws.

Spends credits. Long-running. Needs approval at 200 credits or more.

Use when:
- They have a finished Talking Avatar, UGC or Twin video and want it edited like a creator's Short: split screen, punch-ins, a bubble over a screenshot, and so on.
- Styles: split-presenter (picture over speaker), punch-in (close-ups and cutaways), source-reader (a post with the speaker in a bubble; needs a post), framed-post (name, headline, band, end card), screen-demo (screen in a window; needs a recording or screenshot), sketch-explainer (drawn charts on paper; any video with a voice).
- Pass media for files they uploaded for it: role post or screenshot for pictures of a post or page, recording for a screen recording, picture for any other photo. Uploads are shown before anything is drawn, and each one lowers the price.
- The result is a new video, linked to the original, that opens in the editor with every layer.

Don't use when:
- They want a new video. Use make_avatar_video or make_ugc_video first, then this.
- The video is not a Talking Avatar, UGC or Twin video, and the style is not sketch-explainer. Only those videos have one take of the speaker to cut.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| videoId | yes | The finished Talking Avatar, UGC or Twin video to lay out. |
| style | yes | The layout style. |
| media | no | Files they uploaded to show in the video. Omit when there are none. |
| showText | no | Captions on or off. Defaults to on. |

Examples:

> Turn my last UGC video into a split-screen Short.

```json
{"videoId":"929490c0-0f4b-4c91-a5b9-4fe5115e9480","style":"split-presenter"}
```

### make_source_videos

**Make videos from concepts.** Make one 9:16 motion-graphics video for each chosen concept of a source.

Spends credits. Long-running. Needs approval at 200 credits or more.

MCP only.

Use when:
- They picked concepts from list_sources or suggest_source_concepts to turn into videos.

Don't use when:
- They want another style, frame, or length. Pass the concept's script to a make_* tool.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| sourceId | yes | Source id from list_sources. |
| conceptIds | yes | Concept ids that have no video yet. |

## Plan

### make_storyboard

**Storyboard.** Generate one still per scene so they can see the video before it is filmed. Spends 1 credit a frame. Nothing is filmed.

Spends credits. Long-running. Needs approval at 30 credits or more.

Use when:
- A video request is detailed enough and they have not asked you to run wild. Call this before the brief.
- Pass the preset id from their Confirmed look line. If they named a preset, pass that id and skip the card.
- Pass one scene per beat, in order. A new video uses two to six scenes.
- On a revision that keeps the look, pass only the scenes whose frame should change, with the confirmed presetId.
- When the video will be filmed on Seedance: model seedream-5-5. Seedance films a lifelike face only from a still made with model seedream-5-5 from the prompt alone, with no referenceKeys, passed unmodified. It refuses a face drawn from a reference picture, so to keep someone's face, film on another model.

Don't use when:
- They asked you to run wild or to just make it. Call the matching make_* tool.
- They want a picture that is not a scene of a video. Use generate_image.
- They have not confirmed the look. Stop after suggest_preset and wait for the card.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| format | no | Frame of every still. Defaults to 9:16. |
| presetId | no | Visual preset id from list_presets or suggest_preset. auto lets the model pick. |
| characterId | no | Character id from list_characters: off, studio, or a saved character that has a picture. |
| characterLookId | no | Look id from get_character. Uses that look's pictures and wardrobe. Omit for the character's default pictures. |
| referenceKeys | no | Upload keys for reference pictures of a person or a look. Copy keys from an attached-pictures note. |
| model | no | Image model. Omit or default keeps the usual model. seedream-5-5 is ByteDance's model; seedream-5-0-lite is its cheaper version. Seedance films a lifelike face only from a still made with model seedream-5-5 from the prompt alone, with no referenceKeys, passed unmodified. It refuses a face drawn from a reference picture, so to keep someone's face, film on another model. Seedance takes it for 30 days. |
| scenes | yes | One still per scene, in order. One to six. A new video uses one frame per beat. |

Examples:

> Show me the scenes before you film the rooftop hero shot.

```json
{"format":"9:16","presetId":"auto","scenes":[{"seconds":5,"beat":"He turns toward the camera on the roof.","shotPrompt":"A man on a rooftop at golden hour, wind in his coat, city behind him"},{"seconds":5,"beat":"He leaps toward the skyline.","shotPrompt":"The same man leaps from the roof, low angle, glowing skyline"}]}
```

### plan_shots

**Plan shots.** Plan the cuts for a prompt or lyrics video and price them. Nothing is filmed or charged.

Long-running.

Use when:
- They want to see the shot list or the price before approving a prompt or lyrics video.
- You are about to write a brief and want the cut count to match the length.
- Pass the planned cuts (and brief and attachmentRoles for prompt) straight to make_prompt_video or make_lyrics_video, with the same model, so it films exactly this plan.

Don't use when:
- The mode is not prompt or lyrics. Those are the only modes with this planner.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| prompt | yes | The prompt or the lyric lines to plan. |
| length | yes | Length in seconds, from 2 to 90. |
| mode | no | Which planner. Defaults to lyrics. |
| tier | no | Quality: low, pro, or ultra. Defaults to pro when omitted. |
| model | no | Footage model id from list_models. Overrides the model the tier would pick. Check its clip lengths, reference-picture support, and price in list_models first. |
| format | no | Frame. 9:16 for Reels, TikTok, and Shorts. 1:1 for feeds. 16:9 for YouTube. |
| direction | no | Camera and performance notes for lyrics. |
| scene | no | Location and wardrobe notes for lyrics. |
| visualDirection | no | Look and shot notes, at most 600 characters. |
| presetId | no | Visual preset id from list_presets or suggest_preset. auto lets the model pick. |
| referenceCount | no | How many reference pictures. Omit to use the number attached in chat. |
| songReady | no | True when a song take already exists, so the price skips composing one. |

Examples:

> Plan a 30 second lyrics video before we film it.

```json
{"prompt":"First line\nSecond line","length":30,"mode":"lyrics","tier":"pro"}
```

### improve_narration

**Improve narration.** Rewrite a short description into one spoken narration paragraph. Does not spend credits.

Long-running.

Use when:
- They have a rough idea and the next step is a voiceover script.

Don't use when:
- They already have the script. Pass it to make_voiceover_video.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| description | yes | The rough idea to turn into spoken narration. |

### polish_look

**Polish a look.** Rewrite a loose style note into a render description. Does not spend credits or save it.

Long-running.

Use when:
- They described a look in casual words and you need a preset fragment before save_preset.

Don't use when:
- They want a catalog preset. Use suggest_preset.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| description | yes | The look, in their words. |

### save_preset

**Save a preset.** Save a visual preset on their account so later videos can use its id.

No side effects.

Use when:
- They asked to keep a look, and you have a name plus a render description.

Don't use when:
- The description is still casual. Call polish_look first.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| name | yes | Short name they will recognize. |
| promptFragment | yes | Render description: materials, light, camera, and mood. No studio names. |
| negativeFragment | no | What the look should avoid. |

### production_replan

**Re-plan a production.** Set planning hints (scene count, scene lengths, music, sfx, ambience, narrator, transitions, model) and plan the production again. No credits.

Long-running.

Use when:
- They want a different number of scenes, other scene lengths, no music, more sound effects, or a different model, before filming.
- The plan came back wrong and a few hard rules will fix it.

Don't use when:
- Changing one shot or one sound. Use production_update_shot or production_update_audio. Only before approval. Once filming starts, use production_refilm_shot or the edit_* tools on the finished cut.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| productionId | yes | Production id from list_my_productions or start_production. |
| hints | yes | Hard planning rules. Fields you leave out keep their earlier value. |

### production_update_shot

**Change a shot.** Rewrite one planned shot: action, framing, camera move, length, speech mode, or model. Free. Only before approval. Once filming starts, use production_refilm_shot or the edit_* tools on the finished cut.

No side effects.

Use when:
- They want a specific shot different: longer, a close-up, a slow push-in, another model.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| productionId | yes | Production id from list_my_productions or start_production. |
| shotId | yes | Shot id from get_production. |
| action | no | What happens in the shot. |
| purpose | no | Why the shot is there. |
| framing | no | e.g. wide, medium, close-up, over the shoulder. |
| cameraMotion | no | e.g. static, slow push-in, handheld, orbit. |
| emotionalArc | no | How the feeling changes across the shot. |
| intendedBeginning | no | The first frame. |
| intendedEnding | no | The last frame. |
| seconds | no | Length on screen. |
| speechMode | no | offscreen, native (the model voices it), or lipsync. |
| model | no | Model for this shot, or empty to use the production's. |

### production_remove_shot

**Remove a shot.** Drop a planned shot, and any sound that only played under it. Free. Only before approval. Once filming starts, use production_refilm_shot or the edit_* tools on the finished cut.

No side effects.

Use when:
- A shot isn't needed, or the film should be shorter.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| productionId | yes | Production id from list_my_productions or start_production. |
| shotId | yes | Shot id from get_production. |

### production_update_audio

**Change a sound.** Change a planned line, narration, music, ambience, or sound effect: words, voice, prompt, timing, fades, or which shots it plays under. Free. Only before approval. Once filming starts, use production_refilm_shot or the edit_* tools on the finished cut.

No side effects.

Use when:
- They want a line reworded, a different voice, calmer music, or an effect moved.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| productionId | yes | Production id from list_my_productions or start_production. |
| audioId | yes | Audio segment id from get_production. |
| text | no | Words, for dialogue and narration. |
| prompt | no | Sound description, for music, ambience, and sfx. |
| voiceId | no | Speech library voice id from list_voices. |
| seconds | no | How long it plays. |
| startOffsetSec | no | Start, from the beginning of its first shot. |
| fadeInSec | no | Fade in, in seconds. |
| fadeOutSec | no | Fade out, in seconds. |
| shotIds | no | Shots it plays under. |

### production_add_audio

**Add a sound.** Add a line, narration, music bed, ambience, or sound effect under chosen shots. Free. Only before approval. Once filming starts, use production_refilm_shot or the edit_* tools on the finished cut.

No side effects.

Use when:
- They want music added, a whoosh on a cut, rain ambience, or an extra narrated line.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| productionId | yes | Production id from list_my_productions or start_production. |
| track | yes | dialogue, narration, music, ambience, or sfx. |
| shotIds | yes | Shots it plays under, from get_production. |
| seconds | yes | How long it plays. |
| text | no | Words, required for dialogue and narration. |
| prompt | no | Sound description, required for music, ambience, and sfx. |
| voiceId | no | Speech library voice id, for dialogue and narration. |
| startOffsetSec | no | Start, from the beginning of its first shot. Defaults to 0. |
| fadeInSec | no | Fade in, in seconds. Music defaults to 0.5. |
| fadeOutSec | no | Fade out, in seconds. Music defaults to 1. |

### production_remove_audio

**Remove a sound.** Drop a planned line, music bed, ambience, or sound effect. Free. Only before approval. Once filming starts, use production_refilm_shot or the edit_* tools on the finished cut.

No side effects.

Use when:
- They want no music, or one effect or line gone.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| productionId | yes | Production id from list_my_productions or start_production. |
| audioId | yes | Audio segment id from get_production. |

### suggest_source_concepts

**Suggest concepts.** Find up to three short-video concepts in a saved source, each with a script. Replaces earlier ones that have no video. Free.

Long-running.

MCP only.

Use when:
- A source has no concepts yet, or they want different ones.

Don't use when:
- The writing is under 80 words. It is enough for one video, so use a make_* tool.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| sourceId | yes | Source id from list_sources. |

## Assets

### generate_image

**Generate a picture.** Generate a picture and save it to their uploads. Spends 1 credit. The key can feed a video.

Spends credits. Long-running. Needs approval at 200 credits or more.

Use when:
- They need a still before make_image_video, make_avatar_video, or as a reference picture.
- Pass referenceKeys when an attached picture should guide the style, or to keep a character's face.
- Seedance films a lifelike face only from a still made with model seedream-5-5 from the prompt alone, with no referenceKeys, passed unmodified. It refuses a face drawn from a reference picture, so to keep someone's face, film on another model.
- A Seedance video refused a picture and returned fix: call this with fix.args, then use the new key.

Don't use when:
- They want an existing picture changed. Use edit_image.
- They want a character portrait with the portrait framing. Use create_character_portrait.
- A suggested look is still unconfirmed. Stop and wait for the card.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| prompt | yes | What the picture shows. When they wrote a prompt, pass all of it, up to about 2,000 words. |
| format | no | Frame of the still. Defaults to 1:1. |
| referenceKeys | no | Upload keys for reference pictures of a person or a look. Copy keys from an attached-pictures note. |
| model | no | Image model. Omit or default keeps the usual model. seedream-5-5 is ByteDance's model; seedream-5-0-lite is its cheaper version. Seedance films a lifelike face only from a still made with model seedream-5-5 from the prompt alone, with no referenceKeys, passed unmodified. It refuses a face drawn from a reference picture, so to keep someone's face, film on another model. Seedance takes it for 30 days. |

Examples:

> Make a portrait I can animate.

```json
{"prompt":"A woman in a red coat, soft window light","format":"9:16"}
```

### edit_image

**Edit a picture.** Change a picture they already uploaded and save the result. Spends 1 credit.

Spends credits. Long-running. Needs approval at 200 credits or more.

Use when:
- They want a fix: lighting, wardrobe, background, or a small change to a person who is already in the picture.
- sourceKey is the picture to edit. The edit is sent as a subject reference, which is the path the image model accepts.

Don't use when:
- They want a brand new picture. Use generate_image.
- They want the picture animated. Use make_image_video.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| prompt | yes | What to change. Say what must stay the same. |
| sourceKey | no | Upload key of the picture to edit. Omit to use the attached picture. |
| format | no | Frame of the result. Defaults to the source's closest frame, or 1:1. |

### compose_song

**Compose a song.** Compose one song take from lyrics. A character with a voice re-sings it. Spends credits. Returns a listenUrl that plays it in any browser for 24 hours.

Spends credits. Long-running. Needs approval at 200 credits or more.

Use when:
- A lyrics video needs a song and list_songs has no take that fits.
- Give the person the listenUrl so they can hear it, then pass the returned songId to make_lyrics_video.

Don't use when:
- They uploaded a finished track. Use make_music_video with that file.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| prompt | yes | Lyrics, plus any style note. The lyrics themselves are required. |
| style | no | Musical direction as a short comma list: genre, mood, tempo, instruments, vocal type. E.g. lo-fi hip hop, mellow, 80 bpm, female vocal. |
| length | yes | Length in seconds, from 2 to 90. |
| tier | no | Quality: low, pro, or ultra. Defaults to pro when omitted. |
| characterId | no | Character id from list_characters: off, studio, or a saved character that has a picture. |

### create_character_portrait

**Character portrait.** Generate a front-facing portrait and save it. Spends 1 credit. Use the key in create_character.

Spends credits. Long-running. Needs approval at 200 credits or more.

Use when:
- They are making a character and do not already have a picture.
- They want a saved character's portrait redrawn: pass its characterId. Its pictures guide the face and the portrait becomes its main picture. Seedance still refuses that face, so film the character on another model.

Don't use when:
- They already uploaded a photo. Pass that key to create_character.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| description | yes | Who this person is. When they wrote a description, pass all of it, up to about 2,000 words. |
| model | no | Image model. Omit or default keeps the usual model. seedream-5-5 is ByteDance's model; seedream-5-0-lite is its cheaper version. Seedance films a lifelike face only from a still made with model seedream-5-5 from the prompt alone, with no referenceKeys, passed unmodified. It refuses a face drawn from a reference picture, so to keep someone's face, film on another model. Seedance takes it for 30 days. |
| characterId | no | A character to redraw. Its pictures are the references and the new portrait becomes its main picture. |
| referenceKeys | no | Upload keys for reference pictures of a person or a look. Copy keys from an attached-pictures note. |

### design_voice

**Design a voice.** Design voice previews from a description. Spends 1 credit. Each has a listenUrl that plays it in any browser for 24 hours.

Spends credits. Long-running. Needs approval at 200 credits or more.

Use when:
- They want a new voice for a character.
- Give the person every listenUrl so they can pick by ear before you save one.
- Pass one returned generatedVoiceId to create_character with voiceMode designed.

Don't use when:
- They want the studio narrator or a character that already has a voice. Use list_characters.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| description | yes | How the voice should sound, at least 20 characters: age, accent, tone, pace. Describe an original voice, never a real person's. |

### create_character

**Create a character.** Save a character from a picture and an optional premade or designed voice. Does not spend credits.

Long-running.

Use when:
- They asked to keep a person for later videos.
- imageKey is a portrait you generated or a picture they uploaded. voiceMode none skips the voice. premade uses a premadeVoiceId from list_voices. designed uses a generatedVoiceId from design_voice.
- Then add more pictures, clips, and looks with character_add_media and character_add_look.

Don't use when:
- They want to record a voice in the browser. Send them to the Characters page. This tool cannot take a recording.
- The character already exists. Use list_characters and pass that id.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| name | yes | Name they will recognize. |
| imageKey | yes | Upload key of the character's picture. |
| imagePrompt | no | The prompt that made the picture, if you have it. |
| voiceMode | no | none keeps them silent. premade needs premadeVoiceId. designed needs generatedVoiceId. Defaults to none. |
| premadeVoiceId | no | Premade voice id from list_voices. Required when voiceMode is premade. |
| generatedVoiceId | no | Id from design_voice. Required when voiceMode is designed. |
| voiceDescription | no | The voice description you passed to design_voice. Required when voiceMode is designed. |
| description | no | Appearance: age, build, hair, face, distinguishing features. Added to every prompt. |
| personality | no | How they act and behave. |
| speakingStyle | no | How they talk: tone, pace, vocabulary. |

### import_media_from_url

**Import media from a link.** Download a public picture, song, or clip into the person's uploads and get its key.

No side effects.

Use when:
- You have a file as a public https link and a tool needs an upload key (mediaKey, referenceKeys, backgroundKey, edit_add_media).
- Over MCP this is how you attach your own media: there is no chat composer.

Don't use when:
- The file is already uploaded. Use list_uploads to find its key.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| url | yes | Public http(s) link straight to the file. |

### update_character

**Update a character.** Rename a character or change its written description, personality, or speaking style. Free.

No side effects.

Use when:
- They describe how the person looks, acts, or talks. The description goes into every shot prompt, so keep it visual and specific.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| characterId | yes | Character id from list_characters. |
| name | no | New name. |
| description | no | Appearance: age, build, hair, face, skin, distinguishing features. Empty clears it. |
| personality | no | How they act and behave. Empty clears it. |
| speakingStyle | no | How they talk: tone, pace, vocabulary. Empty clears it. |

### character_add_media

**Add pictures or clips.** Add uploaded pictures and short clips to a character (up to 24 pictures and 6 clips of 20 seconds). Free.

No side effects.

Use when:
- They give more photos or a clip of the person: more angles keep the face consistent.
- Get keys from list_uploads or import_media_from_url. Label each picture so the best ones are sent first.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| characterId | yes | Character id from list_characters. |
| items | yes | Pictures and clips to add. |

### character_update_media

**Change a picture or clip.** Relabel a character's picture or clip, move it to a look, caption it, or make a picture the main one. Free.

No side effects.

Use when:
- A picture is labelled wrong, belongs to a look, or should be the main picture.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| characterId | yes | Character id from list_characters. |
| mediaId | yes | Picture or clip id from get_character. |
| label | no | What the picture shows: face, profile, full_body, expression, outfit, or other. Face pictures matter most. |
| lookId | no | Look id from get_character, or null for no look. |
| caption | no | A short note on what it shows. |
| main | no | true makes this picture the main one, sent first in every video. |

### character_remove_media

**Remove a picture or clip.** Take a picture or clip off a character. The upload itself stays. Free.

No side effects.

Use when:
- A picture is blurry, wrong, or someone else.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| characterId | yes | Character id from list_characters. |
| mediaId | yes | Picture or clip id from get_character. |

### character_add_look

**Add a look.** Add a named look (an outfit or style, like Office or Gym) with a wardrobe note. Free.

No side effects.

Use when:
- The person appears in different outfits. A video then picks one look with characterLookId.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| characterId | yes | Character id from list_characters. |
| name | yes | Short name, like Office. |
| wardrobe | no | What they wear in this look. |

### character_update_look

**Change a look.** Rename a look or change its wardrobe note. Free.

No side effects.

Use when:
- The outfit description needs to change.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| characterId | yes | Character id from list_characters. |
| lookId | yes | Look id from get_character. |
| name | no | New name. |
| wardrobe | no | What they wear in this look. |

### character_remove_look

**Remove a look.** Delete a look. Its pictures stay on the character with no look. Free.

No side effects.

Use when:
- They no longer use that outfit.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| characterId | yes | Character id from list_characters. |
| lookId | yes | Look id from get_character. |

### set_character_voice

**Give a character a voice from a recording.** Clone a voice from one to three audio or video recordings onto a character. Requires the person's permission to clone and use the speaker's voice.

Destructive. Long-running. Needs approval.

Use when:
- They have a recording of themselves or a speaker whose voice they are authorized to clone and use.
- Get keys with list_uploads or import_media_from_url. MP4, MOV, and WebM audio is extracted automatically, up to 150 seconds per file.
- Before confirming, have the person confirm their rights and permission, unless they already did so for these recordings. Never attest on their behalf.

Don't use when:
- The person has not confirmed permission to clone and use the voice. Ask for that confirmation first.
- They want a made-up voice. Use design_voice.
- They only have a YouTube watch URL. Ask for an audio/video upload or a direct media file URL.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| characterId | yes | Character id from list_characters. |
| mediaKeys | yes | Upload keys for authorized voice references, MP3, M4A, WAV, MP4, MOV, or WebM. One to two minutes of one speaker's clear speech works best. |

## Library

### get_character

**Read a character.** Everything about one character: description, personality, speaking style, voice, looks, and every picture and clip with ids and labels.

Read only.

Use when:
- Before editing a character, or to pick a look or check which pictures a video will use.
- Pictures are sent to video models face first; the main picture always leads.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| characterId | yes | Character id from list_characters. |

### list_modes

**List video modes.** Every Create mode, the make_* tool that queues it, what it needs, and which model each tier films with.

Read only.

Use when:
- Before choosing how to make a video, or when they ask what kinds of videos PoliVid makes.
- To see which tier maps to which footage model and resolution.

Inputs:
- None.

### list_models

**List footage models.** Footage models you can pass as model: clip lengths, resolutions, native audio, reference pictures, and price. Also the image models.

Read only.

Use when:
- Before passing model to a make_* tool or estimate_credits.
- They ask which model is best, cheapest, longest, or has sound.
- imageModels lists the models generate_image, create_character_portrait and make_storyboard take.
- Models with refusesRealPeople are Seedance. Seedance films a lifelike face only from a still made with model seedream-5-5 from the prompt alone, with no referenceKeys, passed unmodified. It refuses a face drawn from a reference picture, so to keep someone's face, film on another model.

Don't use when:
- Motion graphics, captions, and quick edits film nothing and take no model.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| mode | no | Only models that suit this mode, e.g. those that take reference pictures for lyrics. |

### list_templates

**List templates.** Ready-made Create templates (product ad, explainer, top list…) with their mode and default settings.

Read only.

Use when:
- They name a kind of video (an ad, a listicle, a quote card) and you want a starting point.
- Pass the slug as template on that mode's make_* tool, and copy its defaults into the call.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| query | no | Search words matched against name, description, and keywords. |
| mode | no | Only templates for this mode. |

### list_voices

**List voices.** Voices that can speak: the studio narrator, saved characters with a voice, the premade voices, and the speech library used by productions. Premade voices have a listenUrl with a sample the person can play.

Read only.

Use when:
- Before passing characterId for narration, or a voiceId to a video or a production.
- They ask what voices are available.

Don't use when:
- They want a new voice. Use design_voice or create_character.

Inputs:
- None.

### list_backgrounds

**List backgrounds.** Built-in looping backgrounds for a voiceover read over a loop (media loop).

Read only.

Use when:
- Before passing backgroundId to make_voiceover_video with media loop.

Inputs:
- None.

### list_options

**List options.** Every fixed choice in one call: formats, length limits, tiers, visual media, quick-edit ops and values, attachment roles, caption and edit limits.

Read only.

Use when:
- You need the allowed values for a field and the tool description doesn't list them.

Inputs:
- None.

### list_characters

**List characters.** List saved characters plus studio and off.

Read only.

Use when:
- You need a characterId for a video, a production, a song, or a new character's voice.
- The person asks who they can put on screen or which voices they have.

Don't use when:
- You already have the character id from an attached-character note. Use that id.

Inputs:
- None.

Examples:

> Who can narrate this?

```json
{}
```

### list_presets

**List presets.** List visual presets the person can apply to a video.

Read only.

Use when:
- You need a real preset id before making a video or saving a look.
- The person asks what styles exist, including looks they saved.

Don't use when:
- You only need one recommendation. Use suggest_preset.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| engine | no | Which preset list. footage for filmed clips, motion for motion graphics, both for everything. Defaults to footage. |

Examples:

> What looks can I use?

```json
{"engine":"footage"}
```

### suggest_preset

**Suggest a preset.** Recommend one visual preset from a short brief.

Long-running.

Use when:
- The person described a look and you should pick one preset instead of listing them all.
- Then stop. The person confirms or switches the look on the card. Do not generate pictures in that turn.

Don't use when:
- They already named a preset, or the video is captions. Captions ignore presets.
- They asked you to run wild or to just make it. Pass a preset id on the make_* tool.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| brief | yes | What the video should look and feel like. |
| engine | no | footage for filmed clips, motion for motion graphics. Defaults to footage. |

Examples:

> Make it feel like a Pixar short.

```json
{"brief":"Warm 3D animated short","engine":"footage"}
```

### list_my_videos

**List videos.** List the person's generated videos and active jobs.

Read only.

Use when:
- They ask what they have made, or you need a video id before opening, retrying, or editing one.

Inputs:
- None.

Examples:

> What videos do I have?

```json
{}
```

### get_video

**Read a video.** Read one video, finished or still being made: status, current step, progress, clips, and what to do next.

Read only.

Use when:
- You have a video id and need its prompt, status, format, or error before acting on it.
- A make_* tool returned a jobId: poll this until ready is true or the status is failed.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| videoId | yes | Job id from a make_* tool, an id from list_my_videos, or one from a link the person pasted. |

### get_video_last_frame

**Get a video's last frame.** Save the exact final frame of a finished video as a picture and get its key, so the next video can start where this one ends.

No side effects.

Use when:
- They want a follow-up that carries on from a video with no jump. Pass the imageKey to make_image_video as mediaKey, with the same format.
- You need to see how a video ends before writing the next shot. Over MCP the picture comes back with the result.
- The frame is what the viewer sees, burned-in captions included. Seedance refuses one that shows a lifelike face; film that on another model.

Don't use when:
- They are adding a shot to an edit timeline. edit_add_shot already starts on its last frame.
- The video is still being made. Wait until get_video says ready.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| videoId | yes | The finished video: an id from list_my_videos, or the jobId it was made with. |

Examples:

> Make the next scene start where this one stops.

```json
{"videoId":"3f0c8a52-6a1e-4f7b-9c55-0d1f2e3a4b5c"}
```

### list_my_productions

**List productions.** List staged productions.

Read only.

Use when:
- They ask about a multi-scene film, or you need a production id.

Don't use when:
- They mean a short Create video. Use list_my_videos.

Inputs:
- None.

### get_production

**Read a production.** Read one staged production: status, scenes, every shot and sound segment with ids and seconds, planning hints, steps, and versions.

Read only.

Use when:
- You have a production id and need its stage, status, or error before answering or approving it.
- Before editing the plan or refilming a shot, to get shot and audio ids.
- To find a stepId for retry_production or a versionId for restore_version.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| productionId | yes | Id from list_my_productions. |

### list_uploads

**List uploads.** List pictures, audio, and video the person has uploaded.

Read only.

Use when:
- A make tool needs a file and they did not attach one in this chat.
- They say to use a photo, song, or clip they uploaded earlier.

Don't use when:
- They attached the file in this chat. Use that key.

Inputs:
- None.

Examples:

> Use the song I uploaded yesterday.

```json
{}
```

### list_songs

**List songs.** List song takes already composed for this person, each with a listenUrl that plays it in any browser for 24 hours.

Read only.

Use when:
- A lyrics video should reuse a song instead of composing a new one. Pass the id as songId.

Don't use when:
- No take fits the lyrics. Use compose_song.

Inputs:
- None.

### delete_video

**Delete a video.** Delete one video for good, with its files. One still being made is stopped and its held credits come back.

Destructive. Needs approval.

MCP only.

Use when:
- They asked to delete that video.

Don't use when:
- They only want it stopped. Use cancel_video.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| videoId | yes | Video or job id from list_my_videos. |

### delete_character

**Delete a character.** Delete a saved character, with its looks and media list. A cloned voice no other character uses goes too.

Destructive. Needs approval.

MCP only.

Use when:
- They asked to delete that character.

Don't use when:
- They want one picture or look gone. Use character_remove_media or character_remove_look.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| characterId | yes | Saved character id from list_characters. |

### delete_preset

**Delete a preset.** Delete a visual preset the person saved.

Destructive. Needs approval.

MCP only.

Use when:
- They asked to delete a look from the custom list in list_presets.

Don't use when:
- It is one of PoliVid's own presets. Those can't be deleted.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| presetId | yes | Id from the custom list in list_presets. |

### delete_upload

**Delete an upload.** Delete an uploaded or generated picture, sound, or clip from the library.

Destructive. Needs approval.

MCP only.

Use when:
- They asked to delete that file.

Don't use when:
- A character uses it. Take it off with character_remove_media first, or the character loses that picture.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| key | yes | Upload key from list_uploads. |

### list_sources

**List sources.** List saved writing, such as articles and notes, with the video concepts found in each.

Read only.

MCP only.

Use when:
- They want videos from writing they saved before, or you need a source or concept id.

Inputs:
- None.

### add_source

**Add a source.** Save a piece of writing to make videos from.

No side effects.

MCP only.

Use when:
- They gave you an article, post, or notes to turn into several short videos.

Don't use when:
- They want one video from a script right now. Use a make_* tool.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| body | yes | The writing itself, as plain text. |
| title | no | A short name for it. Omit to use its first line. |

### list_starter_characters

**List starter characters.** List ready-made presenters anyone can use, each with a picture and a voice.

Read only.

MCP only.

Use when:
- They need someone on screen and have no saved character, such as in a new project.

Don't use when:
- They want a character they already made. Use list_characters, or copy_character from another project.

Inputs:
- None.

### add_starter_character

**Add a starter character.** Save a ready-made presenter as a character, so videos can use it. Free. Adding it twice returns the same one.

No side effects.

MCP only.

Use when:
- They picked a presenter from list_starter_characters.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| starterId | yes | Id from list_starter_characters. |

## Jobs

### production_refilm_shot

**Refilm a shot.** Film one shot of a production again, optionally with another model, then rebuild the film. Spends credits for that shot only.

Spends credits. Long-running. Needs approval at 1 credits or more.

Use when:
- Filming started or finished and one shot came out wrong.
- They want a single shot redone with a better model.

Don't use when:
- Nothing is filmed yet. Change the plan with production_update_shot instead.
- They want the whole film again. Use regenerate_production.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| productionId | yes | Production id from list_my_productions or start_production. |
| shotId | yes | Shot id from get_production. |
| model | no | Footage model id. Only models list_models marks production: true can film production shots. |

### retry_video

**Retry a video.** Continue a failed video from the clips already stored. Holds credits again.

Spends credits. Long-running. Needs approval at 200 credits or more.

Use when:
- get_video says the video failed and at least one clip was saved.

Don't use when:
- Nothing was saved. They need a new make_* call.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| videoId | yes | Video or job id from list_my_videos. |

### pause_video

**Pause a video.** Finish the clip already filming, then stop and wait. Does not spend credits.

Long-running.

Use when:
- A video is filming and they want it to stop after the current clip.

Don't use when:
- The video is a single clip. Pausing is not available.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| videoId | yes | Video or job id from list_my_videos. |

### resume_video

**Resume a video.** Continue a paused video at the next clip. Does not take a new credit hold.

Long-running.

Use when:
- They paused a video and want filming to continue.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| videoId | yes | Video or job id from list_my_videos. |

### cancel_video

**Cancel a video.** Cancel a queued, running, or paused video.

Destructive. Needs approval.

Use when:
- They want a video job stopped and discarded.

Don't use when:
- They only want a pause. Use pause_video.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| videoId | yes | Video or job id from list_my_videos. |

### answer_production_questions

**Answer production questions.** Send answers and resume planning a staged production. Does not spend credits.

Long-running.

Use when:
- get_production shows the production is waiting on questions, and the person has answered them.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| productionId | yes | Production id from list_my_productions. |
| answers | yes | Question id to the person's answer. |

### approve_production

**Approve a production.** Approve a production that is waiting in preview and start generation. Spends credits.

Spends credits. Long-running. Needs approval at 200 credits or more.

Use when:
- get_production says status is preview and they want it filmed.

Don't use when:
- It is not in preview. Read it first.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| productionId | yes | Production id from list_my_productions. |

### regenerate_production

**Regenerate a production.** Start a new generation from a production that is ready. Spends credits.

Spends credits. Long-running. Needs approval at 200 credits or more.

Use when:
- A ready production should be generated again.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| productionId | yes | Production id from list_my_productions. |

### retry_production

**Retry a production.** Retry one failed step, or resume from the last step. Does not take a new credit hold here.

Long-running.

Use when:
- A production failed mid-way and they want it to continue.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| productionId | yes | Production id from list_my_productions. |
| stepId | no | Step to retry. Omit to resume from the last step. |

### cancel_production

**Cancel a production.** Cancel the open steps of a production.

Destructive. Needs approval.

Use when:
- They want a staged production stopped.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| productionId | yes | Production id from list_my_productions. |

### restore_version

**Restore a version.** Point a production entity back at an earlier version.

Destructive. Needs approval.

Use when:
- They named a version id and want that version to be current again.

Don't use when:
- You do not have a version id. Do not guess one.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| productionId | yes | Production id from list_my_productions. |
| versionId | yes | Entity version id to make current. |

### continue_video_with_model

**Continue with another model.** Restart a video that stopped waiting for a different footage model, using the model you name. Uses the credits already held for it.

Long-running.

Use when:
- get_video shows the video waiting for a model, often because the first one refused the prompt or the shape.
- Pick one from list_models that films this format and is not the one that failed.

Don't use when:
- The video failed for another reason. Use retry_video.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| videoId | yes | Video or job id from list_my_videos. |
| model | yes | Footage model id from list_models. |

## Editor

### open_in_editor

**Open in the editor.** Open a ready video or a finished production as an edit timeline. Does not spend credits.

No side effects.

Use when:
- They want to trim, rearrange, or title a video that is already ready.
- Pass videoId or productionId, not both. Then call app_open_editor with the returned projectId.

Don't use when:
- The video is still filming. Wait, or use pause_video.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| videoId | no | Ready video to open. |
| productionId | no | Production whose timeline should open. |
| format | no | Frame for a blank project. Ignored when a video or production is set. |

### export_edit

**Export an edit.** Render an edit timeline to a video. Spends credits.

Spends credits. Long-running. Needs approval at 200 credits or more.

Use when:
- They finished an edit and want the video file.

Don't use when:
- There is no edit yet. Call open_in_editor first.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | yes | Edit timeline id from open_in_editor. |

### edit_read_timeline

**Read the timeline.** List the tracks and clips in the open project, with ids and times in seconds. The sound field says whether a Voiceover clip was added after filming.

Read only.

Use when:
- Before any edit, so you use real clip ids.
- When they ask what is on the timeline, or where a voice is coming from.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| detail | no | True adds every clip property (crop, effects, camera move, transform, opacity, text style, transitions, fades, trim) and the media list. |

### edit_add_text

**Add text.** Add a title or caption on the text track. Free.

No side effects.

Use when:
- They want words on screen, such as a title at the start.

Don't use when:
- They want spoken captions for the whole video. Use edit_add_captions.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| text | yes | The words on screen. |
| startSec | no | When the words appear, in seconds. Defaults to 0. |
| endSec | no | When the words leave, in seconds. Defaults to 3 seconds later. |
| position | no | Where the words sit: top, center, or bottom. |

### edit_update_text

**Update text.** Change the words or the position of a text clip. Free.

No side effects.

Use when:
- A title is already on the timeline and they want different words or placement.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| itemId | yes | Text clip id from edit_read_timeline. |
| text | no | Replacement words. |
| position | no | Where the words sit: top, center, or bottom. |

### edit_trim

**Trim a clip.** Move a clip's start or end. Free. The finished video is one clip. Split it, then remove the piece you do not want.

No side effects.

Use when:
- They want the video shorter, or a title to end sooner.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| itemId | yes | Clip id from edit_read_timeline. |
| startSec | no | New start, in seconds. |
| endSec | no | New end, in seconds. |

### edit_split

**Split a clip.** Cut one clip into two at a time. Free. The finished video is one clip. Split it, then remove the piece you do not want.

No side effects.

Use when:
- They want to drop or move part of the video, not the whole clip.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| itemId | yes | Clip id from edit_read_timeline. |
| atSec | yes | Where to cut, in seconds, inside the clip. |

### edit_remove

**Remove a clip.** Delete a clip. Free. The finished video is one clip. Split it, then remove the piece you do not want.

No side effects.

Use when:
- They want a title, a song, a Voiceover clip, or a split piece gone.
- They want a voice that was added after filming taken off. Remove the Voiceover clip. That is free.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| itemId | yes | Clip id from edit_read_timeline. |
| ripple | no | When true, later clips on that track slide left to close the gap. |

### edit_move

**Move a clip.** Slide a clip to a new start time, or onto another track of the same kind. Free.

No side effects.

Use when:
- They want a title or song to start later or earlier.
- They want a clip on a different layer. Pass trackId.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| itemId | yes | Clip id from edit_read_timeline. |
| startSec | no | New start, in seconds. Omit to keep the start when only changing track. |
| trackId | no | Track to move it onto. Must be the same kind (visual, text, audio). |

### edit_add_music

**Add music.** Lay a song, a sound effect, or an attached audio file on the audio track. Free.

No side effects.

Use when:
- They want music under the cut. Use a song id, an upload key, or the attached audio.
- They want a sound effect at a moment. Pass role sfx, startSec, and the upload key; sfx defaults to full volume and no fades.

Don't use when:
- They want a new music video from scratch. Use make_music_video.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| songId | no | Song id from list_songs or compose_song. |
| mediaKey | no | Upload key for an audio file. Omit to use the attached audio. |
| startSec | no | When the song starts, in seconds. Defaults to 0. |
| volume | no | Loudness from 0 to 2. Defaults to 0.35. |
| fadeInSec | no | Fade in, in seconds. |
| fadeOutSec | no | Fade out, in seconds. |
| seconds | no | Length when the file's length is unknown. |
| role | no | music (default) or sfx. |
| durationSec | no | Play only this many seconds of it. Left out, music stops with the picture. |
| sourceStartSec | no | Where in the song to start, such as its chorus, in seconds of the file. |

### edit_set_volume

**Set volume.** Change a clip's volume, or mute a track. Free. Turn down the Voiceover clip, or set an older mixed video clip to 0.

No side effects.

Use when:
- The song or the Voiceover clip is too loud, or they want a track silent.
- sound.kind is mixed. Set sound.videoItemId to volume 0. That silences the whole older clip.

Don't use when:
- They want the voice gone and a Voiceover clip is on the Audio track. Use edit_remove. Do not start a new video.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| itemId | no | Audio or video clip id. |
| trackId | no | Track id to mute or unmute. |
| volume | no | Loudness from 0 to 2. |
| muted | no | With trackId: true mutes, false unmutes. Defaults to true. |

### edit_add_captions

**Add captions.** Put the spoken words on screen as timed text. Uses the video's script, or a transcript. Free.

Long-running.

Use when:
- They want captions on the open project.

Don't use when:
- There is no project yet. add_captions makes a new captioned video and spends credits.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |

### edit_make_cut

**Make a cut.** Join two neighboring clips with any kind of cut: straight, J-cut, L-cut, or one of 19 transitions. Free.

No side effects.

Use when:
- j: the next shot is heard before it is seen. l: the last shot is still heard after the picture changes. Both separate the sound for you.
- fade is a dissolve. dip-black and dip-white go through a color. flash, whip, push, slide, cover, wipe, soft-wipe, iris, clock, split, spin, zoom, cross-zoom, blur, glitch and light-leak are the rest.
- straight takes any cut back to a plain one and closes the gap.
- Two neighboring sounds can be joined with fade.

Don't use when:
- Only one clip should fade in or out, such as at the very start or end. Use edit_set_transition.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| firstId | yes | The earlier clip. |
| secondId | yes | The clip after it, on the same track. |
| kind | yes | The kind of cut. |
| seconds | no | How long the sound leads or trails (default 0.5), or the transition lasts (each has its usual length). |
| direction | no | Which way it moves, for push, slide, cover, whip, wipe, soft-wipe and split. |
| method | no | handles uses spare footage and keeps the video's length. overlap slides the later clip under the earlier one, so the video gets shorter. auto picks handles when there is enough spare footage. |

### edit_adjust_cut

**Adjust a cut.** The four trims editors use to fix a cut: ripple, roll, slip and slide. Sound, captions and titles stay in place with the picture. Free.

No side effects.

Use when:
- ripple: make a clip longer or shorter at one edge, and everything after moves to match.
- roll: move the cut between two clips earlier or later. Nothing else moves.
- slip: show an earlier or later part of the same footage in the same place.
- slide: move a clip between its neighbors, which get longer and shorter to fit.

Don't use when:
- An edge should move and leave a gap. Use edit_trim.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| trim | yes | Which trim. |
| itemId | yes | The clip to trim. For roll, the one before the cut. |
| nextId | no | For roll: the clip after the cut. Left out, the next one on the track. |
| edge | no | For ripple: which edge. Defaults to end. |
| bySec | yes | How far. ripple and roll: above 0 moves the edge or cut later. slip: above 0 shows later footage. slide: above 0 moves the clip later. |

### edit_cut_range

**Cut time out.** Take one or more stretches of time out of every track at once, and close the gaps. Free.

No side effects.

Use when:
- Removing pauses, mistakes, filler, or whole sections in one call. All the times are as the timeline is now, so they don't shift under each other.
- Music plays on through the cut. cutMusic true cuts it too.
- close false lifts the footage out and leaves the gap. trackIds limits it to some tracks.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| ranges | yes | The stretches to take out. |
| close | no | Close the gaps. Defaults to true. |
| cutMusic | no | Cut the music as well. Defaults to false. |
| trackIds | no | Only these tracks. Left out, all of them. |

### edit_insert_gap

**Open up time.** Push everything from a moment on later, to make room. Free.

No side effects.

Use when:
- You need room for a title card, a pause, or a clip. For a clip, edit_add_media with placement insert does it in one step.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| atSec | yes | Where the time opens, in seconds of the timeline. |
| seconds | yes | How much room to make. |

### edit_reorder_shots

**Put the shots in another order.** Reorder the shots of the main track, back to back. Each one takes its separated sound, captions and titles along. Music stays. Free.

No side effects.

Use when:
- The story works better in another order: the strongest moment first, a cold open, a flashback.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| itemIds | yes | Clip ids of the main track in the order you want. Any you leave out follow in their old order. |

### edit_set_speed

**Speed, ramps and reverse.** Play a clip faster, slower or backwards, slide its speed from one value to another, or make it fit a length. Free.

No side effects.

Use when:
- speed 0.5 is half speed, 2 is double. fitSec picks the speed that makes the clip exactly that long.
- speedTo ramps evenly from speed to speedTo over the clip.
- points is a real speed ramp: normal, slow on the hit, normal again. The speed slides between points, and the clip becomes a few pieces that play as one.
- Everything after the clip moves to match its new length, and captions over it stretch with it.

Don't use when:
- Slow motion below 0.5 on ordinary footage: frames repeat, so it looks stepped.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| itemId | yes | Video or audio clip id. Audio can only take speed and fitSec. |
| speed | no | 1 is as filmed. |
| speedTo | no | The speed at the clip's end. The clip then plays without its own sound. |
| fitSec | no | Make the clip this long by changing its speed. |
| reverse | no | Play it backwards, without its own sound. false puts it back. |
| points | no | Speeds at moments of the clip, as the timeline is now. |

### edit_freeze_frame

**Freeze a frame.** Stop the picture on one frame for a while, then carry on. Everything after moves later. Free.

No side effects.

Use when:
- Naming a character, a punchline, holding the last frame under a closing title, or making a shot long enough for a line.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| itemId | yes | Video clip id. |
| atSec | no | The frame to hold, in seconds of the timeline. Left out, the clip's last frame. |
| seconds | no | How long it holds. Defaults to 1.5. |

### edit_keyframes

**Animate a clip.** Move, zoom, turn or fade a video, picture or text clip through points you set, with easing. Free.

No side effects.

Use when:
- A camera move that follows something, a picture flying in, text that drifts, a fade to half strength.
- Give only what changes. A value you leave out of a point keeps going between the points that have it.

Don't use when:
- It is one plain zoom. edit_punch_in or edit_set_image_motion is quicker.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| itemId | yes | Video, picture or text clip id. |
| keyframes | yes | The points. An empty list removes the animation. |
| add | no | Keep the points already there. Defaults to false, which replaces them. |

### edit_punch_in

**Punch in.** Go closer on part of a shot for a while: as a hard cut, a slow push, or a quick snap. Free.

No side effects.

Use when:
- Making one take look like two cameras, hiding a jump cut, or stressing a word or a reaction.
- cut jumps to the closer size, smooth pushes in slowly over the time, snap gets there in a fifth of a second.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| itemId | yes | Video or picture clip id. |
| scale | no | How much closer. Defaults to 1.25. Above 1.5 starts to look soft. |
| startSec | no | When it goes in, in seconds of the timeline. Defaults to the clip's start. |
| endSec | no | When it goes back out. Defaults to the clip's end. |
| x | no | What to go closer on, percent of the picture from the left. 50 is the middle. |
| y | no | Percent from the top. Faces are often at 30 to 40. |
| style | no | Defaults to cut. |

### edit_split_screen

**Split screen.** Show 2 to 4 clips at the same time: side by side, stacked, in a grid, or one in a corner of another. Free.

No side effects.

Use when:
- Two sides of a call, before and after, a reaction in the corner, several things at once.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| itemIds | yes | Clip ids in the order they fill the layout. They all start with the first. |
| layout | yes | In the inset layouts the first clip stays full and the second goes in the corner. |
| gap | no | Space between the pictures, percent of the frame. Defaults to 0. |
| radius | no | Rounded corners. 50 makes a square inset round. |
| insetSize | no | Size of the corner picture, percent of the frame. Defaults to 32. |

### edit_set_region

**Put a clip in a box.** Show a video or picture clip in one part of the frame, with rounded corners if you like, or back at full size. Free.

No side effects.

Use when:
- A picture-in-picture at an exact place, a shape split screen doesn't offer, or making video smaller than the frame.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| itemId | yes | Video or picture clip id. |
| x | no | Left edge, percent of the frame. |
| y | no | Top edge, percent of the frame. |
| width | no | Percent of the frame. |
| height | no | Percent of the frame. |
| radius | no | Rounded corners, percent of the shorter side. |
| reset | no | Fill the frame again. |

### edit_set_levels

**Ride the volume.** Draw a volume line on a clip, so it gets louder and quieter where you say. Free.

No side effects.

Use when:
- Music that swells at the end, a dip under one line, a loud word brought down, a pulled-out silence before a hit.

Don't use when:
- The music should drop under all the speech. Use edit_duck.
- The whole clip is too loud or quiet. Use edit_set_audio.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| itemId | yes | Audio or video clip id. |
| points | yes | The volume slides in a straight line between points. An empty list removes the line. |

### edit_duck

**Duck the music.** Bring the music down while people talk, and back up between lines. Free.

No side effects.

Use when:
- There is music under speech. It follows the captions, or else every clip with its own sound, or the ranges you pass.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| itemIds | no | The clips to bring down. Defaults to all music. |
| byDb | no | How far down. Defaults to 12. |
| attackSec | no | How long the drop takes, ending as the words start. Defaults to 0.25. |
| releaseSec | no | How long the rise takes. Defaults to 0.6. |
| ranges | no | When someone talks, if you know better. |

### edit_set_markers

**Markers and beats.** Mark moments on the timeline, or lay a grid of beats from a song's tempo. Nothing is drawn on the video. Free.

No side effects.

Use when:
- Before cutting to music, or to keep notes on where things happen. edit_read_timeline lists them.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| add | no | Markers to add. |
| bpm | no | Adds a beat marker on every beat of this tempo. analyze_media measures it. |
| firstBeatSec | no | When the first beat falls on the timeline. Defaults to 0. |
| every | no | Only every nth beat. 4 is once a bar in most songs. |
| clear | no | Remove markers first. |

### edit_fit_to_beats

**Cut on the beat.** Trim the shots of the main track so that every cut lands on a beat. Free.

No side effects.

Use when:
- A montage, a music video, or a fast promo. Uses the tempo you pass, or the beat markers on the timeline.

Don't use when:
- There is speech in the shots: it trims their ends, and would cut words off.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| bpm | no | The song's tempo. Left out, the beat markers are used. |
| firstBeatSec | no | When the first beat falls on the timeline. Defaults to 0. |
| every | no | Cut only on every nth beat. Defaults to 1. |
| shortestSec | no | No shot gets shorter than this. Defaults to 0.4. |

### edit_set_finish

**Finish the whole video.** Settings for the whole video: cinema bars, film grain, the color behind the pictures, and the loudness of the export. Free.

No side effects.

Use when:
- A wide cinema shape inside the frame, a touch of grain, black behind fades, or bringing the sound to the level platforms play at.
- Only what you pass changes. none or 0 turns one off.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| letterbox | no | Shape of the picture between the bars. 2.39 is wide cinema, 1.85 is standard cinema. |
| grain | no | Film grain. 10 to 25 is subtle. |
| background | no | CSS color shown where there is no picture, such as #000000. none puts the usual one back. |
| loudness | no | LUFS the export is brought to. -14 suits social video, -16 podcasts, -23 European TV. none leaves the mix as it is. |

### edit_check

**Check the edit.** An instant look for mistakes in an edit: gaps, flash frames, sound out of sync, silence, text too fast to read, and the kind and rhythm of every cut. Free.

Read only.

Use when:
- After every round of edits and always before export_edit. Fix the errors, look at the warnings, and use your judgement on the tips.
- It reads the timeline only. To see and hear the edit, use edit_review.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |

### edit_review

**See and hear the edit.** Draws the edit as a contact sheet of frames around every cut, with its sound as a waveform, loudness, silences and peaks. Takes a minute or two. Free.

Read only. Long-running.

MCP only.

Use when:
- You want to see what you made before calling it done: does each cut work, is anything covered, is the text readable?
- Pass startSec and endSec to look closely at one part.
- It returns a reviewId. Call get_edit_review until it is ready.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| startSec | no | Only from here. Defaults to the start. |
| endSec | no | Only to here. Defaults to the end. |
| frames | no | How many frames to draw. Defaults to enough for each cut, 24 at most. |

### analyze_media

**Look at raw footage or music.** Studies one file before you cut it: frames through it, where its shots change, its silences, its loudness, and the tempo and beats of music. Takes a minute or two. Free.

Read only. Long-running.

MCP only.

Use when:
- Before the first cut, for every clip and song you plan to use, so that you choose moments you have seen.
- Times in the answer are seconds of the file. Use them as sourceStartSec in edit_add_media.
- It returns a reviewId. Call get_edit_review until it is ready.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| videoId | no | A finished video from list_my_videos. |
| mediaKey | no | Or the upload key of a video or audio file. |
| songId | no | Or a song from list_songs. |
| frames | no | How many frames to draw. Defaults to 16. |

### read_editing_playbook

**Read the editing playbook.** How to edit like a professional with these tools: every cut, transition, trim, speed change, sound and text option, when to use each one, and the exact call. Free.

Read only.

Use when:
- Before you edit, and whenever you aren't sure which cut, length, sound level or order to use.
- No arguments: the list of chapters and topics. topics: full entries by id. chapter: a whole chapter. search: words such as j-cut, trailer, or music too loud.
- Recipes by kind of scene are in the chapters scenes and short-form. symptoms and sound-problems turn a complaint into a fix.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| topics | no | Ids of entries to read in full, such as j-cut or dialogue-scene. |
| chapter | no | A whole chapter. |
| search | no | Plain words to look for. |

### get_edit_review

**Read a review.** The result of edit_review or analyze_media: the pictures, and the measurements of picture and sound. Free.

Read only.

MCP only.

Use when:
- You started a review and need its result. If it isn't ready, wait about 15 seconds and ask again.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| reviewId | yes | The reviewId edit_review or analyze_media returned. |

### edit_set_project

**Rename or reshape.** Rename an edit timeline or change its frame (9:16, 1:1, 16:9). Free.

No side effects.

Use when:
- They want a different title or aspect ratio for the edit.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| title | no | New project title. |
| format | no | New frame. Clips keep their framing; check with edit_read_timeline. |

### edit_add_track

**Add a track.** Add a visual, text, or audio track (a layer). Free.

No side effects.

Use when:
- They want another layer: a picture-in-picture, a second title row, or music and sound effects on separate lanes.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| kind | yes | visual for video and pictures, text for titles, audio for sound. |
| name | no | Track name. |
| index | no | Position in the track list, 0 first. Omit to add at the end. |

### edit_update_track

**Update a track.** Rename a track, or mute, hide, lock, or unlock it. Free.

No side effects.

Use when:
- They want a layer silent, invisible, or protected from changes.
- An edit failed with "This track is locked." Unlock it first, if they agree.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| trackId | yes | Track id from edit_read_timeline. |
| name | no | New name. |
| muted | no | Silence an audio track. |
| hidden | no | Hide a visual or text track. |
| locked | no | Lock or unlock the track. |

### edit_remove_track

**Remove a track.** Delete a track and every clip on it. Free; edit_undo brings it back.

No side effects.

Use when:
- They want a whole layer gone.

Don't use when:
- They want one clip gone. Use edit_remove.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| trackId | yes | Track id from edit_read_timeline. |

### edit_reorder_track

**Reorder a track.** Move a track up or down the list. Later visual tracks draw on top. Free.

No side effects.

Use when:
- A layer should sit above or below another.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| trackId | yes | Track id from edit_read_timeline. |
| index | yes | New position, 0 first. |

### edit_duplicate

**Duplicate a clip.** Copy a clip. The copy goes right after the original unless you say where. Free.

No side effects.

Use when:
- They want a clip, title, or sound repeated.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| itemId | yes | Clip id from edit_read_timeline. |
| startSec | no | Where the copy starts. |
| trackId | no | Track for the copy, same kind. |

### edit_crossfade

**Crossfade two clips.** Overlap two clips on the same track with a fade between them. Free.

No side effects.

Use when:
- They want a smooth blend from one clip into the next.

Don't use when:
- They want any other kind of cut, or the video's length kept. Use edit_make_cut.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| firstId | yes | The earlier clip. |
| secondId | yes | The later clip. |
| seconds | no | Overlap length. Defaults to 0.4. |

### edit_set_transition

**Set a transition.** Set how one clip enters or leaves on its own, such as a fade in from black at the start. Free.

No side effects.

Use when:
- A clip, picture, scene, or title should fade, slide, wipe, or zoom in or out by itself: the first clip, the last one, a layer, a title.

Don't use when:
- It is an audio clip. Use edit_set_audio fades.
- It is between two clips. Use edit_make_cut, which sets both sides and their footage.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| itemId | yes | Clip id from edit_read_timeline. |
| type | yes | The transition, or none to remove it. |
| edge | no | Which end. Defaults to both. |
| seconds | no | Length. Defaults to 0.4. |
| direction | no | Which way it moves, for the types that move. |

### edit_set_transform

**Position and size.** Move, scale, rotate, fit, or fade a video, picture, or text clip on the frame. Free.

No side effects.

Use when:
- They want a picture-in-picture, a zoomed crop, a tilt, or a semi-transparent overlay.
- fillFrame true resets to centred, full size, unrotated.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| itemId | yes | Clip id from edit_read_timeline. |
| x | no | Horizontal offset, percent of the frame width. 0 is centred. |
| y | no | Vertical offset, percent of the frame height. 0 is centred, negative is up. |
| scale | no | Size. 1 fills the frame; 0.4 is a small inset. Video never shrinks below 1. |
| rotation | no | Degrees clockwise. |
| fit | no | cover crops to fill, contain shows the whole picture. |
| opacity | no | 0 invisible to 1 solid. Not for text. |
| fillFrame | no | Reset position, size, and rotation first. |

### edit_style_text

**Style text.** Change the font, size, weight, color, box, alignment, position, and in/out animation of one or more text clips. Free.

No side effects.

Use when:
- They want titles bigger, bolder, a different color or font, without a box, or animated differently.

Don't use when:
- They want every caption restyled. Use edit_style_captions.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| itemIds | yes | Text clip ids from edit_read_timeline. |
| fontFamily | no | CSS font family, e.g. Inter, Georgia, Impact. |
| fontSize | no | Size in pixels on the full-size frame. Titles 60-110, captions 36-48. |
| fontWeight | no | 100 thin to 900 black. 700 is bold. |
| color | no | Text color, e.g. #FFFFFF or rgb(255,200,0). |
| background | no | Box behind the words, e.g. rgba(0,0,0,0.55). null removes the box. |
| align | no | left, center, or right. |
| position | no | Where the words sit: top, center, or bottom. |
| animationIn | no | How the words appear. |
| animationOut | no | How the words leave. |
| uppercase | no | Show it in capitals. |
| italic | no | True slants the letters. |
| letterSpacing | no | Extra space between letters, in pixels. Cinema titles use 6 to 20. |
| outline | no | A line around the letters, in pixels. It keeps words readable over any picture. null removes it. |
| shadow | no | CSS text-shadow, e.g. "0 4px 18px rgba(0,0,0,0.6)". null removes it. |
| radius | no | Rounded corners of the box behind the words, in pixels. |

### edit_style_captions

**Style captions.** Restyle every caption at once: font, size, color, box, position, animation. Free.

No side effects.

Use when:
- They want the captions bigger, higher, yellow, without a box, and so on.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| fontFamily | no | CSS font family, e.g. Inter, Georgia, Impact. |
| fontSize | no | Size in pixels on the full-size frame. Titles 60-110, captions 36-48. |
| fontWeight | no | 100 thin to 900 black. 700 is bold. |
| color | no | Text color, e.g. #FFFFFF or rgb(255,200,0). |
| background | no | Box behind the words, e.g. rgba(0,0,0,0.55). null removes the box. |
| align | no | left, center, or right. |
| position | no | Where the words sit: top, center, or bottom. |
| animationIn | no | How the words appear. |
| animationOut | no | How the words leave. |
| uppercase | no | Show it in capitals. |
| italic | no | True slants the letters. |
| letterSpacing | no | Extra space between letters, in pixels. Cinema titles use 6 to 20. |
| outline | no | A line around the letters, in pixels. It keeps words readable over any picture. null removes it. |
| shadow | no | CSS text-shadow, e.g. "0 4px 18px rgba(0,0,0,0.6)". null removes it. |
| radius | no | Rounded corners of the box behind the words, in pixels. |

### edit_caption_preset

**Caption style preset.** Give every caption a ready-made look, like a creator's captions: font, colors, the spoken word lit up, words per line. Free.

No side effects.

Use when:
- They want the captions to look like a style: bold-caps (Bold), yellow-pop (Yellow pop), green-word (Green word), red-box (Red box), white-pill (Pill), karaoke (Karaoke), word-reveal (Word by word), elegant (Elegant), elegant-gold (Elegant gold), tall-caps (Tall caps), impact (Impact), comic (Comic), marker (Marker), neon (Neon), sing-along (Sing-along), lower-third (Lower third), headline (Headline), soft-card (Soft card), one-word (One word), subtle (Subtle).
- yellow-pop, green-word, red-box, and impact light up each word as it is said. karaoke and sing-along dim the words still to come. word-reveal shows words as they are said. one-word shows one word at a time.
- Timed captions are re-cut into lines of the preset's length. Other titles are left alone.

Don't use when:
- There are no captions yet. Use edit_add_captions first.
- They want one part changed, like only the color or the size. Use edit_style_captions.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| presetId | yes | The caption look. |

### edit_remove_captions

**Remove captions.** Delete every caption, keeping other titles. Free; edit_undo brings them back.

No side effects.

Use when:
- They want the captions gone, or want to add them again with a different style.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |

### edit_set_audio

**Set sound.** Change a clip's volume, fade its sound in or out, or mark an audio clip as music, sfx, or voice. Free.

No side effects.

Use when:
- The music should fade out at the end, a sound effect is too quiet, or a cut clicks.
- A fade of 0.03 to 0.1 s on both sides of a cut hides a click or a jump in background noise.

Don't use when:
- The level should change along the way. Use edit_set_levels, or edit_duck for music under speech.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| itemId | yes | Audio or video clip id from edit_read_timeline. |
| volume | no | 0 silent, 1 as recorded, 2 double. |
| fadeInSec | no | The sound fades in over this long. Not the picture. |
| fadeOutSec | no | The sound fades out over this long. Not the picture. |
| role | no | music, sfx, or voice. Audio clips only. |

### edit_separate_sound

**Separate sound from video.** Put a video clip's sound on an audio track as its own clip, in sync, so picture and sound move and trim apart. Free.

No side effects.

Use when:
- The sound should be trimmed, moved or kept apart from its picture: a voice carried over other pictures, a sound used somewhere else, a mistake cut from only one of them.

Don't use when:
- They want a J-cut or an L-cut. edit_make_cut does it in one step.
- They only want it quieter or silent. Use edit_set_volume.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| itemId | yes | Video clip id from edit_read_timeline. The result's second changed id is the new sound clip. |

### edit_set_image_motion

**Camera move on a clip.** Give a picture or video clip a slow zoom or pan, or stop it. Free.

No side effects.

Use when:
- A clip should feel alive: Ken Burns zoom in, pan left, and so on.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| itemId | yes | Picture or video clip id from edit_read_timeline. |
| motion | yes | The move, or none. |
| amount | no | How far it travels, as a share of the frame. Defaults to 0.12. |

### edit_crop

**Crop a clip.** Keep only part of a video or picture clip's image, by shape or by an exact box, or undo the crop. The part that's kept fills the frame. Free.

No side effects.

Use when:
- They want the edges, a watermark, or a person cut out of the shot, or one part of it shown larger.
- ratio keeps the largest middle part of that shape. x, y, width and height pick an exact part, in percent of the original image.
- fit contain shows the whole crop, with empty space around it, instead of filling the frame.

Don't use when:
- They want it shorter. Use edit_trim.
- They want the finished video in another shape. Use edit_set_project.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| itemId | yes | Video or picture clip id from edit_read_timeline. |
| ratio | no | Shape to keep, from the middle. Leave out to pass a box. |
| x | no | Left edge of the part to keep, percent of the image's width. |
| y | no | Top edge of the part to keep, percent of the image's height. |
| width | no | Width to keep, percent of the image's width. |
| height | no | Height to keep, percent of the image's height. |
| fit | no | cover fills the frame with the crop, contain shows all of it. |
| reset | no | Show the whole image again. |

### edit_set_effects

**Effects on clips.** Grade and treat video and picture clips: color looks, exposure and color, blur, vignette, mirror, green screen, blend modes, and movement such as handheld, shake or glitch. Free.

No side effects.

Use when:
- They want it black and white, vintage, warmer, brighter, blurred, flipped, or with a glitch or shake.
- Only what you pass changes. 0, none or false turns one thing off; reset true clears the rest first.
- For an effect on part of a clip, edit_split it first.
- To match two shots, change brightness, contrast, warmth and tint on one until an edit_review shows them alike. Put a look on afterwards, on all of them.

Don't use when:
- They want a slow zoom or pan. Use edit_set_image_motion.
- They want a fade between clips. Use edit_make_cut.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| itemIds | no | Video or picture clip ids from edit_read_timeline. Omit for every one of them. |
| look | no | A ready-made color look. cinematic is teal and orange, film is a soft print, bleach is harsh and gray, bw is black and white, noir is high-contrast black and white. |
| brightness | no | 0 is unchanged. |
| contrast | no | 0 is unchanged. |
| saturation | no | 0 is unchanged, -100 is grey. |
| warmth | no | Below 0 is cooler, above 0 warmer. |
| tint | no | Below 0 is greener, above 0 more magenta. |
| shadows | no | The dark half only. Above 0 opens it up. |
| highlights | no | The bright half only. Below 0 calms a blown sky. |
| fade | no | Lifts black to gray, like an old print. |
| blur | no | 0 is sharp. |
| vignette | no | How dark the corners get. |
| mirror | no | Flip left to right. |
| movement | no | Movement that runs for the whole clip. |
| key | no | Make a green or blue screen see-through, so the layer under it shows. |
| keyStrength | no | How much of the screen color goes. Defaults to 50. |
| blend | no | How the clip mixes with the layers under it. screen for light leaks and fire on black, multiply for paper and ink. |
| reset | no | Clear every effect first. |

### edit_add_media

**Add a picture, clip, or sound.** Put an uploaded picture, video, or audio file, or one of their finished videos, on the timeline. Free.

No side effects.

Use when:
- They want a B-roll clip, a logo, a picture, or a sound placed at a time, or another of their videos joined on.
- Get a key with list_uploads or import_media_from_url, or a videoId from list_my_videos.

Don't use when:
- It is a song or background music. edit_add_music sets music defaults.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| mediaKey | no | Upload key of a picture, video, or audio file. |
| videoId | no | A finished video from list_my_videos, placed as a clip. |
| placement | no | Videos and pictures: end joins it after the last clip; over covers the video from startSec, on a layer above it; insert opens the main track at startSec and pushes the rest later. |
| sourceStartSec | no | Where in the file to start, in seconds of the file. With durationSec it picks the exact part to use. |
| startSec | no | Where it starts. Defaults to 0. Not used with placement end. |
| durationSec | no | How long it shows. Pictures default to 3 s; clips and sounds to their length. |
| trackId | no | Track to put it on, instead of placement. Defaults to the first unlocked track of the right kind. |
| role | no | For audio: music, sfx, or voice. |

### edit_replace_media

**Replace a clip's file.** Swap the file a clip shows or plays for another one, keeping its place, length, move, look and transitions. Free.

No side effects.

Use when:
- A better take, a new version of a shot, or another picture should stand exactly where this one does.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| itemId | yes | Video, picture or audio clip id from edit_read_timeline. |
| mediaKey | no | Upload key of a file of the same kind. |
| videoId | no | Or a finished video from list_my_videos. |
| sourceStartSec | no | Where in the new file to start. |

### edit_plan_shots

**Plan new shots for the end.** Plan and price new shots that carry the video on from the last frame of the timeline, with the same character, look and model. Free; nothing is filmed.

Read only.

Use when:
- They want the video to go on: more beats, more lines, a new ending.
- Write it like a skit: [what the character does] then the line they say, one beat per shot. A beat with no line, or a video with no character, sets the last frame in motion as described.
- Show them the plan and credits, then film it with edit_add_shot, passing the same script and the plan's shots.

Don't use when:
- They want a clip they already have. Use edit_add_media.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| script | yes | What happens next: [action] then the line, one beat per shot. |
| model | no | Video model id from list_models. Defaults to the one the video was made with. |

### edit_add_shot

**Film new shots at the end.** Film the shots edit_plan_shots planned. The first starts on the last frame of the timeline; the finished shots are added to the end of the main track on their own. Spends credits. Long-running.

Spends credits. Long-running. Needs approval at 200 credits or more.

Use when:
- They approved a plan from edit_plan_shots. Pass the same script, model and its shots.
- Poll get_video with the jobId. When it's ready the shots are already on the timeline; edit_read_timeline shows them.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| script | yes | The same script edit_plan_shots planned. |
| model | no | The modelId edit_plan_shots returned. |
| plan | no | The shots edit_plan_shots returned, unchanged or edited. Omit for a shot with no lines. |

### edit_batch

**Several edits at once.** Apply a list of edits in order as one change, so they land together and undo together. Free.

No side effects.

Use when:
- You have several edits planned, e.g. trim three clips and restyle the titles.
- Each op names an edit tool and its arguments, without projectId.
- An op can use a clip an earlier op made or changed: "$2" is the first clip of op 2, "$2.3" its third, "$2.last" its last. Split a clip in op 1 and its right half is "$1.2".

Don't use when:
- Adding captions. Call edit_add_captions on its own, after the cut is settled.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| ops | yes | Edits to apply, in order. If any fails, none are saved. |

### edit_undo

**Undo the last edit.** Put the timeline back to how it was before the last agent edit. Free.

No side effects.

Use when:
- They don't like the last change, or an edit went wrong.

Don't use when:
- They want an older version. Use edit_list_revisions and edit_restore_revision.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |

### edit_list_revisions

**List edit history.** List saved versions of the timeline, newest first, with what changed. Free.

Read only.

Use when:
- They want to go back further than one undo, or see what changed.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |

### edit_restore_revision

**Restore a version.** Put back a saved version from edit_list_revisions. The current timeline is kept as a version too. Free.

No side effects.

Use when:
- They want the edit as it was at an earlier point.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |
| revisionId | yes | Revision id from edit_list_revisions. |

### edit_revert_to_original

**Revert to the original.** Throw away every edit and rebuild the timeline from the source video. edit_undo can still bring the edits back.

Destructive. Needs approval.

Use when:
- They want to start the edit over from the generated video.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | no | Edit timeline id, from open_in_editor or list_my_edits. Omit it in the Coach chat; the open edit is used. |

### list_my_edits

**List edits.** List the edit timelines in the video editor, newest change first.

Read only.

MCP only.

Use when:
- You need the projectId of an edit made earlier, before calling an edit_* tool or export_edit.

Don't use when:
- They mean a PoliVid project that keeps videos and characters apart. Use list_projects.

Inputs:
- None.

### save_edit_as_draft

**Save an edit as a new draft.** Copy an edit timeline into a new edit, and return the new projectId. The first edit is not changed. Free.

No side effects.

MCP only.

Use when:
- They want to keep a cut, or try another version, without changing the edit they have.
- They ask to save an edit as a draft or as a new video. export_edit then renders the draft as its own video.

Don't use when:
- They want a second copy of one clip. Use edit_duplicate.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | yes | Edit timeline id, from open_in_editor or list_my_edits. |
| title | no | Name for the draft. Omit it to use the edit's name with (draft) after it. |

### delete_edit

**Delete an edit.** Delete an edit timeline and its history. The video it came from and anything exported from it stay.

Destructive. Needs approval.

MCP only.

Use when:
- They asked to delete that edit.

Don't use when:
- They want the original cut back. Use edit_revert_to_original.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | yes | Edit timeline id from list_my_edits. |

## Account

### get_credit_balance

**Credit balance.** Read remaining credits.

Read only.

Use when:
- The person asks what they can afford, or you are about to propose a video that spends credits.

Inputs:
- None.

### estimate_credits

**Estimate credits.** Estimate credits for a Create video or an existing staged production.

Read only.

Use when:
- You are writing a brief and want a price before they approve.
- They ask what a production will cost. Pass its productionId.
- To compare models or media, call it once per option. It is free.

Don't use when:
- You are only checking the balance. Use get_credit_balance.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| tool | no | Name of any tool that spends credits, e.g. make_prompt_video. Pass its arguments in arguments to get the exact price that call would hold. |
| arguments | no | The arguments you would send to that tool. |
| mode | no | Create mode to price. Ignored when tool or productionId is set. |
| tier | no | Quality: low, pro, or ultra. Defaults to pro when omitted. |
| model | no | Footage model id from list_models. Overrides the model the tier would pick. Check its clip lengths, reference-picture support, and price in list_models first. |
| media | no | video, stills, or loop. Stills and loop are much cheaper than filming. |
| length | no | Seconds to price for a Create video. Required unless tool or productionId is set. |
| cuts | no | Your own shot list, in order. Sets the number of shots and each one's length and camera, and skips the automatic planner. The seconds should add up to length. |
| productionId | no | Existing production to price. |

Examples:

> How many credits is a 30 second pro reel?

```json
{"mode":"prompt","tier":"pro","length":30}
```

## Projects

### list_projects

**List projects.** List the account's projects, with how many videos and characters each has.

Read only.

MCP only.

Use when:
- The person names a project, client, or brand, and you need its id or exact name.
- Before working somewhere other than the main workspace.

Don't use when:
- You want the timelines of the video editor. Use list_my_edits.

Inputs:
- None.

Examples:

> Which projects do I have?

```json
{}
```

### create_project

**Create a project.** Make an empty project with its own characters, videos, uploads, songs, presets, and edits. Credits are shared with the account.

No side effects.

MCP only.

Use when:
- They want work kept apart, such as for another client, brand, or show.

Don't use when:
- A project with that name exists. Pass it as project on the other tools.
- They only want a new video. The account can keep 50 projects.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| name | yes | Project name, at most 60 characters. Each one is unique in the account. |

Examples:

> Start a project for Acme.

```json
{"name":"Acme"}
```

### rename_project

**Rename a project.** Give a project a new name. Its id and everything in it stay the same.

No side effects.

MCP only.

Use when:
- They want a project called something else.

Don't use when:
- They mean the title of an edit. Use edit_set_project.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| project | yes | Project to rename: its id or exact current name. The main workspace can't be renamed. |
| name | yes | Project name, at most 60 characters. Each one is unique in the account. |

Examples:

> Rename Acme to Acme 2027.

```json
{"project":"Acme","name":"Acme 2027"}
```

### delete_project

**Delete a project.** Delete a project and everything in it: characters, videos, uploads, songs, presets, edits, and productions. Can't be undone.

Destructive. Long-running. Needs approval.

MCP only.

Use when:
- They asked to delete that whole project, by name.

Don't use when:
- They want one thing in it gone. Use delete_video, delete_character, delete_upload, delete_preset, or delete_edit.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| project | yes | Project to delete: its id or exact name. The main workspace can't be deleted. |

### copy_character

**Copy a character.** Copy a saved character, with its pictures, clips, looks, and voice, into another project. Free.

Long-running.

MCP only.

Use when:
- They want someone they already made in a different project. Projects start with no characters.

Don't use when:
- The character should stay the same in both. A copy is separate: later changes to one don't reach the other.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| characterId | yes | Saved character id, from list_characters in the project it is in now. |
| to | yes | Project to copy it into: an id, an exact name, or main. |
| from | no | Project it is in now: an id, an exact name, or main. Omit for the main workspace. |

## Navigate

### app_open_create

**Open Create.** Open the Create form with these settings filled in. Does not spend credits.

Runs in the app.

Use when:
- They want to tweak the form themselves instead of generating now.
- Pass mode so the right Create page opens: prompt, voiceover, motion-graphics, music, avatar, ugc, image, av-to-video, lyrics, or captions.
- Pass referenceKeys so attached pictures are waiting. Pass mediaKey so an attached song or clip is waiting.

Don't use when:
- They already approved a brief. Call the matching make tool instead.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| prompt | yes | Text to put in the prompt box. May be empty when the mode allows it. |
| mode | no | Create mode page to open. Defaults to the prompt page. |
| format | no | Frame. 9:16 for Reels, TikTok, and Shorts. 1:1 for feeds. 16:9 for YouTube. |
| length | no | Length in seconds, from 2 to 90. |
| tier | no | Quality: low, pro, or ultra. Defaults to pro when omitted. |
| presetId | no | Visual preset id from list_presets or suggest_preset. auto lets the model pick. |
| visualDirection | no | Look and shot notes, at most 600 characters. |
| characterId | no | Character id from list_characters: off, studio, or a saved character that has a picture. |
| referenceKeys | no | Upload keys for reference pictures of a person or a look. Copy keys from an attached-pictures note. |
| mediaKey | no | Upload key for a song, photo, or source clip that the mode requires. |

Examples:

> Put this on the form, I'll press generate.

```json
{"prompt":"A cat on a roof at dusk","mode":"prompt","format":"9:16","length":15}
```

### app_open_video

**Open a video.** Open one of the person's videos.

Runs in the app.

Use when:
- They want to watch a video you just queued or one they already have.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| videoId | yes | Video id from list_my_videos or from a make tool result. |

### app_open_production

**Open a production.** Open one of the person's productions.

Runs in the app.

Use when:
- They should review a staged production, answer its questions, or watch its progress.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| productionId | yes | Production id from list_my_productions or start_production. |

### app_open_editor

**Open the editor.** Open an editor project.

Runs in the app.

Use when:
- open_in_editor just returned a projectId and they should land on the timeline.

Don't use when:
- You have not created the project yet. Call open_in_editor first.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| projectId | yes | Editor project id from open_in_editor. |

## Ask

### app_ask_question

**Ask a question.** Ask the person a structured question in the chat.

Read only. Waits for the person.

Use when:
- A choice is a short list, such as format, length, which story, or which character.
- You need at most one or two answers before a storyboard or a brief.

Don't use when:
- You can assume a sensible default and mention it.

Inputs:

| Field | Required | Description |
| --- | --- | --- |
| question | yes | The question, in the person's language. |
| options | no | Up to six choices. Omit for a free-text answer. |

Examples:

> Vertical or horizontal?

```json
{"question":"Which frame?","options":["9:16","16:9","1:1"]}
```
