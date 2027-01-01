# MCP server

PoliVid is an MCP server. Any agent that speaks MCP (Claude Code, Claude Desktop, claude.ai, ChatGPT, Cursor, or your own) can drive every tool in the registry, as the person who connected it.

- Endpoint: `POST /api/mcp`. This is Streamable HTTP, stateless, and returns JSON responses.
- Tools: every entry in `MCP_TOOL_DEFS` (`lib/tools/registry.ts`). There is no second list. A new tool in `lib/tools/defs` shows up wherever its `surfaces` say: here, in the Coach, or both.
- People connect from **Connect agents** (`/settings/connect`, linked in the account menu).

## Connecting

### API key

Create a key on `/settings/connect` and send it as a Bearer token.

```sh
claude mcp add --transport http polivid https://<host>/api/mcp --header "Authorization: Bearer pv_live_…"
```

```json
{ "mcpServers": { "polivid": { "type": "http", "url": "https://<host>/api/mcp", "headers": { "Authorization": "Bearer pv_live_…" } } } }
```

Keys are stored as sha256 hashes (`ApiKey`). The settings page shows a key once, at creation. Revoking a key takes effect on the next request.

### OAuth (connectors)

Paste `https://<host>/api/mcp` as a custom connector. The client discovers the rest on its own:

| Step | Endpoint |
| --- | --- |
| 401 with `WWW-Authenticate: Bearer resource_metadata=…` | `/api/mcp` |
| Protected resource metadata (RFC 9728) | `/.well-known/oauth-protected-resource/api/mcp`, also served at the root |
| Authorization server metadata (RFC 8414) | `/.well-known/oauth-authorization-server` |
| Dynamic client registration (RFC 7591), public clients only | `POST /api/oauth/register` |
| Consent page (signed in), PKCE S256 required | `/oauth/authorize` |
| Code and refresh exchange | `POST /api/oauth/token` |
| Revocation (RFC 7009) | `POST /api/oauth/revoke` |

Rules:

- Redirect URIs must be https, loopback http (any port on loopback, RFC 8252), or a private-use app scheme such as `cursor://`.
- Codes last 10 minutes and work once.
- Access tokens last 1 hour. Refresh tokens last 30 days and rotate on every use.
- If a refresh token is reused, every token that client holds for that person is revoked.
- The one scope is `mcp`.

Set `APP_PUBLIC_URL` in production. It names the issuer and the resource. Locally, the request origin is used.

## Who the tools run as

`resolveBearer` (`lib/mcp/auth/principal.ts`) maps the token to a user id. The user id never comes from the request body.

Each call gets a `ToolContext` with that user, no chat attachments, and the timezone from the optional `X-Timezone` header (UTC otherwise). Remote agents attach media by passing upload keys.

## Projects

An account can keep work apart in projects (see Projects in [ARCHITECTURE.md](../ARCHITECTURE.md)). A token reaches every project of its account.

- Every tool takes an optional `project`: an id or exact name from `list_projects`. Left out, the call runs in the main workspace. The listing adds the field (`lib/mcp/tool-list.ts`) and the adapter takes it off before the tool's own schema is checked, so a tool must not have a field called `project`.
- A project that doesn't exist, or isn't the account's, stops the call. Nothing falls back to the main workspace.
- Once the account has a project, every result has `inProject: { id, name }`, and app links go through `/p/<project>/…`.
- A quote belongs to the project it was made in. `confirm_spend`, `decline_spend`, and the approval page find it with the token alone and run it there.
- `list_projects`, `create_project`, `rename_project`, `delete_project`, and `copy_character` (category `projects`) act on the account. They name projects in their own fields and run with the account's id.
- In `edit_*` tools, `projectId` is the id of an edit timeline, not of a project.

Submitting a Twin Video consent statement is the one thing that stays in the app, because a person confirms on camera that the clips are them.

## Spending credits: quote, then confirm

Tools with `approval: "user"` spend credits or can't be undone. The adapter prices every such call with `priceToolCall` (`lib/tools/lookup-credits.ts`), the same pricing the Coach uses, and then `mcpNeedsQuote` (`lib/mcp/tool-list.ts`) decides:

- **Under 50 credits: it runs on the first call.** The person isn't asked. The line is `MCP_AUTO_APPROVE_UNDER_CREDITS` (`lib/billing/auto-approve.ts`). A paid run adds `autoApproved: { credits, note }` to its result, so the agent can say what it cost.
- **50 credits or more, or a price that can't be known before it runs: quote, then confirm.** The two calls are described below.
- **Destructive tools always quote**, even at 0 credits. The quote names what will go (`previewCall`, `lib/tools/handlers/manage.ts`).
- A tool with a lower `approvalCredits` keeps its own line: a storyboard asks at 30, and `production_refilm_shot` asks for any paid refilm.

The MCP listing adds an optional `confirmToken` field to these tools, and each description states its line. The registry schema itself does not change.

