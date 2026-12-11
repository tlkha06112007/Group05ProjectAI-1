"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  HelpCircle,
  Sparkles,
  Shuffle,
  Volume2,
  LoaderCircle,
  RotateCw,
  CheckCircle2,
  Layers,
  Plus,
  Trash2,
} from "lucide-react";
import katex from "katex";
import { cleanLatex } from "@/lib/lesson/inline";
import type { Lesson, LessonScene } from "@/lib/lesson/types";
import {
  hasSavedAiFlashcards,
  loadFlashcardProgress,
  saveFlashcardProgress,
} from "@/lib/lesson/flashcard-progress";
import { SAMPLE_LESSON } from "@/lib/lesson/sample-lesson";
import { useCopy } from "@/i18n/provider";
import { InlineText } from "@/components/player/InlineText";
import { FlashcardModal } from "@/components/player/FlashcardModal";

interface FlashcardItem {
  id: string;
  category: "concept" | "formula" | "quiz" | "example" | "summary";
  keyword: string;
  definition?: string;
  bullets: string[];
  formula?: string;
  explanation?: string;
}

function buildLessonFlashcards(scenes: LessonScene[], t: typeof COPY.en): FlashcardItem[] {
  const cards: FlashcardItem[] = [];

  for (let i = 0; i < scenes.length; i += 1) {
    const s = scenes[i];
    if (s.kind === "cover") continue;

    if (s.kind === "formula" || s.formula) {
      cards.push({
        id: `card-${s.id}`,
        category: "formula",
        keyword: s.title,
        definition: s.subtitle || t.defaultFormula,
        bullets: s.bullets || [],
        formula: s.formula,
        explanation: s.steps ? s.steps.join("\n") : undefined,
      });
      continue;
    }

    if (s.kind === "quiz" && s.quiz) {
      const q = s.quiz.question || s.title;
      const correct = s.quiz.options?.find((opt) => opt.isCorrect);
      cards.push({
        id: `card-${s.id}`,
        category: "quiz",
        keyword: q,
        definition: correct ? `${t.correctAnswerPrefix}: ${correct.text}` : s.subtitle,
        bullets: correct?.explanation ? [correct.explanation] : s.bullets || [],
        explanation: s.subtitle,
      });
      continue;
    }

    if (s.kind === "example") {
      cards.push({
        id: `card-${s.id}`,
        category: "example",
        keyword: s.title,
        definition: s.subtitle || t.defaultExample,
        bullets: s.steps && s.steps.length > 0 ? s.steps : s.bullets || [],
      });
      continue;
    }

    if (s.kind === "summary") {
      cards.push({
        id: `card-${s.id}`,
        category: "summary",
        keyword: s.title,
        definition: s.subtitle || t.defaultSummary,
        bullets: s.bullets || [],
      });
      continue;
    }

    // Default: concept
    cards.push({
      id: `card-${s.id}`,
      category: "concept",
      keyword: s.title,
      definition: s.subtitle || t.defaultConcept,
      bullets: s.bullets || [],
    });
  }

  return cards;
}

