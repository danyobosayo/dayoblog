# Christmas Games

Both screens are operational. The display is for reading across a room. The
host needs to award points without hunting for a team after the order changes.
Keep the Jeopardy Christmas colors and local Newsreader headline, with
tabular system numerals, rounded controls and fixed team numbers in both views.
The team number stays prominent. A smaller ordinal shows rank and pts labels the score.

- The wide board reads down the first column, then the second. At narrow
  widths, show a single ranked list. Equal scores share rank. A podium
  would make the lower five harder to read on a projector.
- Keep the phone roster in seat order. Pick a team, then tap an award.
  Showing 32 small buttons would save a tap but make mistakes easier.
- Keep the snowy village and lights still. Reserve short motion for a score
  change, respect reduced motion, and keep numbers and totals unobstructed.

| State | Display | Controller |
| --- | --- | --- |
| Loading | Connecting message | No scoring until connected |
| Empty | Eight zeroes, no winner | Teams 1 through 8, no undo yet |
| Populated | Shared ranks and highlighted leader | Fixed seats, selected team number and presets |
| Stale | Hold last scores, mark disconnected | Pause edits and refresh on return |
| Error | Show retry status | Explain failure, preserve unsubmitted input |
| Unauthorized | Read-only | Require host access before editing |
