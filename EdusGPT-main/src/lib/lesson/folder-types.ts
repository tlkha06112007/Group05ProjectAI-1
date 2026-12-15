import type { LessonFlashcard, QuizSet } from "./types.ts";

export const MAX_FOLDER_LESSONS = 5;

export const FOLDER_COLORS = [
  "brand",
  "gold",
  "emerald",
  "sky",
  "amber",
  "ember",
] as const;

export type FolderColor = (typeof FOLDER_COLORS)[number];

export interface LessonFolder {
  id: string;
  name: string;
  description?: string;
  color: FolderColor;
  language?: "en" | "vi";
  courseIds: string[];
  quizSets: QuizSet[];
  flashcards: LessonFlashcard[];
  flashcardTranslations?: Partial<Record<"en" | "vi", LessonFlashcard[]>>;
  createdAt: string;
  updatedAt: string;
}

export function isFolderColor(value: unknown): value is FolderColor {
  return (
    typeof value === "string" &&
    (FOLDER_COLORS as readonly string[]).includes(value)
  );
}