const COPY = {
  en: {
    backToLesson: "Back to lesson",
    backToLibrary: "Library",
    goToQuiz: "Quiz practice",
    practiceBtn: "Practice flashcards",
    shuffle: "Shuffle cards",
    unshuffle: "Original order",
    listCount: "List contains {n} flashcards",
    definitionLabel: "Definition / Core concept:",
    exampleLabel: "Key points / Examples:",
    explanationLabel: "Detailed explanation:",
    loading: "Loading flashcards…",
    emptyTitle: "No flashcards found",
    emptyDesc: "This lesson has no flashcard cards to preview.",
    catConcept: "Concept",
    catFormula: "Formula",
    catQuiz: "Check Question",
    catExample: "Example",
    catSummary: "Summary",
    lessonFallback: "Lesson",
    cardsUnit: "cards",
    correctAnswerPrefix: "Correct answer",
    defaultFormula: "Formula & Mathematical / Physical law",
    defaultExample: "Worked problem / Real-world scenario",
    defaultSummary: "Lesson summary",
    defaultConcept: "Core concept to remember",
    listenAudio: "Listen to pronunciation",
    pageHeading: "Flashcards: {title}",
    masteredCounter: "Mastered",
    reviewCounter: "Need review",
    filterAll: "All ({n})",
    filterMastered: "Mastered ({n})",
    filterReview: "Need review ({n})",
    markMasteredBtn: "Mastered",
    markReviewBtn: "Need review",
    generateAiBtn: "Generate AI Flashcards",
    regenerateAiBtn: "Regenerate with AI",
    generatingAiBtn: "Generating…",
    aiSourceBadge: "AI Generated",
    cardCountUnit: "{n} cards",
    deleteAiDeckBtn: "Delete AI deck",
    deletingBtn: "Deleting…",
    deleteCardBtn: "Delete card",
    deleteDeckTitle: "Delete AI flashcards?",
    deleteDeckDesc: "Remove the AI-generated flashcards from this lesson? Slide-based fallback cards will still remain available.",
    cancelBtn: "Cancel",
  },
  vi: {
    backToLesson: "Quay lại bài giảng",
    backToLibrary: "Thư viện bài học",
    goToQuiz: "Luyện trắc nghiệm",
    practiceBtn: "Luyện tập thẻ ghi nhớ",
    shuffle: "Xem ngẫu nhiên",
    unshuffle: "Thứ tự gốc",
    listCount: "Danh sách có {n} thẻ ghi nhớ",
    definitionLabel: "Định nghĩa / Bản chất:",
    exampleLabel: "Điểm quan trọng / Ví dụ:",
    explanationLabel: "Lời giải chi tiết:",
    loading: "Đang tải dữ liệu thẻ ghi nhớ…",
    emptyTitle: "Chưa có thẻ ghi nhớ",
    emptyDesc: "Bài học này chưa có đủ nội dung để tạo thẻ ghi nhớ.",
    catConcept: "Khái niệm",
    catFormula: "Công thức",
    catQuiz: "Tự kiểm tra",
    catExample: "Ví dụ",
    catSummary: "Tổng kết",
    lessonFallback: "Bài học",
    cardsUnit: "thẻ",
    correctAnswerPrefix: "Đáp án đúng",
    defaultFormula: "Công thức & Định luật toán học / vật lý",
    defaultExample: "Bài toán / Tình huống thực tế",
    defaultSummary: "Tổng kết toàn bài",
    defaultConcept: "Khái niệm cốt lõi cần ghi nhớ",
    listenAudio: "Nghe phát âm",
    pageHeading: "Thẻ ghi nhớ: {title}",
    masteredCounter: "Đã học kỹ",
    reviewCounter: "Cần review lại",
    filterAll: "Tất cả ({n})",
    filterMastered: "Đã học kỹ ({n})",
    filterReview: "Cần review lại ({n})",
    markMasteredBtn: "Đã học kỹ",
    markReviewBtn: "Cần review lại",
    generateAiBtn: "Tạo Flashcards (AI)",
    regenerateAiBtn: "Tạo lại bằng AI",
    generatingAiBtn: "Đang tạo thẻ…",
    aiSourceBadge: "Thẻ do AI tạo",
    cardCountUnit: "{n} thẻ",
    deleteAiDeckBtn: "Xóa bộ AI",
    deletingBtn: "Đang xóa…",
    deleteCardBtn: "Xóa thẻ",
    deleteDeckTitle: "Xóa bộ Flashcards AI?",
    deleteDeckDesc: "Bạn có chắc chắn muốn xóa toàn bộ thẻ ghi nhớ do AI tạo của bài học này? (Hệ thống vẫn có thể hiển thị lại thẻ mặc định từ slide nếu bài có nội dung).",
    cancelBtn: "Hủy",
  },
};

