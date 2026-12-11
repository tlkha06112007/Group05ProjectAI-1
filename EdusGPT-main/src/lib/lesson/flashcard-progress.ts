import type { Lesson, LessonFlashcard } from "./types";

export interface FlashcardProgress {
  mastered: string[];
  review: string[];
}

function progressKey(lessonId: string): string {
  return `edusgpt.flashcard-progress.v1.${lessonId}`;
}

export function loadFlashcardProgress(lessonId?: string): {
  masteredIds: Set<string>;
  reviewIds: Set<string>;
} {
  if (!lessonId || typeof window === "undefined") {
    return { masteredIds: new Set(), reviewIds: new Set() };
  }
  try {
    const raw = window.localStorage.getItem(progressKey(lessonId));
    if (!raw) return { masteredIds: new Set(), reviewIds: new Set() };
    const parsed = JSON.parse(raw) as Partial<FlashcardProgress>;
    const masteredIds = new Set(
      Array.isArray(parsed.mastered) ? parsed.mastered.filter((x) => typeof x === "string") : [],
    );
    const reviewIds = new Set(
      Array.isArray(parsed.review) ? parsed.review.filter((x) => typeof x === "string") : [],
    );
    return { masteredIds, reviewIds };
  } catch {
    return { masteredIds: new Set(), reviewIds: new Set() };
  }
}

export function saveFlashcardProgress(
  lessonId: string | undefined,
  masteredIds: ReadonlySet<string>,
  reviewIds: ReadonlySet<string>,
): void {
  if (!lessonId || typeof window === "undefined") return;
  try {
    const payload: FlashcardProgress = {
      mastered: [...masteredIds],
      review: [...reviewIds],
    };
    window.localStorage.setItem(progressKey(lessonId), JSON.stringify(payload));
  } catch {
    /* ignore storage quota or private mode failures */
  }
}

export function hasSavedAiFlashcards(lesson: Lesson | null | undefined): lesson is Lesson & {
  flashcards: LessonFlashcard[];
} {
  return Boolean(lesson && Array.isArray(lesson.flashcards) && lesson.flashcards.length > 0);
}
