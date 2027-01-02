# Architecture

> **Scope note (2026-11-27).** The pipeline described here is the original code-drawn one. It now powers the motion-graphics tool only. Filmed videos, including the three primary kinds (UGC ad, talking avatar, skit), go through `queueVideoFromInput` (`lib/video/create-request.ts`), `prepareModeJob` (`lib/video/mode-prepare.ts`) and the worker (`lib/video/worker.ts`).

PoliVid turns a prompt into a short video. Visuals are drawn with code. When the video uses numbers, each one comes from a source. This doc explains how that works and where each piece lives.

## The core rule: the AI arranges, code computes

Diffusion video tools and plain LLM scripts invent numbers. PoliVid's promise is that it never does, so the pipeline is split in two:

1. **Facts come only from sources.** The research step returns facts. Each fact is a value plus the exact URL and sentence it came from.
2. **The AI writes a scene plan, not numbers.** Titles, headlines and narration use `{fact_id}` placeholders, and code fills them in from the fact's value.
3. **A deterministic linter rejects any plan that types a number itself** (four-digit years are the only exception), references an unknown fact, misuses a scene type, or quotes something that isn't a researched verbatim quote. The model gets one repair attempt; then the video fails visibly instead of shipping a wrong number.
4. **Factual videos end with a "Sources" scene**, and the video page lists each fact with its source link and quote.

The contract is the Zod schema in `lib/video/schema.ts`. The linter is `lib/video/lint.ts`.

## Motion Graphics from a voice

The Motion Graphics tool starts from a script, a recording or an idea (`graphicsFrom` on the request). An idea goes through the pipeline below. A script or a recording is made voice first, by `composeGraphics` (`lib/video/graphics/compose.ts`):

1. **Voice.** A recording's sound is used as it is. A script is read word for word by the picked voice (`speakScriptWithWords` in `lib/voice/speak.ts`).
2. **Timing.** Every word gets a start and an end: from the voice service for a script, from ElevenLabs Scribe for a recording.
3. **Design.** Claude Opus 5.6 gets the numbered words and picks scenes, elements and the word each one lands on (`plan.ts`). The person's directions (`visualDirection`) and bracketed notes outrank its own taste: they can name animations, effects, transitions and colors, and it maps them to the lists in `graphic.ts`. It writes no code and no times.
4. **Rules.** `enforceScenes` (`rules.ts`) turns word numbers into frames and drops any number that isn't in the voice or the notes. `fit.ts` sizes everything to the frame.
5. **Render.** Each scene is a `graphic` on a timeline scene item, drawn by `components/video/graphic.tsx` in both the editor and the render.

The voice, the words and the design are kept on the job, so a rerun doesn't pay for them again. The stored model (`GRAPHICS_MODEL`) tells these jobs apart from the brief ones.

## Generation pipeline

```
Create page (components/generator.tsx)
  POST /api/videos  {prompt, format, length}         app/api/videos/route.ts
    auth()                                           signed-in user required (401 otherwise)
    filmMotion (motion-graphics job)                 lib/video/worker.ts (progress + saving)
      runResearch     OpenRouter + web plugin -> facts, quotes, search sources   lib/video/pipeline.ts
      buildScenePlan  structured output -> ScenePlan, lintPlan, 1 repair call    lib/video/pipeline.ts
      check           refuse the plan if the number check still fails
      save            createVideo(userId, record) -> Postgres                    lib/videos.ts
  <- NDJSON stream: {"type":"step",...} per stage, then {"type":"done",...}
  -> redirect to /videos/[id]
```

