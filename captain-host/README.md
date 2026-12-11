# Captain mode

Run Node 20 or newer from the checkout and start `node captain-host/server.mjs`.
Open the Mac's LAN address at port 1314 and choose the team count before
opening a captain lobby. Scan the QR from the same Wi-Fi network. If hosting
from localhost, set `CAPTAIN_HOST` to the address phones should use.

The server assigns a seat when a captain joins. Start Game closes registration
and copies joined names to the board. Any empty seat can still use the host
controls. Captains can reload their current tab to reconnect.

The server records one buzz per seat per clue in arrival order. The host page
polls every 300 ms and keeps the ruling controls. The ten-second answer bar is visual and never rules for the host.
An incorrect ruling advances to the next eligible team, and revealing the
answer closes buzzes. Daily Doubles stay with the wagering team.

This rehearsal service keeps lobbies in memory for up to eight hours. A server
restart clears them. Hugo alone only serves static files. A hosted release
requires a running Node service or another shared store for lobby state.

## Cross-network rehearsal

Build with `docker build -f Dockerfile.captain -t potluck-captain .` and run
one instance on a container host with an HTTPS URL and port 1314 routed to
the service. Open the host game at that HTTPS URL under `/jeopardy/`.
The QR uses the same public host, so phones can join from cellular data or
another Wi-Fi network. Keep the service at one replica for a rehearsal.
Persistent or multi-instance hosting needs a shared lobby store.

## Sing It Back

Put the five new MP3 excerpts under `static/jeopardy/clips/` and fill in
`GAME.musicClues` in the question bank. Include the prompt, accepted answer,
and file-relative timestamps. Once all five are present, **Sing It Back**
appears in Settings → Board. Move an existing category Off to make space
for it. Guessing clues open buzzers when the host starts playback.
Timed finish-the-lyric clues open buzzers when the clip pauses.

## Permanent projector URL

> Historical: this Render setup predates the home-server deployment below
> and is no longer what the public board uses.

The repository's Render Blueprint defines one free Docker web service. Connect
it to the repository in Render to get an HTTPS `onrender.com` address. Open
`/jeopardy/` on that address for the projector. The QR code uses that same
address and captain requests go to the hosted server.

Open the hosted game before the event and rehearse with two phones. Render's
free service spins down after 15 minutes without inbound traffic. An open
captain lobby polls the service during play. A restart or a redeploy clears
in-memory lobbies, so pause deploys during a game and start a new lobby if the
service has restarted.

## Production on the home server

Use https://dayoblog.pages.dev/jeopardy/ for the projector. The board and
captain page are static files on Cloudflare Pages. On that host they send
captain requests to `https://jeopardy.danielsungsu.kim/captain-api/`, set in
`static/jeopardy/captain-config.js`. Any other host, including LAN
rehearsals, uses `/captain-api/` on its own origin.

That address is a Cloudflare Tunnel to the Node server in this folder, running
on the home server (the M2 Air). The server keeps lobby state in the Air's
local PostgreSQL database. The earlier Supabase Edge Function version is
retired and its project is paused, so resuming that project does nothing
for the live game.

Phones and buzzers therefore need the Air powered on and awake, home Internet,
the tunnel connector, the captain service and its database. If any one is
down, the board still loads, but the host page shows "Captain lobby
unavailable" and phones cannot join. A Cloudflare error 1033 or 530 at the
API address means the tunnel has no running connector. The host can still run
the game with the host controls alone. Check
`https://jeopardy.danielsungsu.kim/healthz` before an event and rehearse
with two phones on cellular data.

## Private origin for Cloudflare Tunnel

Run `npm ci --omit=dev` in `captain-host` on the origin. Set
`CAPTAIN_BIND=127.0.0.1`, `CAPTAIN_ALLOWED_ORIGIN=https://dayoblog.pages.dev`
and `CAPTAIN_DATABASE_URL` to the local PostgreSQL database using the
dedicated `captain_service` login. Keep the database URL in a permissioned
service environment file. Grant the login access only to the
`captain_rooms` table. For an RLS-enabled table, allow that role through a
policy and grant its required table operations.

Route `/captain-api/` and `/healthz` through Cloudflare Tunnel. The health
endpoint checks database access when persistence is configured. Keep the
Pages API setting pointed to its current origin until the tunnel, public
CORS and lobby flows pass rehearsal. The Node service uses PostgreSQL row
locks to persist concurrent lobby updates and retain lobbies across restarts.
Eight-hour lobby expiry applies. The host browser still controls the board
and scores.

## Custom board library

Set `CAPTAIN_CUSTOM_BOARD_DIR` to a dedicated absolute writable directory to
enable public board publishing under `/captain-api/boards`. Serve the game from
the same origin or use the configured Pages origin through the existing API
tunnel. Configure the directory under the service account's own storage and
include it in the recovery plan. Keep it separate from the source checkout,
private database dumps, and preview recordings.

The service stores each board and its media as one committed directory.
Identical retries return the same link. The store caps the library at 100
boards and each published board at 24 MiB of media. Published images and audio
have fixed content types, and audio supports browser byte ranges. The game
editor blocks publishing when the feature is unavailable.

For private audio auditions, set `CAPTAIN_PREVIEW_AUDIO_DIR` on a loopback
rehearsal server. This setting is disabled when a public Pages origin is
configured. The Ignite preview uses this directory for the three supplied
full recordings. The two reused Potluck excerpts are in the static site.