interface FlashcardClientProps {
  courseId: string | null;
}

export function FlashcardClient({ courseId }: FlashcardClientProps) {
  const t = useCopy(COPY);
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [loading, setLoading] = useState(true);
  const [shuffled, setShuffled] = useState(false);
  const [practiceOpen, setPracticeOpen] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [masteredIds, setMasteredIds] = useState<Set<string>>(new Set());
  const [reviewIds, setReviewIds] = useState<Set<string>>(new Set());
  const [filterMode, setFilterMode] = useState<"all" | "mastered" | "review">("all");
  const [cardCount, setCardCount] = useState<number>(12);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteDeckOpen, setDeleteDeckOpen] = useState(false);

  // Load lesson
  useEffect(() => {
    let cancelled = false;
    const fetchCourse = async () => {
      setLoading(true);
      try {
        if (!courseId) {
          const listRes = await fetch("/api/courses?limit=1", { cache: "no-store" });
          if (listRes.ok) {
            const listData = await listRes.json();
            const first = listData.courses?.[0];
            if (first?.id) {
              const res = await fetch(`/api/courses?id=${encodeURIComponent(first.id)}`, { cache: "no-store" });
              if (res.ok) {
                const data = await res.json();
                if (!cancelled && data.lesson) {
                  setLesson(data.lesson);
                  setLoading(false);
                  return;
                }
              }
            }
          }
          if (!cancelled) {
            setLesson(SAMPLE_LESSON);
            setLoading(false);
          }
          return;
        }

        const res = await fetch(`/api/courses?id=${encodeURIComponent(courseId)}`, { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          if (!cancelled && data.lesson) {
            setLesson(data.lesson);
            setLoading(false);
            return;
          }
        }
        if (!cancelled) {
          setLesson(SAMPLE_LESSON);
          setLoading(false);
        }
      } catch {
        if (!cancelled) {
          setLesson(SAMPLE_LESSON);
          setLoading(false);
        }
      }
    };

    void fetchCourse();
    return () => {
      cancelled = true;
    };
  }, [courseId]);

  const isAiDeck = hasSavedAiFlashcards(lesson);

  const rawCards = useMemo(() => {
    if (!lesson) return [];
    if (hasSavedAiFlashcards(lesson)) {
      return lesson.flashcards.map((fc) => ({
        id: fc.id,
        category: fc.category,
        keyword: fc.keyword,
        definition: fc.definition,
        bullets: fc.bullets || [],
        formula: fc.formula,
        explanation: fc.explanation,
      }));
    }
    if (!lesson.scenes) return [];
    return buildLessonFlashcards(lesson.scenes, t);
  }, [lesson, t]);

  useEffect(() => {
    if (!lesson?.id) return;
    const saved = loadFlashcardProgress(lesson.id);
    setMasteredIds(saved.masteredIds);
    setReviewIds(saved.reviewIds);
  }, [lesson?.id]);

  const toggleMastered = useCallback(
    (cardId: string) => {
      const nextMastered = new Set(masteredIds);
      const nextReview = new Set(reviewIds);
      if (nextMastered.has(cardId)) {
        nextMastered.delete(cardId);
      } else {
        nextMastered.add(cardId);
        nextReview.delete(cardId);
      }
      setMasteredIds(nextMastered);
      setReviewIds(nextReview);
      saveFlashcardProgress(lesson?.id, nextMastered, nextReview);
    },
    [lesson?.id, masteredIds, reviewIds],
  );

  const toggleReview = useCallback(
    (cardId: string) => {
      const nextMastered = new Set(masteredIds);
      const nextReview = new Set(reviewIds);
      if (nextReview.has(cardId)) {
        nextReview.delete(cardId);
      } else {
        nextReview.add(cardId);
        nextMastered.delete(cardId);
      }
      setMasteredIds(nextMastered);
      setReviewIds(nextReview);
      saveFlashcardProgress(lesson?.id, nextMastered, nextReview);
    },
    [lesson?.id, masteredIds, reviewIds],
  );

  const handleGenerateFlashcards = useCallback(async () => {
    if (!lesson?.id || generating) return;
    setGenerating(true);
    setGenError(null);
    try {
      const response = await fetch("/api/courses/flashcards", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          courseId: lesson.id,
          cardCount,
        }),
      });
      const payload = (await response.json()) as {
        error?: string;
        lesson?: Lesson;
      };
      if (!response.ok || !payload.lesson) {
        throw new Error(payload.error || "Không thể tạo bộ Flashcards mới.");
      }
      setLesson(payload.lesson);
      setMasteredIds(new Set());
      setReviewIds(new Set());
      saveFlashcardProgress(payload.lesson.id, new Set(), new Set());
      setFilterMode("all");
    } catch (err) {
      setGenError(err instanceof Error ? err.message : String(err));
    } finally {
      setGenerating(false);
    }
  }, [cardCount, generating, lesson?.id]);

  const handleDeleteFlashcards = useCallback(
    async (cardId?: string) => {
      if (!lesson?.id || deleting) return;
      setDeleting(true);
      setGenError(null);
      try {
        const query = cardId
          ? `courseId=${encodeURIComponent(lesson.id)}&cardId=${encodeURIComponent(cardId)}`
          : `courseId=${encodeURIComponent(lesson.id)}`;
        const response = await fetch(`/api/courses/flashcards?${query}`, {
          method: "DELETE",
        });
        const payload = (await response.json()) as {
          error?: string;
          lesson?: Lesson;
        };
        if (!response.ok || !payload.lesson) {
          throw new Error(payload.error || "Không thể xóa Flashcards.");
        }
        setLesson(payload.lesson);
        if (cardId) {
          const nextMastered = new Set(masteredIds);
          nextMastered.delete(cardId);
          const nextReview = new Set(reviewIds);
          nextReview.delete(cardId);
          setMasteredIds(nextMastered);
          setReviewIds(nextReview);
          saveFlashcardProgress(payload.lesson.id, nextMastered, nextReview);
        } else {
          setMasteredIds(new Set());
          setReviewIds(new Set());
          saveFlashcardProgress(payload.lesson.id, new Set(), new Set());
          setFilterMode("all");
          setDeleteDeckOpen(false);
        }
      } catch (err) {
        setGenError(err instanceof Error ? err.message : String(err));
      } finally {
        setDeleting(false);
      }
    },
    [deleting, lesson?.id, masteredIds, reviewIds],
  );

  const cards = useMemo(() => {
    if (!shuffled) return rawCards;
    return [...rawCards].sort(() => 0.5 - Math.random());
  }, [rawCards, shuffled]);

  const masteredCount = useMemo(
    () => rawCards.filter((c) => masteredIds.has(c.id)).length,
    [rawCards, masteredIds],
  );

  const reviewCount = useMemo(
    () => rawCards.filter((c) => reviewIds.has(c.id)).length,
    [rawCards, reviewIds],
  );

  const visibleCards = useMemo(() => {
    if (filterMode === "mastered") return cards.filter((c) => masteredIds.has(c.id));
    if (filterMode === "review") return cards.filter((c) => reviewIds.has(c.id));
    return cards;
  }, [cards, filterMode, masteredIds, reviewIds]);

  // Audio pronunciation
  const speakText = useCallback(async (cardId: string, text: string) => {
    if (speakingId) return;
    setSpeakingId(cardId);
    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      if (res.ok) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audio.onended = () => {
          setSpeakingId(null);
          URL.revokeObjectURL(url);
        };
        audio.onerror = () => setSpeakingId(null);
        await audio.play();
      } else {
        setSpeakingId(null);
      }
    } catch {
      setSpeakingId(null);
    }
  }, [speakingId]);

  if (loading) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3">
        <LoaderCircle className="h-8 w-8 animate-spin text-brand-400" />
        <p className="text-sm text-mist-300">{t.loading}</p>
      </div>
    );
  }

  if (cards.length === 0) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <div className="panel p-8">
          <Sparkles className="mx-auto h-12 w-12 text-mist-500" />
          <h2 className="mt-4 text-lg font-bold text-mist-100">{t.emptyTitle}</h2>
          <p className="mt-2 text-sm text-mist-400">{t.emptyDesc}</p>
          {lesson?.id ? (
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => void handleGenerateFlashcards()}
                disabled={generating}
                className="btn-primary text-xs px-4 py-2 font-semibold"
              >
                {generating ? (
                  <LoaderCircle className="h-3.5 w-3.5 animate-spin mr-1.5" />
                ) : (
                  <Plus className="h-3.5 w-3.5 mr-1.5" />
                )}
                {generating ? t.generatingAiBtn : t.generateAiBtn}
              </button>
              {genError ? <p className="w-full text-xs text-rose-400">{genError}</p> : null}
            </div>
          ) : null}
          <div className="mt-6 flex justify-center gap-3">
            {lesson?.id ? (
              <Link href={`/lesson?c=${encodeURIComponent(lesson.id)}`} className="btn-ghost text-xs">
                {t.backToLesson}
              </Link>
            ) : null}
            <Link href="/library" className="btn-ghost text-xs">
              {t.backToLibrary}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-ink-950 pb-20 text-mist-100">
      {/* Top Header Bar */}
      <header className="sticky top-0 z-30 border-b border-ink-800/80 bg-ink-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            {lesson?.id ? (
              <Link
                href={`/lesson?c=${encodeURIComponent(lesson.id)}`}
                className="flex items-center gap-1.5 rounded-lg border border-ink-700 bg-ink-900/60 px-3 py-1.5 text-xs font-semibold text-mist-300 transition-colors hover:border-brand-500/50 hover:bg-ink-800 hover:text-mist-50"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t.backToLesson}</span>
              </Link>
            ) : (
              <Link
                href="/library"
                className="flex items-center gap-1.5 rounded-lg border border-ink-700 bg-ink-900/60 px-3 py-1.5 text-xs font-semibold text-mist-300 transition-colors hover:border-brand-500/50 hover:bg-ink-800 hover:text-mist-50"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t.backToLibrary}</span>
              </Link>
            )}

            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold text-mist-50 sm:text-base">
                {t.pageHeading.replace("{title}", lesson?.title || t.lessonFallback)}
              </h1>
              <p className="text-[11px] text-mist-400 truncate">
                {lesson?.subject} {lesson?.grade ? `· ${lesson.grade}` : ""} · {cards.length} {t.cardsUnit}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {lesson?.id ? (
              <Link
                href={`/quiz?c=${encodeURIComponent(lesson.id)}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-gold-500/40 bg-gold-500/10 px-3 py-1.5 text-xs font-semibold text-gold-300 transition-colors hover:border-gold-400 hover:bg-gold-500/20"
                title={t.goToQuiz}
              >
                <HelpCircle className="h-3.5 w-3.5 text-gold-400" />
                <span className="hidden sm:inline">{t.goToQuiz}</span>
              </Link>
            ) : null}

            <button
              type="button"
              onClick={() => setPracticeOpen(true)}
              className="btn btn-primary text-xs py-1.5 px-3.5 font-semibold shadow-md"
            >
              <Sparkles className="h-3.5 w-3.5 mr-1" />
              <span>{t.practiceBtn}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="mx-auto mt-6 max-w-4xl px-4 sm:px-6 space-y-6">
        {/* Title & Practice Banner */}
        <div className="text-center space-y-3">
          <h2 className="text-2xl font-bold tracking-tight text-mist-50 sm:text-3xl">
            {t.pageHeading.replace("{title}", lesson?.title || t.lessonFallback)}
          </h2>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => setPracticeOpen(true)}
              className="btn btn-primary w-full max-w-xs py-3 text-sm font-bold shadow-lg"
            >
              <Sparkles className="h-4 w-4 mr-2" />
              {t.practiceBtn}
            </button>

            <div className="flex items-center gap-2">
              <select
                aria-label="Card count"
                value={cardCount}
                onChange={(e) => setCardCount(Number(e.target.value))}
                className="rounded-xl border border-ink-700 bg-ink-950/80 px-2.5 py-2.5 text-xs text-mist-200"
              >
                {[8, 12, 18, 24].map((cnt) => (
                  <option key={cnt} value={cnt}>
                    {t.cardCountUnit.replace("{n}", String(cnt))}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void handleGenerateFlashcards()}
                disabled={generating || !lesson?.id}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25 disabled:opacity-50"
              >
                {generating ? (
                  <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Layers className="h-3.5 w-3.5" />
                )}
                <span>
                  {generating
                    ? t.generatingAiBtn
                    : isAiDeck
                      ? t.regenerateAiBtn
                      : t.generateAiBtn}
                </span>
              </button>
              {isAiDeck ? (
                <button
                  type="button"
                  onClick={() => setDeleteDeckOpen(true)}
                  disabled={deleting || generating || !lesson?.id}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2.5 text-xs font-semibold text-rose-300 transition-colors hover:bg-rose-500/20 disabled:opacity-50"
                  title={t.deleteAiDeckBtn}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{t.deleteAiDeckBtn}</span>
                </button>
              ) : null}
            </div>
          </div>

          {genError ? <p className="text-xs text-rose-400">{genError}</p> : null}

          {/* 2 Study Progress Counters: Đã học kỹ & Cần review lại */}
          <div className="mx-auto grid max-w-2xl grid-cols-2 gap-3 pt-2">
            <button
              type="button"
              onClick={() => setFilterMode((prev) => (prev === "mastered" ? "all" : "mastered"))}
              className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-left transition-all ${
                filterMode === "mastered"
                  ? "border-emerald-500 bg-emerald-500/15 ring-1 ring-emerald-500/60"
                  : "border-emerald-500/30 bg-emerald-500/5 hover:border-emerald-500/60"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-emerald-200">{t.masteredCounter}</p>
                  <p className="text-[11px] text-mist-400">
                    {masteredCount} / {rawCards.length} {t.cardsUnit}
                  </p>
                </div>
              </div>
              <span className="font-mono text-xl font-bold text-emerald-300">{masteredCount}</span>
            </button>

            <button
              type="button"
              onClick={() => setFilterMode((prev) => (prev === "review" ? "all" : "review"))}
              className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-left transition-all ${
                filterMode === "review"
                  ? "border-amber-500 bg-amber-500/15 ring-1 ring-amber-500/60"
                  : "border-amber-500/30 bg-amber-500/5 hover:border-amber-500/60"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <RotateCw className="h-5 w-5 text-amber-400 shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-amber-200">{t.reviewCounter}</p>
                  <p className="text-[11px] text-mist-400">
                    {reviewCount} / {rawCards.length} {t.cardsUnit}
                  </p>
                </div>
              </div>
              <span className="font-mono text-xl font-bold text-amber-300">{reviewCount}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-800/80 pb-3 pt-3 text-xs text-mist-400">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setFilterMode("all")}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                  filterMode === "all"
                    ? "border-brand-500 bg-brand-500/20 text-brand-200"
                    : "border-ink-700 bg-ink-900/60 text-mist-300 hover:text-mist-100"
                }`}
              >
                {t.filterAll.replace("{n}", String(rawCards.length))}
              </button>
              <button
                type="button"
                onClick={() => setFilterMode("mastered")}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                  filterMode === "mastered"
                    ? "border-emerald-500 bg-emerald-500/20 text-emerald-200"
                    : "border-ink-700 bg-ink-900/60 text-mist-300 hover:text-mist-100"
                }`}
              >
                {t.filterMastered.replace("{n}", String(masteredCount))}
              </button>
              <button
                type="button"
                onClick={() => setFilterMode("review")}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                  filterMode === "review"
                    ? "border-amber-500 bg-amber-500/20 text-amber-200"
                    : "border-ink-700 bg-ink-900/60 text-mist-300 hover:text-mist-100"
                }`}
              >
                {t.filterReview.replace("{n}", String(reviewCount))}
              </button>
            </div>

            <div className="flex items-center gap-2">
              {isAiDeck ? (
                <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  {t.aiSourceBadge}
                </span>
              ) : null}
              <button
                type="button"
                onClick={() => setShuffled((s) => !s)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-ink-700 bg-ink-900/60 px-2.5 py-1 text-mist-300 hover:text-mist-100"
              >
                <Shuffle className="h-3.5 w-3.5 text-brand-300" />
                <span>{shuffled ? t.unshuffle : t.shuffle}</span>
              </button>

              <span className="font-medium text-mist-400">
                {t.listCount.replace("{n}", String(visibleCards.length))}
              </span>
            </div>
          </div>
        </div>

        {/* 1. Preview List of all Cards (Xem trước toàn bộ thẻ) */}
        <div className="space-y-4">
          {visibleCards.map((card, idx) => {
            const isMastered = masteredIds.has(card.id);
            const isReview = reviewIds.has(card.id);
            const catBadge = {
              concept: t.catConcept,
              formula: t.catFormula,
              quiz: t.catQuiz,
              example: t.catExample,
              summary: t.catSummary,
            }[card.category];

            const renderedFormula = card.formula
              ? (() => {
                  try {
                    return katex.renderToString(cleanLatex(card.formula), {
                      displayMode: true,
                      throwOnError: false,
                    });
                  } catch {
                    return card.formula;
                  }
                })()
              : null;

            return (
              <div
                key={card.id}
                className={`panel p-5 sm:p-6 rounded-2xl border bg-ink-900/70 transition-all hover:bg-ink-900 ${
                  isMastered
                    ? "border-emerald-500/50"
                    : isReview
                      ? "border-amber-500/50"
                      : "border-ink-700 hover:border-ink-600"
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  {/* Left content: Keyword, Definition, Examples */}
                  <div className="space-y-3 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="flex h-5 w-5 items-center justify-center rounded-md bg-ink-800 font-mono text-[11px] font-bold text-mist-400">
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <h3 className="text-base sm:text-lg font-bold text-mist-50">
                        <InlineText text={card.keyword} />
                      </h3>
                      <span className="rounded-md border border-brand-500/30 bg-brand-500/10 px-2 py-0.5 text-[10px] font-semibold text-brand-300">
                        {catBadge}
                      </span>
                      <button
                        type="button"
                        onClick={() => void speakText(card.id, `${card.keyword}. ${card.definition || ""}`)}
                        disabled={speakingId === card.id}
                        className="flex h-6 w-6 items-center justify-center rounded-full border border-ink-700 bg-ink-800 text-mist-400 hover:text-brand-300 transition-colors"
                        title={t.listenAudio}
                      >
                        {speakingId === card.id ? (
                          <LoaderCircle className="h-3 w-3 animate-spin text-brand-300" />
                        ) : (
                          <Volume2 className="h-3 w-3" />
                        )}
                      </button>
                    </div>

                    {/* Definition */}
                    {card.definition ? (
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-mist-500">
                          {t.definitionLabel}
                        </p>
                        <p className="mt-0.5 text-xs sm:text-sm text-mist-200 leading-relaxed font-medium">
                          <InlineText text={card.definition} />
                        </p>
                      </div>
                    ) : null}

                    {/* Formula if present */}
                    {renderedFormula ? (
                      <div
                        className="my-2 overflow-x-auto rounded-lg bg-ink-950/60 p-3 text-mist-50"
                        dangerouslySetInnerHTML={{ __html: renderedFormula }}
                      />
                    ) : null}

                    {/* Bullets / Examples */}
                    {card.bullets.length > 0 ? (
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-mist-500">
                          {t.exampleLabel}
                        </p>
                        <ul className="mt-1 space-y-1 text-xs sm:text-sm text-mist-300 leading-relaxed">
                          {card.bullets.map((b, bIdx) => (
                            <li key={bIdx} className="flex items-start gap-2">
                              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-400" />
                              <span>
                                <InlineText text={b} />
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    {/* Progress toggle actions */}
                    <div className="flex flex-wrap items-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => toggleMastered(card.id)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                          isMastered
                            ? "border-emerald-500 bg-emerald-500/20 text-emerald-200"
                            : "border-ink-700 bg-ink-950/60 text-mist-400 hover:border-emerald-500/50 hover:text-emerald-200"
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>{t.markMasteredBtn}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleReview(card.id)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                          isReview
                            ? "border-amber-500 bg-amber-500/20 text-amber-200"
                            : "border-ink-700 bg-ink-950/60 text-mist-400 hover:border-amber-500/50 hover:text-amber-200"
                        }`}
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                        <span>{t.markReviewBtn}</span>
                      </button>
                      {isAiDeck ? (
                        <button
                          type="button"
                          disabled={deleting}
                          onClick={() => void handleDeleteFlashcards(card.id)}
                          title={t.deleteCardBtn}
                          aria-label={`${t.deleteCardBtn}: ${card.keyword}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-ink-700 bg-ink-950/60 px-2.5 py-1 text-xs font-medium text-mist-400 transition-colors hover:border-rose-500/50 hover:bg-rose-500/10 hover:text-rose-300 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">{t.deleteCardBtn}</span>
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {/* Right side: Visual illustration or icon block */}
                  <div className="shrink-0 sm:self-center">
                    <div className="flex h-20 w-20 sm:h-24 sm:w-24 items-center justify-center rounded-2xl border border-ink-700/80 bg-ink-950/50 text-brand-300 shadow-inner">
                      {card.category === "formula" ? (
                        <div className="font-mono text-xl font-bold text-gold-300">f(x)</div>
                      ) : card.category === "quiz" ? (
                        <HelpCircle className="h-9 w-9 text-gold-400" />
                      ) : card.category === "example" ? (
                        <Sparkles className="h-9 w-9 text-brand-400" />
                      ) : (
                        <BookOpen className="h-9 w-9 text-brand-300" />
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Bottom Practice CTA */}
        <div className="text-center pt-4">
          <button
            type="button"
            onClick={() => setPracticeOpen(true)}
            className="btn btn-primary w-full max-w-md py-3 text-sm font-bold shadow-lg"
          >
            <Sparkles className="h-4 w-4 mr-2" />
            {t.practiceBtn}
          </button>
        </div>
      </main>

      {/* 2. Interactive Practice Modal (Luyện tập flashcards có lật mặt trước/sau) */}
      {lesson ? (
        <FlashcardModal
          open={practiceOpen}
          lesson={lesson}
          onClose={() => setPracticeOpen(false)}
          onProgressChange={(nextMastered, nextReview) => {
            setMasteredIds(new Set(nextMastered));
            setReviewIds(new Set(nextReview));
          }}
        />
      ) : null}

      {/* Confirm delete AI flashcards deck */}
      {deleteDeckOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink-950/80 p-4 backdrop-blur-sm"
          onClick={() => !deleting && setDeleteDeckOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-ink-700 bg-ink-900 p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-400">
                <Trash2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-mist-50">{t.deleteDeckTitle}</h3>
                <p className="text-xs text-mist-400">{lesson?.title}</p>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-mist-300">{t.deleteDeckDesc}</p>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteDeckOpen(false)}
                className="btn-ghost text-xs px-3.5 py-2 rounded-xl"
              >
                {t.cancelBtn}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDeleteFlashcards()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white shadow-md hover:bg-rose-500 disabled:opacity-50"
              >
                {deleting ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                <span>{deleting ? t.deletingBtn : t.deleteAiDeckBtn}</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