- **Progress streaming.** The route returns `application/x-ndjson`. The client reads it line by line and lights up each step.
- **Failures are saved too** (`status: "failed"`, with the error and any facts found), so the video page can show what went wrong.
- **Demo mode.** With no `OPENROUTER_API_KEY`, `generateDemo` walks through the same steps and saves the fictional "why sleep matters" sample (`lib/video/demo.ts`). Every frame of it says SAMPLE DATA.
- **Unverified sources.** If a fact's source URL isn't among the URLs the web search actually returned, it's flagged on the sources panel ("Source not in search results, check it"). **Known gap:** with structured output, OpenRouter currently returns no search URLs to the AI SDK (`result.sources` is empty), so this flag never fires yet. Fetching each source page and checking that the number appears is the fix; see "What's next".
- **No DB or auth in the pipeline.** `lib/video/pipeline.ts` holds the model calls and checks, so `npm run try -- "story"` (`scripts/try-pipeline.ts`) can run it from the terminal for prompt tuning.
- **Units are never doubled.** `fillPlaceholders` drops a fact's unit when the narration already says it right after the placeholder ("{sleep_hours} hours").
- **Prompts.** `lib/ai/prompts.ts`: any topic, primary sources first when there are figures, copy numbers exactly.
- **Model.** `lib/ai/openrouter.ts`: `POLIVID_MODEL`, defaulting to `anthropic/claude-opus-5.5`.
- **Durations.** `normalizePlan` always appends the Sources scene and scales scene durations to the chosen length (2/30/60/90s).

## Rendering (Remotion)

| File | Role |
|---|---|
| `components/video/composition.tsx` | The video: background, progress bar, brand mark, SAMPLE DATA badge, one `<Series.Sequence>` per scene, word-by-word captions, and a "Source: domain · period" footer on every scene |
| `components/video/scenes.tsx` | Scene renderers: `hook`, `big_number` (counts up to the exact source value), `bars`, `line` (drawn path; only source values are labeled, with no computed axis ticks), `quote`, `sources` |
| `components/video/theme.ts` | Palette: navy and amber, deliberately free of party red and blue |
| `components/video/remotion-players.tsx` | Remotion `<Player>` and `<Thumbnail>` |
| `components/video/video-player.tsx` | Wrappers that load the above **client-side only** (`next/dynamic`, `ssr: false`), because Remotion reads the clock during render, which Cache Components rejects during prerender |

The preview runs in the browser at no cost. **MP4 export isn't built yet.** The plan is Remotion Lambda rendering the same composition, so preview and export can't drift apart.

Sizes: `9:16` is 1080×1920, `16:9` is 1920×1080, `1:1` is 1080×1080, all at 30 fps (`dimensionsFor`, `FPS` in `lib/video/schema.ts`). Layouts adapt by orientation.

## Auth

**Auth.js v5 (NextAuth)** is configured in `auth.ts`, with endpoints at `app/api/auth/[...nextauth]/route.ts`.

- **Providers:**
  - Google OAuth.
  - Resend magic-link email.
  - Credentials come from env (`AUTH_GOOGLE_*`, and `AUTH_RESEND_KEY` or `RESEND_API_KEY`; see [SETUP.md](SETUP.md)).
