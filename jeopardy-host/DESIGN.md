# Thanksgiving Potluck Jeopardy

The board is meant to be read across a room. Use the cream category headers
to anchor each column, copper values on dark tiles for available clues, and
an empty recessed tile for clues already played. Team names and scores sit
below the grid. Keep the existing zoom controls for projector adjustment.

Use a serif display face for the welcome screen and clues, and a system sans
with tabular numerals for the board and scores. The card press and short board
entrance borrow from [Bencho’s component catalog](https://bencho.dev/) and
[60fps’s motion library](https://60fps.design/). The emphasis on large type
and simple grids draws from [Regards’ section examples](https://www.regards.design/examples).
The game uses its own CSS and retains the existing controls and shortcuts.

Seat mixed ages together, let them confer, and have teams rotate who speaks.
For rulings, see [the answer sheet](ANSWER-SHEET.md). Parentheses mark a word
or unit the team can omit. The notes cover exceptions and alternate wording.

The round header uses the dot field from Bencho’s MIT-licensed
[Context Meter](https://github.com/cabralorenzo/bencho/tree/main/blocks/context-meter).
The game feeds it the played clue count and retains its plain-text counter.
The component styles and license ship with the page. The React demo’s
rendering is adapted to native DOM so the Hugo page needs no build step.

The team count uses a grid of toggle buttons with a visible selected state.
The board uses [Card Stack](https://github.com/cabralorenzo/bencho/tree/main/blocks/card-stack)
faces and the original lift behavior in a fixed grid. The clue and answer
use [Card Swap](https://github.com/cabralorenzo/bencho/tree/main/blocks/card-swap)
surfaces, with the answer entering as a second card after Reveal. The game
keeps the source styles and adapts interaction to click and keyboard input.

## Game versions

Choose a version and theme under the **Game setup** cog on the host setup
screen. College Group uses the original Bible study question bank.
Thanksgiving Potluck uses its existing boards and Final Jeopardy.
Ignite has eight categories and five clues per category, five Daily Doubles,
one board, and a direct transition to scores. Its questions ship in the game
bundle. Version selection and theme choices are remembered
in that browser. Saved games and board layouts are separate by version.

Ignite clues have `q`, `a`, and optional `note`. For built-in audio, use
`type: "audio"` and a `clips/` path. The player reads the filename from the
public R2 prefix `jeopardy-audio-v1/`, which serves byte ranges for seeking.
Upload the matching object before deploying a built-in clue. Use separate
`src` and `answerSrc` files for lyrics that must stay hidden until Reveal.
Use `mediaPending: true` while playback is manual. When changing categories or clue order,
update the board revision to keep older saves from reopening against a
different layout.

The 30-second post-buzz bar is a cue for the host. An optional clue
countdown also leaves the clue open. Hosts decide when to rule, skip, or
reveal. When spelling comes up, read the word from a separate host copy
and show the spelling with **Reveal answer** after the team attempts it.

Buttons use the compact rounded-rectangle silhouette and filled/outlined
hierarchy in [Primer’s Button reference](https://primer.style/product/components/button/).
Game colors come from the current theme. Group setup controls by task,
and reuse the keyboard-accessible picker for every select-only menu.

## How to play

Open **How to play** from setup to walk a group through joining, picking clues,
buzzing, and scoring. The guide includes Daily Double and Final Jeopardy only
where those rules apply. Hosts advance at their own pace with the on-screen
buttons or arrow keys and return to setup with Done or Escape.

## Custom boards

Use the setup cog and choose Custom to build a board or browse published boards.
The editor separates board structure, clue selection, and the current clue.
Each board has its own category count, point increment, and Daily Doubles.
Each category has its own clue count. The optional Final clue is defined once
for the game. Drafts, including media, save in the browser.

Clues accept text, images, and MP3 audio. Scrub or play the MP3, capture the
current position with **Set start here** and **Set end here**, and audition the
result with **Preview clip**. Built-in music clues show the source recording
position. Ignite opens buzzers when the clue appears and pauses playback while
a team is answering. Playback resumes after the queue clears if it was playing
before the buzz and has time left. The $400 and $800 excerpts stop at 11.6
and 15.0 seconds, respectively. Buzzing stays open at the cutoff.

Published boards are immutable snapshots. The public library and share links
use the same game engine as built-in boards. Selecting a public board loads
the copy for play and keeps the editor's local draft available.
