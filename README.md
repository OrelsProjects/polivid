# PoliVid

PoliVid makes short videos of a character talking or acting to camera. You pick a character, write what they say, and PoliVid films it.

**Current focus (since 2026-11-27): three kinds of video.**

| Kind | What it is | Filmed with |
|---|---|---|
| UGC | Your character talks to camera like a creator, lip-synced. Pictures of a product, a place or an outfit can go with the direction | HeyGen Avatar 6 |
| Talking Avatar | A photo or a saved character says your script to camera, lip-synced | HeyGen Avatar 6 |
| Skit | Your character acts out a script, one shot per beat, in their own voice | Kling 4.0 |

These three lead the top bar, the home screen and Create. The list lives in one place, `PRIMARY_MODES` in `lib/video/modes.ts`. Every other tool (prompt to video, voiceover, motion graphics, music, captions, character swap, Productions, the Coach) still works and sits under **More tools** (`/tools`).

WriteStack makes the same three kinds for its own users through the partner API: [docs/partners/API.md](docs/partners/API.md).

## Quick start

```bash
npm install
cp .env.example .env.local   # then fill it in; see docs/SETUP.md
npm run db:push              # create the tables in Postgres
npm run dev                  # http://localhost:3100
```

Without `OPENROUTER_API_KEY` the app runs in **demo mode**, where every generated video uses fictional sample data that is labeled as such. Sign-in still needs the database plus Google or Resend. Paid plans and credit top-ups need `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`.

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Dev server on port 3100 (WriteStack uses 3000) |
| `npm run stripe:listen` | Forward Stripe test webhooks to PoliVid (`localhost:3100`, not 3000) |
| `npm run build` / `npm start` | Production build and server |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint |
| `npm run db:push` | Sync `prisma/schema.prisma` to the database (early development) |
| `npm run db:migrate` | Create and apply a migration (once the schema settles) |
| `npm run db:studio` | Browse the database in Prisma Studio |
| `npm run try -- "story"` | Run the generation pipeline in the terminal (no app or DB needed; spends OpenRouter credits) |
| `npm test` | Run `node:test` files under `lib/` |
| `npm run verify:capabilities` | Check which production models OpenRouter currently lists |

## Docs

- [docs/PRD.md](docs/PRD.md): what we are building: users, principles, screens, video spec, requirements, milestones.
- [docs/partners/API.md](docs/partners/API.md): the signed API WriteStack uses to make videos for its users.
- [docs/tools/README.md](docs/tools/README.md): the tool registry behind the Coach and the MCP server.
- [docs/SETUP.md](docs/SETUP.md): every environment variable and where to get it (Postgres, Google, Resend, OpenRouter).
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the app is built (pipeline, rendering, auth, data model, folder map).
- [docs/PRODUCTION.md](docs/PRODUCTION.md): staged AI production pipeline, models, and credentials.
- [docs/PLAN.md](docs/PLAN.md): product and go-to-market plan.

## Stack

Next.js 16 (App Router, Cache Components) · React 19 · Tailwind 4 + shadcn (Base UI) · Remotion 4 (video) · AI SDK 7 + OpenRouter · Auth.js v5 (Google + Resend) · Prisma 6 + Postgres on AWS RDS.

## Status

Built: sign-in, the three primary video kinds, saved characters with looks and voices, ready-made presenters (set up in [docs/SETUP.md](docs/SETUP.md), section 7), layout styles and caption looks for finished videos, a timeline editor, credits and paid plans, MP4/GIF/WAV download, an MCP server, and the partner API with webhooks.

Also built and kept under More tools: 12 other video modes and 30 preset tools, Productions, the Coach, and Sources.

Not built: posting to social platforms, and scheduled automations (the Publish and Automations screens under `/studio` are design only).
