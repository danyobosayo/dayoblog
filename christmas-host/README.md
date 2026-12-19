# Christmas Games

A live eight-team board with a phone scorekeeper. It runs independently of
Hugo and the Jeopardy API. It uses Node 22 or newer with no packages to install.
Run these commands from the repository root for a local rehearsal.

```sh
node --test christmas-host/game.test.mjs
node christmas-host/setup.mjs "$HOME/Christmas Games host.html"
node christmas-host/server.mjs
```

Open the printed board URL in the projector browser. Open the private HTML
file in another browser and click **Open host controls**. Loopback is for one
computer only. For a real phone, use the HTTPS setup below. Keep the host file
off the projector and out of version control. It is a reusable sign-in pass.

## During play

- Open the host pass locally on a separate screen and scan it with the phone.
  If a phone loses its session, scan again. To hand off, scan on another phone.
  Anyone holding that file can score for that game.
- Tap **Teams** to rename all eight teams. Choose a team, then tap a preset.
  Custom points supports adding or subtracting a whole number. Seats stay put.
- **Undo** reverses the last score change. **Teams → Reset scores** asks for
  confirmation and can also be undone. The latest 500 score changes are kept.
- Tap the board code to copy the read-only display link. A viewer can also
  enter the six-character code at the server root. Use non-sensitive team names.
- During a disconnect, wait for Live and check the totals before tapping again.
  The server rejects stale revisions and remembers recent action IDs.

## HTTPS hosting

Use a dedicated origin through a TLS reverse proxy. Forward the original Host
header, restrict the proxy to this service, disable caching, and exclude
request bodies, cookies, and query strings from logs. Run a single process
with a dedicated private data directory. Multiple processes must not share it.

Set `GAMES_ORIGIN` to the exact HTTPS origin (no path), `PORT` to the loopback
port (default 7198), and `GAMES_DIR` to a private writable directory outside
the website. Run setup once per game, then start the server. Restrict access
to the output HTML and the data directory. Setup can run on a separate trusted
computer. In that case transfer only the new board JSON to the private data
directory, preserving mode 0600. Never upload the host HTML to the server.

Runtime files are `christmas-host/{server,game,session}.mjs`, `christmas-host/public/`,
`static/jeopardy/identity.css` and `static/jeopardy/vendor/newsreader/`, preserving
relative paths. Setup additionally uses the existing QR generator in
`static/jeopardy/vendor/qr/`. Only allowlisted assets and the score endpoints
are served. Verify `/healthz`, the generated display URL, denied edits from a
viewer, and a test round in a separate rehearsal game before use.

The viewer URL contains the board code. The host URL carries a private value
in its fragment. The browser removes the fragment and exchanges it for an
HttpOnly, SameSite cookie that lasts 30 days. The pass itself stays valid for
the life of the board. Retire the board by moving its data file to private
offline storage with the service stopped. The app does not automatically delete
scores, expire rooms, or back up games.