- **Database sessions** through the Prisma adapter. The browser holds only an opaque session cookie, so signing out or deleting a `Session` row ends the session immediately.
- **Two layers of protection:**
  1. `proxy.ts` (Next 16's name for middleware) does an *optimistic* check. If there's no session cookie on `/dashboard`, `/create` or `/videos`, it redirects to `/login?callbackUrl=...`. It makes no database call.
  2. `lib/session.ts` `getCurrentUser()` does the *real* check close to the data. Every data read (`lib/videos.ts`) and the generate API route resolve the user themselves.
- **A busy database is not a sign-out.** Auth.js answers "no session" when its database lookup fails. `lib/auth/session-lookup.ts` catches that case and throws `BusyError` (`lib/busy.ts`), so pages show "PoliVid is busy" and retry by themselves (`components/page-error.tsx`), and API routes fail with a 500 and not a 401.
- **Editor previews share one queue** (`lib/editor/preview-loads.ts`): at most four load at once for the whole edit, because each one is a request that needs the database. New preview pictures should go through it.
- **The editor downloads the edit's videos ahead of time** (`lib/editor/clip-store.ts`), one at a time through the same queue, up to 500 MB (150 MB on touch screens). Past that, or when the browser is set to save data, clips stream as they are reached. A clip never changes to its downloaded copy while the preview plays (`components/editor/composition/steady-src.ts`), because that would make it blink.
- **Ownership.** Video reads always filter by the signed-in user's id. `lib/videos.ts` has no function that takes a user id from a caller.
- **Sign-in pages.**
  - `app/login` holds the Google button and email form, and shows Auth.js error codes in plain language.
  - `app/login/check-email` is shown after a magic link is sent.
  - Post-login redirects only accept same-site relative paths (`safeCallbackUrl`).

## Projects

A project keeps its own characters, videos, uploads, songs, presets, productions, edits, and Coach chats. Credits, the plan, sign-in, API keys, and connected apps belong to the account and reach every project.

- **A project is a stand-in account:** a `User` row whose `ownerId` is the real one. Every table and upload path is already kept apart by user id, so acting as the project's id separates everything with no extra filter to forget. Its email ends in `@projects.invalid`, so nobody can sign in to it.
- **`session.user.id` is whose work to read and write.** `auth()` swaps in the open project (`lib/projects/active.ts`), from a cookie checked against `ownerId` on every request. `session.accountId` is who signs in and pays. Use it for Stripe, API keys, connected apps, and anything else about the person. `getCurrentUser()` has both.
- **Credits** (`lib/billing/credits.ts`) take either id and find the account themselves, so the ledger always names the account.
- **Listing people?** Filter `ownerId: null`, or projects show up as users.
- **Links that leave the app** go through `/p/<project>/<path>`, which opens the project and then the page. Use a plain `<a>`, never `next/link`: a prefetch would switch project.
- **Switching** always loads a new page, so nothing cached carries over. `components/projects/project-watcher.tsx` warns a tab when another one switched.
- **Deleting** stops open work first so held credits come back, then removes the row, then the files and unused cloned voices.
- "Project" in the editor's code (`EditProject`, `projectId`) is an older name for an edit timeline.

## Data model

`prisma/schema.prisma`, on Postgres (AWS RDS; setup in [SETUP.md](SETUP.md)):

- `User`, `Account`, `Session`, `VerificationToken`: the standard Auth.js adapter tables.
  - `User.ownerId` marks a row as a project of another account (see Projects).
- `Video`: one row per generation.
  - Scalar columns: `prompt`, `format`, `length`, `status`, `title`, `model`, `demo`, `error`.
  - JSON columns: `facts`, `quotes`, `plan`, `searchSources`. They match the types in `lib/video/schema.ts`, and `createVideo` and `toRecord` in `lib/videos.ts` convert between rows and `VideoRecord`.

## Next.js 16 notes (Cache Components is on)

- **Read request data inside `<Suspense>`.** Anything that reads cookies, the session, `searchParams`, `params` or the database must sit inside a Suspense boundary. Pages keep their static chrome outside it, and data components (`DashboardContent`, `VideoGrid`, `VideoDetail`, `UserMenu`) inside.
- **Dynamic params are awaited low in the tree.** For example `params.then(({ id }) => <VideoDetail id={id} />)` inside Suspense, so the page shell still prerenders.
- **Env reads are request-time.** `connection()` makes the "demo mode" and model indicators read env at request time, so adding a key doesn't need a rebuild.
- **Read the bundled docs first.** Next.js docs ship in `node_modules/next/dist/docs/`; read them before changing framework-level code (see `AGENTS.md`).

## Coach and tools

The Coach is a chat that can call the rest of the product. The tools live in one registry, `lib/tools`, so the model, the chat UI, the generated catalog, and a future MCP endpoint all read the same definitions.

- `lib/tools/defs` describes each tool: name, when to use it, the Zod input, and whether it spends credits, is destructive, or needs approval. This code is safe to import from the browser.
- `lib/tools/handlers` runs the server tools. Each one calls an existing service (`queueVideoFromInput`, `planShotsFromInput`, `generateImage`, and so on) and returns a small JSON result, or `{ error }` when the person can fix the request.
- `lib/coach/tools.ts` turns the registry into AI SDK tools for one turn. Tools marked `legacy` stay registered so old chats still load, but `activeTools` hides them from the model.
- Client tools (`app_open_create`, `app_open_video`, `app_open_production`, `app_open_editor`) finish in the browser. `app_ask_question` and `app_confirm_preset` wait for the person.
- `docs/tools/CATALOG.md` is generated with `npm run tools:docs`. `docs/tools/README.md` is how to add or retire a tool. `docs/tools/MCP.md` is the adapter that is not built yet.

A turn can take up to 10 tool steps, so the Coach can look something up and then act.

## Editing tools and the playbook

- `lib/editor` holds the timeline and everything that changes it, as functions from one timeline to the next. `cuts.ts` has cuts, trims, time in and out, and speed. `arrange.ts` has keyframes, split screens, volume lines, ducking, beats and the finish. `transitions.ts` and `animate.ts` work out each frame, and the export, the player and the paused preview all use them.
- The editor's own controls and the `edit_*` tools call the same functions.
- `check.ts` finds mistakes from the timeline alone. `edit_review` and `analyze_media` queue an `editor-review` job, because looking at frames and measuring sound needs the worker (`review-job.ts`). It costs nothing and holds no credits.
- `lib/playbook` is the editing playbook: what each technique is for and the calls that make it. `/ai-playbook`, `/ai-playbook/playbook.md`, the MCP resource and `read_editing_playbook` all read from it. Its test runs every call against the tools' own inputs, so a changed tool fails there first.
- `components/demos` draws the short demos on the playbook page and in the editor's pickers. They are drawn scenes, not video files, and go through the same transition, effect and finish code as an export. `films/options.ts` has one for each choice in the editor and `films/topics.tsx` one for each playbook topic that can be shown. `lib/editor/demos.test.ts` fails when a new choice, cut, transition or trim has none.

## Folder map

```
app/
  page.tsx                    landing page (static; live demo video)
  login/                      sign-in page, server actions, check-email page
  (app)/layout.tsx            signed-in shell: floating top bar (components/studio/studio-frame.tsx)
  (app)/dashboard/            home: the three primary video kinds, characters, recent videos
  (app)/create/               three-card chooser, and the form for each tool at /create/[mode]
  (app)/tools/                More tools: every tool outside the primary three
  (app)/projects/             create, open, rename, and delete projects
  p/[projectId]/              opens a project, then the page after it
  (app)/videos/               video list and video page (player, sources, script)
  (app)/productions/          staged AI production: plan, generate, review
  (studio)/coach/             Coach chat, full screen, no app sidebar
  api/videos/route.ts         POST: generate a video, streams progress
  api/productions/            create, plan, approve, and resume productions
  api/auth/[...nextauth]/     Auth.js endpoints
auth.ts                       Auth.js config
proxy.ts                      optimistic sign-in redirect
components/
  video/                      Remotion composition, scenes, players
  ui/                         shadcn components (Base UI)
  generator.tsx, prompt-box.tsx, login-form.tsx, ...
lib/
  video/schema.ts             LLM <-> renderer contract (Zod) and shared types
  video/lint.ts               deterministic number and quote checks
  video/format.ts             number formatting and {placeholder} filling
  video/pipeline.ts           model calls + checks (no DB/auth; used by the app and scripts/)
  video/modes.ts              every video mode, and PRIMARY_MODES: the three the app leads with
  video/worker.ts             runs a queued video job: progress, filming, saving
  video/demo.ts               fictional sample video
  production/                 staged production schemas, planner, jobs, adapters
  projects/                   projects: who is acting, lookup, delete, copying a character
  tools/                      Coach and MCP tool registry, handlers, generated catalog source
  coach/                      Coach turn, instructions, and the thin AI SDK adapter
  ai/openrouter.ts, ai/prompts.ts
  db.ts, session.ts, videos.ts
prisma/schema.prisma
scripts/try-pipeline.ts       run the pipeline from the terminal (npm run try)
docs/                         PLAN.md, SETUP.md, ARCHITECTURE.md, PRODUCTION.md, tools/
```

## What's next

1. **MP4 export** via Remotion Lambda, triggered from the video page; the button is a placeholder today.
2. **Voiceover:** TTS per scene with word timestamps driving the captions, plus recording your own narration.
3. **Stronger verification:** fetch each source page and confirm the number and quote appear in it. Today the search-URL check is the only automated source check, and it's inactive (see "Unverified sources" above).
4. **Editing:** change narration (re-linted), reorder or delete scenes, brand kit.
5. **Payments** (Stripe) and plan limits.
