# Christmas Games

A live eight-team board with a phone scorekeeper. It runs independently of
Hugo and the Jeopardy API. It uses Node 22 or newer with no packages to install.
Run these commands from the repository root for a local rehearsal.

```sh
node --test christmas-host/game.test.mjs
node christmas-host/setup.mjs --shared
# Replace ABC234 with the code at the end of the printed display URL.
GAMES_SHARED_BOARD=ABC234 node christmas-host/server.mjs
```

Open the printed board URL in the projector browser. Open `/host` in a second
browser to score. Loopback is for one computer only. For a real phone, use
the HTTPS setup below. Anyone who visits `/host` can change the selected
game, including resetting its scores. There is no PIN in shared mode.
The viewer link opens only the standings. Keep audience and operator links
separate. Unset `GAMES_SHARED_BOARD` and restart the service to close public
scoring. Only enable it for a game intended to have open controls.

## During play

- Send the scorekeeper link to the host. Other phones can use the same link.
  When two changes collide the second host should verify the totals and retry.
- Choose Team 1 through Team 8, then tap a preset.
  Custom points supports adding or subtracting a whole number. Seats stay put.
- **Undo** reverses the last score change. **Reset** asks for
  confirmation and can also be undone. The latest 500 score changes are kept.
- Tap the board code to copy the read-only display link. A viewer can also
  enter the six-character code at the server root.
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

## Optional private games

Leave `GAMES_SHARED_BOARD` unset. Replace `--shared` in setup with a new
private HTML filename outside the repository. Open the file on a trusted
device and scan the QR code with the phone. Keep the file off the projector.
Anyone holding the file can keep score for that game.

The viewer URL contains the board code. The private URL carries a value
in its fragment. The browser removes the fragment and exchanges it for an
HttpOnly, SameSite cookie that lasts 30 days. The pass itself stays valid for
the life of the board. Retire the board by moving its data file to private
offline storage with the service stopped. The app does not automatically delete
scores, expire rooms, or back up games.

## White Elephant

Run a separate shared instance with its own directory, origin and port.
Create its board once with `setup.mjs --shared` and set `GAMES_SHARED_BOARD`
to that code and `GAMES_MODE=gifts` on the server. Open `/` to display the
current gift and `/host` on any phone to advance or go back. It starts at one.
Gift numbers persist independently of standings. Concurrent taps on one
revision advance once. Use a fresh game for a new event.
