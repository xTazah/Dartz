# Dartz

A multiplayer 501 darts web app. Create a lobby, invite friends, take turns on
an interactive 3D dartboard, and track your match history and stats over time.

Test it live at [dartz.finn-koehler.com](https://dartz.finn-koehler.com).

## Features

### Gameplay

- **Real-time multiplayer 501** with authoritative server-side scoring. Throws,
  busts, checkouts, and turn order are all validated by the Game Server, so
  clients can't cheat or desync.
- **Match formats** — play a single leg, first-to-N legs, or best-of-sets with
  configurable targets.
- **Two input modes per turn**: click directly on a 3D dartboard rendered with
  Three.js / react-three-fiber, or enter scores manually with multiplier
  toggles. Switch freely between them mid-turn.
- **Camera scoring** (optional) — a webcam or phone reads the darts off your
  real board. A camera in a fixed place scores every dart as it lands, and
  pulling the darts out confirms the turn. A phone in hand reads all three
  darts when you point it at the board. A guide sets it up in a minute and can
  be replayed in Settings. Darts it is unsure
  about are pointed out, and wrong ones are fixed on a photo of the board. The
  phone mode is still in beta. All
  image processing runs in a Web Worker on the device; no video is uploaded.
- **A second device as the camera** (beta) — a phone on a stand joins the lobby
  only to watch the board, while you play and correct darts on a tablet or
  another phone. Scan the QR code in the lobby with it, or open Dartz there,
  enter the code and tap "Use as camera". It can be signed in with any account,
  also your own. It reads the darts of everybody who plays on your device and
  of nobody else, so friends who joined from their home play as they like.
  Several players can share a camera, and a lobby can have one per home. The
  camera only reports darts, the turn still belongs to the device you play on.
  That device gets still pictures of the board to correct darts on; nobody else
  does, and another player has to be allowed on the camera first.
- **Live checkout suggestions** appear under your score whenever a finish is
  possible. Routes are solved rather than looked up, so every suggestion adds
  up exactly and ends on a double, and the hint shrinks to what the darts you
  have left can actually reach — on 100 with one dart in hand it shows nothing,
  on 40 it shows `D20`.
- **Bust detection** — busts preserve the starting score and record a zero
  throw so averages stay consistent.
- **Undo** — the lobby owner can revert the most recent turn.
- **Play Again** after a match resets scores, legs, and sets for the same
  lobby without requiring everyone to re-join.
- **Bots** in four difficulties (easy to pro, roughly 30 to 94 points per turn)
  fill up a lobby in every game mode. The Game Server throws for them, dart by
  dart, with a normally distributed scatter around a sensible target. Undo
  rewinds past bot turns to the last human turn, and bots wait while no human
  is connected. Matches with bots are not saved and don't count toward stats.
  Their pace is configurable (`Bots__FirstDartDelayMs`, `Bots__DartDelayMs`,
  `Bots__TurnEndDelayMs`, `Bots__NewLegDelayMs`).
- Three game modes, all played with the same legs/sets match format:
  - **501** — classic countdown; first to exactly zero wins the leg.
  - **Around the Clock** — hit 1 through 20 in order (any multiplier counts),
    then finish on the Bull.
  - **Double Training** — hit D1 through D20 in order; only doubles on the
    current target count.

### Lobbies and presence

- **Shareable lobby codes** so friends can join by code or by clicking an
  invite in their notifications.
- **Lobby passwords** — the owner can lock a lobby before the game starts.
  Players and spectators then need the password, except invited friends and
  anyone already in the lobby. Only a salted hash is kept, in memory.
- **Spectator fallback** — joining a lobby where the game has already started
  drops you in as a spectator who still sees live score and dart-position
  updates.
- **Live dart position sync** — while the active player is aiming, spectators
  see the darts land on the board in real time (not just the final score).
- **Live game bar** — other pages can be visited during a game without leaving
  it. A bar shows the score and whose turn it is, says when it is yours and
  leads back; darts already entered are kept.
- **Disconnect handling** — closing the tab keeps you in the lobby as
  "disconnected" so you can reconnect without losing your score.
- **Throwing order** — before the game, the host drags player cards (or uses
  the arrow buttons) to decide who throws when.
- **Rejoin** — after a reload or on another device, the same bar offers the way
  back into a running game you still have a seat in, or lets you leave it for good.
- **Skip-vote** — when a player goes offline mid-turn, the remaining connected
  players can vote to skip their turn instead of waiting them out.
- **Automatic cleanup** once every human has been disconnected for 5 minutes
  (30 minutes while a game is running).

- **Emotes** — players and spectators react with animated, darts-flavoured
  emotes that pop up for everyone in the lobby. Rate limited, and can be muted
  in Settings.

- **Lobby chat** — players and spectators chat before, during and after the
  game. It is kept in memory (the last 100 messages) and gone with the lobby.

### Friends and social

- **Direct messages** — chat with a friend from the friend list, with unread
  badges on every open tab. Stored in PostgreSQL.
- **Chat tabs** — the lobby chat and all open conversations share one window that
  can be minimized. Messages show up at once and are sent in the background; one
  that fails stays in place and can be sent again.
- **GIFs, emojis and reactions** in both chats, and you can delete your own
  messages. GIF search is by [KLIPY](https://klipy.com) and needs an API key,
  see below. Pop-ups for new messages can be turned off in Settings.
- **Friend requests** with accept/decline from an in-app notifications
  popover.
- **Online status** for friends, updated in real time when they connect or
  disconnect.
- **Lobby invites** — the empty seat in a lobby opens one panel for inviting
  friends, sharing the code or link, adding somebody on the same device and
  adding bots. Friends can also be invited from the friend list; invites
  clear automatically when the lobby is deleted or the invite is accepted,
  kept in sync across open tabs.
- **Drag and drop** — drop a friend on the lobby to invite them, on a game mode
  tile to create that lobby and invite them, or on a running game to invite
  them to watch. The same actions are in each friend's options menu.

### Profile and history

- **User profiles** with avatar, bio and member-since date.
- **Custom darts** — pick a barrel material, a color and a picture for the
  flights, at sign-up or in Settings. Everyone in the lobby sees them.
- **Match history** — paginated list of every completed match, including
  opponents, format, and outcome.
- **Match detail / replay view** — inspect every leg, turn, and individual
  dart from a past match.
- **Statistics** — 3-dart average, 100+ scores, highest score, win rate,
  per-opponent head-to-head, a GitHub-style activity heatmap, and an
  average-per-match trend line over time.
- **Board heatmap** — see where your darts land, on your statistics and on
  friends' profiles.
- **Coach tips** — your own darts are analysed for weak doubles and numbers,
  drifting and scores you often bust on.
- **Practice drills** — short drills for those weaknesses (doubles, numbers,
  scoring and checkouts), thrown at your own board, with your progress over
  time.
- **Settings** — theme switcher (light/dark), profile edits, logout.

## Architecture

Three services make up the app:

- **Web** — Next.js 14 frontend hosted on Vercel. Source: [`dartz/`](dartz/).
- **REST API** — ASP.NET Core 8 handling auth, match history, stats, and
  friends CRUD. PostgreSQL-backed. Hosted on Render as a Docker service.
  Source: [`api/dartz-api/`](api/dartz-api/).
- **Game Server** — ASP.NET Core 8 + SignalR (WebSockets). Holds lobby and
  game state in memory and is the authority for 501 game logic. Hosted on
  Render as a Docker service. Source: [`api/Dartz.GameServer/`](api/Dartz.GameServer/).

The REST API persists to PostgreSQL. The Game Server posts completed matches
to the REST API via `ApiBaseUrl` for historization, so the authoritative game
logic and the history store stay consistent.

### Chat

Direct messages are sent and read through the REST API. The Game Server only
passes on that a message was sent or changed (its id, no content), and the
other client then loads it from the REST API. So nobody can forge a message,
and a slow REST API never holds up a running game. Lobby chat goes through the
Game Server alone.

The browser calls KLIPY directly, as their terms require. Both servers only
accept GIFs from `klipy.com`, so a message can't make someone's browser contact
any other server.

### Authentication

Players authenticate with a username/password. On login/signup the REST API
issues a signed **JWT** that is:

- set as an `HttpOnly`, `Secure`, `Partitioned` cookie (`SessionId`) for REST
  calls, and
- returned in the response body so the SignalR client can present it to the
  Game Server via `accessTokenFactory` (browsers can't attach an
  `Authorization` header to the WebSocket handshake). The frontend keeps this
  copy in memory only (never `localStorage`). Because script code can read
  this copy, an XSS bug could still steal the token; the Content-Security-Policy
  set in `next.config.mjs` is the main defence against that. Browsers that block
  third-party cookies don't send the `SessionId` cookie if the frontend and the
  API run on different sites. REST calls then fall back to an `Authorization`
  header with the same copy, which lasts until the page is reloaded.

Tokens are valid for 7 days and are re-issued on every page load. Logout
revokes the token on the REST API (in-memory denylist keyed by `jti`). Login
and signup are rate limited per client IP, and new passwords need at least 8
characters.

Both services validate the same token, so **`JWT_KEY` must be identical on the
REST API and the Game Server**. All endpoints require a valid token and derive
the acting user's identity and display name from the token's claims — never
from request bodies or client-supplied ids. Lobby settings and game start are
restricted to the lobby owner, and an existing lobby code can never be reused.

Some REST endpoints are server-to-server only and require the shared
`GAMESERVER_API_KEY` in the `X-Service-Key` header:

- `POST /match` — only the Game Server, as the authority on game state, may
  historize matches and update stats.
- `POST /friends/add` — the Game Server calls this after it verifies that the
  recipient accepted a real pending friend request (`AcceptFriendRequest` hub
  method), so nobody can add friends without consent.

Required environment variables (set on each service / `.env`):

| Variable             | REST API | Game Server | Notes                                            |
| -------------------- | :------: | :---------: | ------------------------------------------------ |
| `JWT_KEY`            |    ✓     |      ✓      | ≥ 32 bytes, **must match** across both services. |
| `JWT_ISSUER`         |    ✓     |      ✓      | Optional, defaults to `dartz-api`.               |
| `JWT_AUDIENCE`       |    ✓     |      ✓      | Optional, defaults to `dartz-clients`.           |
| `GAMESERVER_API_KEY` |    ✓     |      ✓      | Shared secret for match submission.              |

Optional, for the frontend at build time:

- `NEXT_PUBLIC_KLIPY_API_KEY` — turns on GIFs in the chat. Create a key at
  [partner.klipy.com](https://partner.klipy.com/api-keys). It is visible in the
  browser by design. Test keys are limited to 100 requests per hour, production
  access is requested there too. Without a key the GIF button is hidden.

## Running locally

Prerequisites: .NET 8 SDK, Node.js 20+, a PostgreSQL instance.

```bash
# 1. REST API (port 7128)
cd api/dartz-api
# configure DB_SERVER / DB_PORT / DB_NAME / DB_USER / DB_PASSWORD / DB_TRUST_CERT
dotnet run

# 2. Game Server (port 5063)
cd api/Dartz.GameServer
dotnet run

# 3. Frontend (port 3000)
cd dartz
npm install
# dartz/.env:
#   NEXT_PUBLIC_BASE_URL=https://localhost:7128/
#   NEXT_PUBLIC_GAME_SERVER_URL=http://localhost:5063
npm run dev
```

## Tests

Server-side tests live in [`api/Dartz.GameServer.Tests/`](api/Dartz.GameServer.Tests/).
They cover pure game logic (throws, busts, checkouts, set/leg transitions),
in-memory state services (lobbies, presence, invites), and end-to-end SignalR
flows (spectators, skip votes, disconnect, play-again, invite lifecycle)
driven by real `HubConnection` clients against an in-memory TestServer.

```bash
dotnet test api/Dartz.GameServer.Tests/Dartz.GameServer.Tests.csproj
```

Client-side tests run with Vitest and cover the pure game logic that lives in
the frontend — currently the checkout solver, which is checked exhaustively
against every score from 2 to 170.

```bash
cd dartz
npm test
```

## CI and deployment

GitHub Actions (see [`.github/workflows/ci.yml`](.github/workflows/ci.yml))
runs on every pull request and on pushes to `master`:

- `GameServer tests` — restore, build, run the xUnit suite, upload results.
- `Web tests` — install frontend dependencies and run the Vitest suite.
- `REST API build` — restore and build the REST API project.

Pushes to `master` trigger auto-deploys on Render (REST API, Game Server) and
Vercel (frontend). Branch protection on `master` requires the CI checks to
pass before a PR can merge, so red CI blocks a deploy.