1. **First call, without `confirmToken`.** For a call that has to ask, the adapter stores a `SpendQuote` and returns:

   ```json
   { "needsConfirmation": true, "credits": 65, "balance": 6760, "detail": "prompt · 9:16 · 5s", "confirmToken": "pvq_…", "expiresAt": "…", "next": "…" }
   ```

   Nothing runs.
2. **Second call: `confirm_spend` with only the `confirmToken`.** The quote stores the exact arguments that were priced, so the agent doesn't repeat the original call. This matters because some clients block a repeated tool call as a duplicate. The token is bound to the user, must be unused, and must be less than 10 minutes old. `confirm_spend` shows the video card like the make tools do.

   The older form still works: the same tool again, with the same arguments plus `confirmToken`. There the token is also bound to the tool and to a hash of the canonical input (`lib/mcp/canonical.ts`).

   With either form, a used, expired, unknown or mismatched token doesn't return a dead-end error. The reply carries a fresh quote and token, says nothing was started or charged, and tells the agent to ask the person again.

**Approve and Decline without the agent.** In hosts with MCP Apps, the quote shows on the PoliVid card with **Approve** and **Decline** buttons. They call `confirm_spend` or `decline_spend` straight through the host (`tools/call` with `via: "card"`), so nothing goes through the model. If the host can't make tool calls, the buttons open `/approve/<quoteId>` instead. That page requires the person's PoliVid session and has the same two buttons. `quoteId` is the token's hash, not the token.

**The card's address changes with the card.** Hosts save the card page under its `ui://` address, so the address carries a fingerprint of the page, and a changed card is loaded fresh. Earlier addresses still open the current page. `get_video` called without a `project` finds the video in any of the account's projects, because cards saved before projects existed ask by id alone. A `project` that is named is never second-guessed.

**Starting the next video on the last frame.** `get_video_last_frame` saves the exact final frame of a finished video as an upload and returns its `imageKey`, plus a small copy of the picture for the agent to look at. Pass the key to `make_image_video` as `mediaKey`. The web server has no ffmpeg, so the worker saves the frame beside the footage (`videos/<id>.last.png`) whenever a video finishes, and on startup fills in finished videos that have none. Until then the tool says to try again.

Each quote records its outcome (`approved` with the `jobId`, or `declined`). If the agent confirms a quote the person already settled, it gets that outcome back, plus the live `get_video` status for an approved video. It never gets a second run or a new quote. `decline_spend` is also listed for agents to use when the person says no in the chat.

Destructive tools that cost nothing (cancel, restore) go through the same flow and quote `credits: 0`.

## Editing

An agent edits in a loop: `read_editing_playbook`, `analyze_media` on the raw clips, `edit_batch`, `edit_check`, `edit_review`, fixes, `export_edit`.

- `analyze_media` and `edit_review` return a `reviewId`. `get_edit_review` answers with sheets of frames and a waveform as pictures, plus the measurements. They run on the worker, so a new kind of review needs the worker released as well as the site.
- In `edit_batch`, `"$2"` is the clip that step 2 made, `"$2.3"` its third clip and `"$2.last"` its last. If one step fails, nothing is saved.
- The whole playbook is also the resource `polivid://editing-playbook`, and a public page at `/ai-playbook` with a plain-text copy at `/ai-playbook/playbook.md`.

## Files

| Path | What it is |
| --- | --- |
| `app/api/mcp/route.ts` | Auth, then one stateless `Server` and transport per request |
| `lib/mcp/server.ts` | `callMcpTool`: validate, quote or redeem, run the handler, shape the result |
| `lib/mcp/tool-list.ts` | Tool listing (JSON Schema, annotations, `project`, `confirmToken`) and the server `instructions` |
| `lib/mcp/confirm.ts`, `lib/mcp/canonical.ts` | Quote and redeem |
| `lib/mcp/auth/*` | Tokens, PKCE, redirect rules, the key/client/token store, the authorize check |
| `app/.well-known/*`, `app/api/oauth/*`, `app/oauth/authorize` | OAuth endpoints and the consent page |
| `app/(app)/settings/connect` | Keys, connected apps, config snippets |

## Results

- A handler's return value is sent as `structuredContent`, plus the same value as a JSON text block.
- `{ error }` results set `isError: true`.
- Audio comes with a `listenUrl` to give the person: song takes (`compose_song`, `list_songs`), designed voices (`design_voice`), and premade voice samples (`list_voices`). It opens a page with a player and needs no sign-in. Song and designed voice links are signed (`lib/listen/link.ts`), name one file, and stop working after 24 hours; premade samples are public files and don't expire.
- Arguments are validated against the tool's Zod schema before anything runs.

## Test

- `npm test` covers PKCE (RFC 7636 vectors), redirect rules, token kinds, canonical hashing, the listing (an object schema, and `confirmToken` exactly on the approval tools), the 50-credit line (`mcpNeedsQuote`), and the rate limiter.
- For a live check, run `npx @modelcontextprotocol/inspector` against `http://localhost:3100/api/mcp`, either with a key or through the OAuth flow.
