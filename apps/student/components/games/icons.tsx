import {
  ArrowLeftRight,
  BookOpen,
  Coffee,
  Dices,
  Film,
  Gamepad2,
  Hash,
  Home,
  ListX,
  Moon,
  Music,
  Shirt,
  Smartphone,
  Sparkles,
  Sun,
  Utensils,
  type LucideIcon,
} from "lucide-react";
import type { GameType } from "@campus/shared";

const QUESTION_ICONS: Record<string, LucideIcon> = {
  book: BookOpen,
  moon: Moon,
  sun: Sun,
  music: Music,
  food: Utensils,
  home: Home,
  coffee: Coffee,
  shirt: Shirt,
  game: Gamepad2,
  sparkle: Sparkles,
  phone: Smartphone,
  film: Film,
};

/** The icon for a This or That question (a sparkle if it's one we don't know). */
export function QuestionIcon({ icon, className }: { icon: string; className?: string }) {
  const Icon = QUESTION_ICONS[icon] ?? Sparkles;
  return <Icon aria-hidden className={className} />;
}

export const GAME_ICONS: Record<GameType | "ayo", LucideIcon> = {
  this_or_that: ArrowLeftRight,
  two_truths: ListX,
  tic_tac_toe: Hash,
  ayo: Dices,
};

/** Each game's colour: a solid tile colour for the sheet, a tint for the card strip. All fixed backgrounds. */
export const GAME_TINT: Record<GameType | "ayo", { tile: string; strip: string }> = {
  this_or_that: { tile: "bg-coral", strip: "bg-coral-tint" },
  two_truths: { tile: "bg-sunny", strip: "bg-sunny-tint" },
  tic_tac_toe: { tile: "bg-mint-tint", strip: "bg-mint-tint" },
  ayo: { tile: "bg-lilac", strip: "bg-lilac" },
};
