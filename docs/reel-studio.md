# Reel Studio — the chat-first product (2026-10-07)

Companion to `analysis-v2-plan.md` and `agent-plan.md`. Those built the data and the agent;
this turns them into the product a creator actually uses: one chat, artifacts beside it, their
own Instagram connected with their own login, inference paid by the platform.

## Decisions (Aashish, 2026-10-07)

| Question | Decision |
|---|---|
| Frontend stack | Vite + React + TypeScript in `web/`, built to `web/dist`, served by Flask at `/` (`/app/` asset base). Classic single-file UI stays at `/legacy`. |
| Who pays for inference | The platform. `PLATFORM_API_KEY` is the default; accounts without their own key get `AGENT_DAILY_TURNS` agent messages/day (default 300, 0 = off). |
| Instagram access per user | Creators sign in with their **own username and password**; the server performs the web login and keeps the session per user. |

## What was built

### Backend (`app.py`, `instagram_auth.py`, `agent/runtime.py`, migration 009)

- **`instagram_auth.py`** — pure module: `login(username, password)` performs instagram.com's
  own `accounts/login/ajax` flow; raises `TwoFactorRequired` (keep `exc.pending`, finish with
  `two_factor(pending, code)`), `CheckpointRequired` (approve in the app, retry) or `LoginError`.
  `session_ok(cookies)` probes a stored session; `to_netscape(cookies)` writes yt-dlp's format.
  Fernet `encrypt`/`decrypt` with `CREDENTIALS_KEY` or an auto-generated `data/credentials.key`.
- **`instagram_accounts`** table (migration 009, applied to Neon): per user — username,
  `password_enc` (kept only to renew an expired session), `cookies_enc`, `status`
  (`pending|two_factor|checkpoint|ok|expired|error`), `pending_enc` (half-finished 2FA login).
- **Per-user sessions everywhere Instagram is touched.** `current_ig_user()` resolves the user
  from the request (`g.user_id`) or, in worker threads, from the `_ig_user_ctx` contextvar the
  downloader/link workers set from the job's `user_id`. `_instagram_cookies()`, `ydl_opts()`
  and `instagram_account_ok()` prefer that user's session (`user_instagram_cookies`, cached
  120 s; `user_cookiefile` writes `data/sessions/<user_id>.txt`) and fall back to the
  instance-wide cookies. `ensure_user_session()` re-probes every 6 h and re-logs-in from the
  stored password when the session died (2FA/checkpoint → status for the UI to resolve).
- **Endpoints**
  - `POST /api/me/login {username, password}` → `{status: ok|two_factor|checkpoint|error}`;
    on `ok` it also runs the connect step (`_connect_account`: list reels, create/adopt the
    "My reels - @handle" project, import the newest N) and returns the `/api/me` payload.
  - `POST /api/me/login/verify {code}`, `GET /api/me/session` (`?check=1` forces a probe),
    `DELETE /api/me/session` (wipes password + cookies; study and reels stay).
  - `GET /api/bootstrap` — one call for the shell: user, session, me, default project, projects,
    threads, platform (has_ai, daily cap, used today), starters. Its queries run in parallel.
  - `GET /api/reels/<rid>` — the agent's full card for one reel (artifact panel).
  - `GET /api/library` — compact cards + in-flight jobs (far lighter than `/api/jobs`).
  - `/`, `/app/`, `/app/<path>` serve `web/dist` (SPA fallback); `/legacy` the old template.
- **Agent runtime** — `delta` events stream the answer token by token (OpenAI Responses API
  `stream: true`; Anthropic / chat-completions paths still return one `message`); `tool_result`
  events carry the parsed `result` (≤120k chars) + `args` so the browser can render artifacts;
  a round's tool calls run in a thread pool (4); `context.urls` + `save_to_library` from the
  composer's attachment chips are explained to the model in the system prompt; the creator's
  own account study + style profile are injected when a `creator_profiles` row exists.
