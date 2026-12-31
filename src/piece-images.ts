// Piece images: the hitomoji (one-kanji) set from Shogi Images,
// dedicated to the public domain under CC0. The gote assets are
// already drawn rotated 180 degrees; sente's king is the 玉 variant
// (king2) and gote's king is the 王 variant (king).
import type { ImageSourcePropType } from "react-native";
import type { BaseKind, Color, Piece } from "./shogi";
import goteBishop from "../assets/pieces/gote_bishop.png";
import goteDragon from "../assets/pieces/gote_dragon.png";
import goteGold from "../assets/pieces/gote_gold.png";
import goteHorse from "../assets/pieces/gote_horse.png";
import goteKing from "../assets/pieces/gote_king.png";
import goteKnight from "../assets/pieces/gote_knight.png";
import goteLance from "../assets/pieces/gote_lance.png";
import gotePawn from "../assets/pieces/gote_pawn.png";
import gotePromKnight from "../assets/pieces/gote_prom_knight.png";
import gotePromLance from "../assets/pieces/gote_prom_lance.png";
import gotePromPawn from "../assets/pieces/gote_prom_pawn.png";
import gotePromSilver from "../assets/pieces/gote_prom_silver.png";
import goteRook from "../assets/pieces/gote_rook.png";
import goteSilver from "../assets/pieces/gote_silver.png";
import senteBishop from "../assets/pieces/sente_bishop.png";
import senteDragon from "../assets/pieces/sente_dragon.png";
import senteGold from "../assets/pieces/sente_gold.png";
import senteHorse from "../assets/pieces/sente_horse.png";
import senteKing2 from "../assets/pieces/sente_king2.png";
import senteKnight from "../assets/pieces/sente_knight.png";
import senteLance from "../assets/pieces/sente_lance.png";
import sentePawn from "../assets/pieces/sente_pawn.png";
import sentePromKnight from "../assets/pieces/sente_prom_knight.png";
import sentePromLance from "../assets/pieces/sente_prom_lance.png";
import sentePromPawn from "../assets/pieces/sente_prom_pawn.png";
import sentePromSilver from "../assets/pieces/sente_prom_silver.png";
import senteRook from "../assets/pieces/sente_rook.png";
import senteSilver from "../assets/pieces/sente_silver.png";

// Asset file name for one piece identity, e.g. sente_prom_pawn.png.
export function pieceImageName(piece: Piece): string {
  const prefix = piece.color === "sente" ? "sente_" : "gote_";
  if (piece.kind === "OU") return `${prefix}${piece.color === "sente" ? "king2" : "king"}.png`;
  const promoted: Partial<Record<BaseKind, string>> = {
    HI: "dragon",
    KA: "horse",
    GI: "prom_silver",
    KE: "prom_knight",
    KY: "prom_lance",
    FU: "prom_pawn",
  };
  const base: Record<BaseKind, string> = {
    OU: "king",
    HI: "rook",
    KA: "bishop",
    KI: "gold",
    GI: "silver",
    KE: "knight",
    KY: "lance",
    FU: "pawn",
  };
  return `${prefix}${piece.promoted ? (promoted[piece.kind] ?? base[piece.kind]) : base[piece.kind]}.png`;
}

// Bundled image source per asset file name.
const SOURCES: Record<string, ImageSourcePropType> = {
  "gote_bishop.png": goteBishop,
  "gote_dragon.png": goteDragon,
  "gote_gold.png": goteGold,
  "gote_horse.png": goteHorse,
  "gote_king.png": goteKing,
  "gote_knight.png": goteKnight,
  "gote_lance.png": goteLance,
  "gote_pawn.png": gotePawn,
  "gote_prom_knight.png": gotePromKnight,
  "gote_prom_lance.png": gotePromLance,
  "gote_prom_pawn.png": gotePromPawn,
  "gote_prom_silver.png": gotePromSilver,
  "gote_rook.png": goteRook,
  "gote_silver.png": goteSilver,
  "sente_bishop.png": senteBishop,
  "sente_dragon.png": senteDragon,
  "sente_gold.png": senteGold,
  "sente_horse.png": senteHorse,
  "sente_king2.png": senteKing2,
  "sente_knight.png": senteKnight,
  "sente_lance.png": senteLance,
  "sente_pawn.png": sentePawn,
  "sente_prom_knight.png": sentePromKnight,
  "sente_prom_lance.png": sentePromLance,
  "sente_prom_pawn.png": sentePromPawn,
  "sente_prom_silver.png": sentePromSilver,
  "sente_rook.png": senteRook,
  "sente_silver.png": senteSilver,
};

// Image source for a board or hand piece.
export const pieceImageSource = (piece: Piece): ImageSourcePropType =>
  SOURCES[pieceImageName(piece)];

// Whether the image needs a 180-degree turn for this viewpoint.
// Sente assets stand upright and gote assets are pre-rotated, so in
// sente viewpoint neither turns; in gote viewpoint both turn.
export const pieceImageRotated = (orientation: Color): boolean => orientation === "gote";
