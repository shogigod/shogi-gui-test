// KIF export: the played line, as a KIF record with the standard
// version header naming UTF-8, plus the web download. Also the
// position identity key used to match book entries.
import { formatKifGame, formatSfen, parseUsiGame } from "shogi-js-test";
import { currentPosition, type Game } from "./game";
import { moveToUsi, toLib } from "./shogi";

// KIF export of the played line (the whole line including any redo
// tail; the cursor is only a view). The initial position is carried
// as SFEN, so games loaded from arbitrary KIF initial positions
// export faithfully.
export function exportKif(game: Game): string {
  const initialSfen = formatSfen(toLib(game.positions[0]!));
  const moves = game.played.map((played) => moveToUsi(played.move));
  const command =
    moves.length === 0
      ? `position sfen ${initialSfen}`
      : `position sfen ${initialSfen} moves ${moves.join(" ")}`;
  return formatKifGame(parseUsiGame(command), { versionHeader: true });
}

// Position identity key for a GUI position: board, hands, and side
// to move (ply ignored), used to match book entries.
export function positionKeyOf(game: Game): string {
  return formatSfen(toLib(currentPosition(game)))
    .split(" ")
    .slice(0, 3)
    .join(" ");
}

// Download text as a file on web; returns false where downloading is
// undefined (native platforms).
export function downloadText(filename: string, text: string): boolean {
  if (
    typeof document === "undefined" ||
    typeof Blob === "undefined" ||
    typeof URL === "undefined" ||
    typeof URL.createObjectURL !== "function"
  ) {
    return false;
  }
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

// Copy text to the clipboard on web; false elsewhere or when the
// clipboard is unavailable.
export function copyText(text: string): boolean {
  if (
    typeof navigator === "undefined" ||
    !navigator.clipboard ||
    typeof navigator.clipboard.writeText !== "function"
  ) {
    return false;
  }
  void navigator.clipboard.writeText(text).catch(() => {});
  return true;
}