- **DB pool** — `_ConnPool` replaces `psycopg2.pool.ThreadedConnectionPool`: the psycopg2 pool
  closes every returned connection beyond `minconn` and opens new ones under its lock, so N
  parallel queries cost N serial 1.7 s connects *every time* (bootstrap measured at 8 s). The
  new pool keeps up to 15 idle connections and prewarms 5 in the background. Bootstrap: ~1.3 s.
- **Dev bypass** — `DEV_USER_ID` in `.env`: unauthenticated loopback requests run as that
  `app_users.id` (auth.py). Local development only; prints a warning at startup.
- `AGENT_REASONING_EFFORT` env (default medium) for the Responses API.

### Frontend (`web/src`)

| File | Role |
|---|---|
| `api.ts` | Neon Auth token flow (same as the classic UI), `api()`, `streamTurn()` SSE reader, dev-mode probe, reel-URL extraction |
| `App.tsx` | loading → sign-in → onboarding (no Instagram session and no connected account) → shell |
| `components/SignIn.tsx` | email/password + Google via Neon Auth |
| `components/Onboarding.tsx` | username+password → 2FA code / checkpoint → done; also used as the "Connect Instagram" modal inside the shell |
| `components/Shell.tsx` | rail (New chat, @account, Library, Saved scripts, conversations, import progress pill, project switcher, account menu), chat, artifact panel with tabs; polls `/api/me` while importing and triggers `/api/me/study` once enough reels are carded |
| `components/Chat.tsx` | thread replay, streaming turn (interim text → tool chips → answer), starter cards, Script-card detection |
| `components/Composer.tsx` | auto-grow textarea, pasted reel links become attachment chips with Analyse / Save-to-library toggle |
| `components/Markdown.tsx` | react-markdown; reel ids and `[F12]` become buttons (custom `reel:`/`formula:` hrefs, allowed via `urlTransform`) |
| `components/ScriptCard.tsx` | parses the agent's Script card format → card with Copy / Save (`POST /api/agent/drafts`) |
| `artifacts/index.tsx` | `artifactFromTool(name, args, result)` → panel kind; renderers for reel, reel lists, compare, levers, contrast pairs, formulas, overview, tag check, algorithm brief, study, library, drafts |

Design: dark ink background, brand orange accent, Anton display / Inter body — continuity with
the classic UI. Responsive: rail and panel become overlays under 900 px.

### Deploy / run

- `Dockerfile` is now two-stage (node:22-alpine builds `web/`, python:3.13-slim runs);
  `.dockerignore` excludes `web/node_modules` and `web/dist`. `requirements-server.txt` adds
  `cryptography`. `start.bat` builds `web/dist` when Node is available.
- New env: `CREDENTIALS_KEY`, `AGENT_DAILY_TURNS`, `AGENT_REASONING_EFFORT`, `DEV_USER_ID`
  (see `.env.example`).

## Verified in this session

- Shell loads for the connected account (project 8, @okaashish) in ~1.3 s; a real agent turn
  ("What works on my account…") streamed, persisted, and replays with grouped tool chips.
- Reel ids in answers open the reel panel (`/api/reels/<id>`); the Library panel lists 30 reels.
- `POST /api/me/login` reaches Instagram and returns a clean error for bad credentials.

## Not verified / open

- A **real Instagram login** (needs real credentials; expect 2FA or a checkpoint on first
  server-side login, and a datacenter IP may be refused outright — if so, the fallback is a
  browser-based login or the official API; `instagram_auth.py` is the only file to swap).
- Neon Auth sign-in UI (remote identity provider; tested via the dev bypass instead).
- Docker image build; Anthropic-provider token streaming (falls back to one message).
- Thumbnails in the Library panel are blank when `data/videos` is empty (worktree); production
  has the files.
- Polish backlog: notes UI, formula artifact from `[F12]` (today it asks the agent), draft
  "critique" round-trip, usage meter per account, mobile pass.
