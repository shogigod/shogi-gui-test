# shogigod-gui

[WIP] Shogi GUI for Web, iOS, Android, macOS, Windows, and GNU/Linux

A shogi board GUI written in React Native, aiming at a single codebase
for Web, iOS, Android, macOS, Windows, and GNU/Linux.

Current state: board display with file and rank coordinates, board
flip between sente and gote viewpoints, komadai (hand-piece stands)
with hand pieces in canonical order and each side's hand surplus
over the opponent, an elapsed thinking-time clock
per side, legal-move input with promotion choice, validated play
with undo/redo, a clickable move list that jumps to any played
position (plus go-to-start and go-to-end), last-move highlighting,
the checked king's square highlighted in check and checkmate,
check and checkmate/no-legal-moves status, fourfold-repetition
draw and perpetual-check loss, and reset. Move labels use
Japanese kifu notation: 同 for a repeated destination, 打 only when a
board piece could also reach the square, Association disambiguation
(上・寄・引・左・右・直) on ambiguous board moves, and 成/不成 for the promotion choice.
Rules adjudication and KIF parsing come from
[shogi-js-test](https://github.com/shogigod/shogi-js-test), pinned by
commit sha as a git dependency. KIF text pasted into the wide
textarea in the collapsible KIF panel can be loaded and replayed
with the same move list and navigation.

Engine integration is USI-neutral: `UsiEngineHandle` carries any USI
engine, and `App` accepts an optional `ai` config supplied by the host.
The Web transport (`createWebUsiWorker`) loads a `wasm-bindgen --target
web` glue URL injected by the host in a dedicated worker. The GUI sends
the full move history via `position startpos moves ...`, and every
`bestmove` is validated against shogi-js-test legal moves before
reaching the board.

Undefined yet: the desktop (macOS/Windows/GNU/Linux) React Native
runtime choice, native engine process transport, kifu export,
packaging per platform, and any time control (main time, byoyomi,
increment) beyond elapsed thinking time.

## Demo pages

`.github/workflows/pages.yml` deploys the web build to GitHub Pages as a
live preview of this repository's current `main`:
`https://shogigod.github.io/shogigod-gui/` (board) and
`https://shogigod.github.io/shogigod-gui/book.html` (a DB2016 (*.db)
book viewer demo). Consumers pin this repository by commit sha, so these
pages always show the latest GUI state, ahead of any pinned consumer.

## Development

```sh
pnpm install
pnpm exec nx check
pnpm exec nx test
pnpm exec nx build-web
```

## Piece images

The piece images in `assets/pieces/` are the hitomoji (one-kanji)
set from [Shogi Images](https://sunfish-shogi.github.io/shogi-images/),
dedicated to the public domain under CC0. The gote assets are
already drawn rotated 180 degrees; sente's king uses the 玉 variant
and gote's king the 王 variant.

## License

MIT (code); CC0 (piece images)
