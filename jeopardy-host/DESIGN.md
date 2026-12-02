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

The team count uses [Magnetic Select](https://github.com/cabralorenzo/bencho/tree/main/blocks/magnet-select)
chips with native buttons. The board uses [Card Stack](https://github.com/cabralorenzo/bencho/tree/main/blocks/card-stack)
faces and the original lift behavior in a fixed grid. The clue and answer
use [Card Swap](https://github.com/cabralorenzo/bencho/tree/main/blocks/card-swap)
surfaces, with the answer entering as a second card after Reveal. The game
keeps the source styles and adapts interaction to click and keyboard input.

## Game versions

Choose a version and theme under **Versions & themes** on the host setup
screen. College Group uses the original Bible study question bank.
Thanksgiving Potluck uses its existing boards and Final Jeopardy.
Ignite loads a private host JSON file with eight categories and five
clues per category. It has five Daily Doubles, one board, and a direct
transition to scores. Version selection and theme choices are remembered
in that browser. Saved games and board layouts are separate by version.

Imports stay on the host browser. Store the event's board outside the
public repository and test the import before opening a captain lobby.
The file has version `1`, a fresh `revision` whenever its contents change,
`values` of `[200, 400, 600, 800, 1000]` and eight category objects with
`title` and `clues`. Clues have `q`, `a`, and optional `note`. For music,
`media` can specify `type: "audio"`, a same-site `clips/ignite/*.mp3` path,
and optional `start` and `end` times in seconds. Use `mediaPending: true`
while playback is manual and remove it when the clip is ready.

The seven-second post-buzz bar is a cue for the host. An optional clue
countdown also leaves the clue open. Hosts decide when to rule, skip, or
reveal. When spelling comes up, read the word from a separate host copy
and show the spelling with **Reveal answer** after the team attempts it.
