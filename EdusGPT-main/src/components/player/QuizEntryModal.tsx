"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BookOpenCheck,
  HelpCircle,
  Layers,
  LoaderCircle,
  Plus,
  Sparkles,
  TriangleAlert,
  X,
} from "lucide-react";
import type { Lesson, QuizSet } from "@/lib/lesson/types";
import { extractQuizSetsOf } from "@/lib/lesson/quiz";
import { ensureGsap, prefersReducedMotion } from "@/lib/gsap";
import { GeneratingModal } from "./GeneratingModal";
import { readStoredLang, useCopy, useLang } from "@/i18n/provider";

const QUESTION_COUNTS = [5, 10, 15, 20] as const;

const COPY = {
  en: {
    modalTitle: "Lesson Quiz",
    closeAria: "Close quiz dialog",
    emptyBadge: "Not created yet",
    emptyTitle: "No quiz created for this lesson yet...",
    emptyDesc:
      "Generate an AI multiple-choice quiz tailored to this lesson's slides and narration so you can test your understanding.",
    createQuizBtn: "Create Quiz",
    creatingQuizBtn: "Generating questions…",
    creatingHint: "AI is reading the lesson and crafting questions…",
    questionCountLabel: "Number of questions",
    questionsUnit: "Qs",
    availableSetsLabel: "Available sets",
    setsSummary: "{sets} quiz set(s) · {questions} questions",
    createdNotice: "Added \"{title}\". Ready to practice or generate more.",
    goToQuizBadge: "Ready to practice",
    goToQuizTitle: "Go to Quiz page",
    goToQuizDesc: "Open the full interactive quiz room with timer, shuffle, and explanations.",
    goToQuizAction: "Start practicing",
    createMoreBadge: "AI Generator",
    createMoreTitle: "Create more Quiz",
    createMoreDesc: "Generate another non-overlapping set of questions for extra practice.",
    createMoreAction: "Generate new set",
    generatingMoreAction: "Generating…",
    createFailed: "Could not create quiz.",
  },
  vi: {
    modalTitle: "Trắc nghiệm bài giảng",
    closeAria: "Đóng hộp thoại trắc nghiệm",
    emptyBadge: "Chưa có dữ liệu",
    emptyTitle: "Chưa có bài quiz nào cho bài giảng này...",
    emptyDesc:
      "Tạo ngay một bộ câu hỏi trắc nghiệm bằng AI bám sát nội dung slide và lời giảng để ôn tập hiệu quả.",
    createQuizBtn: "Tạo quiz ngay",
    creatingQuizBtn: "Đang soạn câu hỏi…",
    creatingHint: "AI đang đọc nội dung bài giảng và tạo bộ câu hỏi…",
    questionCountLabel: "Số lượng câu hỏi",
    questionsUnit: "câu",
    availableSetsLabel: "Bộ quiz hiện có",
    setsSummary: "{sets} bộ quiz · {questions} câu hỏi",
    createdNotice: "Đã tạo \"{title}\". Bạn có thể vào làm bài hoặc tạo thêm bộ mới.",
    goToQuizBadge: "Sẵn sàng luyện tập",
    goToQuizTitle: "Vào trang Quiz",
    goToQuizDesc: "Mở giao diện làm bài đầy đủ với đồng hồ, đảo câu và giải thích chi tiết.",
    goToQuizAction: "Bắt đầu làm bài",
    createMoreBadge: "Sinh bằng AI",
    createMoreTitle: "Tạo thêm Quiz",
    createMoreDesc: "Sinh thêm một bộ câu hỏi mới không trùng lặp để luyện tập thêm.",
    createMoreAction: "Tạo bộ mới",
    generatingMoreAction: "Đang tạo…",
    createFailed: "Không thể tạo bộ quiz.",
  },
};

interface QuizEntryModalProps {
  open: boolean;
  lesson: Lesson;
  onClose: () => void;
  onLessonUpdated: (updated: Lesson) => void;
}

export function QuizEntryModal({
  open,
  lesson,
  onClose,
  onLessonUpdated,
}: QuizEntryModalProps) {
  const t = useCopy(COPY);
  const lang = useLang();
  const router = useRouter();
  const [rendered, setRendered] = useState(open);
  const [questionCount, setQuestionCount] = useState<number>(10);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const backdropRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const itemsRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const handleCancelGeneration = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  const quizSets = useMemo(() => extractQuizSetsOf(lesson), [lesson]);
  const totalQuestions = useMemo(
    () => quizSets.reduce((sum, set) => sum + set.questions.length, 0),
    [quizSets],
  );

  // Manage mount/unmount with GSAP entrance & exit animations
  useEffect(() => {
    if (open) {
      setRendered(true);
      setError(null);
      return;
    }
    if (!rendered) return;

    const backdrop = backdropRef.current;
    const dialog = dialogRef.current;
    if (!backdrop || !dialog || prefersReducedMotion()) {
      setRendered(false);
      return;
    }

    const gsap = ensureGsap();
    gsap.killTweensOf([backdrop, dialog]);
    const tl = gsap.timeline({
      onComplete: () => setRendered(false),
    });
    tl.to(dialog, {
      opacity: 0,
      y: 12,
      scale: 0.96,
      duration: 0.18,
      ease: "power2.in",
    }).to(
      backdrop,
      {
        opacity: 0,
        duration: 0.16,
        ease: "power2.in",
      },
      "<0.04",
    );

    return () => {
      tl.kill();
    };
  }, [open, rendered]);

  // Run entrance animation once mounted when `open` is true
  useEffect(() => {
    if (!open || !rendered) return;
    const backdrop = backdropRef.current;
    const dialog = dialogRef.current;
    if (!backdrop || !dialog || prefersReducedMotion()) return;

    const gsap = ensureGsap();
    gsap.killTweensOf([backdrop, dialog]);

    const tl = gsap.timeline();
    tl.fromTo(
      backdrop,
      { opacity: 0 },
      { opacity: 1, duration: 0.22, ease: "power2.out" },
    ).fromTo(
      dialog,
      { opacity: 0, y: 20, scale: 0.94 },
      { opacity: 1, y: 0, scale: 1, duration: 0.34, ease: "back.out(1.35)" },
      "<0.03",
    );

    if (itemsRef.current) {
      const children = itemsRef.current.querySelectorAll("[data-quiz-animate]");
      if (children.length > 0) {
        tl.fromTo(
          children,
          { opacity: 0, y: 10 },
          { opacity: 1, y: 0, duration: 0.26, stagger: 0.05, ease: "power2.out" },
          "-=0.18",
        );
      }
    }

    return () => {
      tl.kill();
    };
  }, [open, rendered]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !generating) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, generating, onClose]);

  const handleGenerateQuiz = useCallback(async () => {
    if (!lesson.id || generating) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setGenerating(true);
    setError(null);
    try {
      const response = await fetch("/api/courses/quiz", {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          courseId: lesson.id,
          questionCount,
          language: readStoredLang() ?? lang,
        }),
      });
      const payload = (await response.json()) as {
        error?: string;
        lesson?: Lesson;
        quizSet?: QuizSet;
      };
      if (!response.ok || !payload.lesson) {
        throw new Error(payload.error || t.createFailed);
      }
      const targetUrl = payload.quizSet?.id
        ? `/quiz?c=${encodeURIComponent(lesson.id)}&set=${encodeURIComponent(payload.quizSet.id)}`
        : `/quiz?c=${encodeURIComponent(lesson.id)}`;
      onLessonUpdated(payload.lesson);
      onClose();
      if (document.fullscreenElement) {
        void document.exitFullscreen?.().catch(() => undefined);
      }
      router.push(targetUrl);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setError(err instanceof Error ? err.message : t.createFailed);
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setGenerating(false);
    }
  }, [lesson.id, generating, questionCount, lang, onLessonUpdated, onClose, router, t.createFailed]);

  if (!rendered) return null;

  const hasQuizzes = quizSets.length > 0;

  return (
    <div
      ref={backdropRef}
      role="dialog"
      aria-modal="true"
      aria-label={t.modalTitle}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md"
      onClick={() => {
        if (!generating) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="relative flex max-h-[92vh] w-full max-w-2xl flex-col overflow-y-auto rounded-3xl border border-ink-700/80 bg-ink-900 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Subtle top accent glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-brand-500/15 via-brand-500/5 to-transparent"
        />

        {/* Header */}
        <div className="relative flex items-center justify-between border-b border-ink-800/80 px-6 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-brand-500/30 bg-brand-500/15 text-brand-300 shadow-inner">
              <HelpCircle className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold tracking-tight text-mist-50">
                {t.modalTitle}
              </h2>
              <p className="truncate text-xs text-mist-400">{lesson.title}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={generating}
            aria-label={t.closeAria}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-ink-700/70 bg-ink-850/60 text-mist-400 transition-colors hover:border-ink-600 hover:bg-ink-800 hover:text-mist-100 disabled:pointer-events-none disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div ref={itemsRef} className="relative space-y-4 p-6">
          {!hasQuizzes ? (
            <div
              data-quiz-animate
              className="flex flex-col items-center rounded-2xl border border-brand-500/35 bg-gradient-to-br from-brand-500/15 via-ink-900 to-ink-950/80 px-6 py-8 text-center"
            >
              <div className="relative mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-brand-500/30 bg-brand-500/15 text-brand-300">
                <Sparkles className="h-7 w-7" />
              </div>

              <span className="inline-flex items-center rounded-full border border-brand-500/30 bg-brand-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-brand-200">
                {t.emptyBadge}
              </span>

              <h3 className="mt-3 text-lg font-bold text-mist-50">{t.emptyTitle}</h3>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-mist-300">
                {t.emptyDesc}
              </p>

              {/* Segmented question count selector */}
              <div className="mt-6 flex flex-col items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-mist-400">
                  {t.questionCountLabel}
                </span>
                <div className="inline-flex rounded-xl border border-ink-700/80 bg-ink-950/70 p-1">
                  {QUESTION_COUNTS.map((count) => (
                    <button
                      key={count}
                      type="button"
                      disabled={generating}
                      onClick={() => setQuestionCount(count)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                        questionCount === count
                          ? "bg-brand-500 text-white shadow-sm"
                          : "text-mist-300 hover:text-mist-50"
                      }`}
                    >
                      {count} {t.questionsUnit}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleGenerateQuiz()}
                disabled={generating}
                className="mt-6 inline-flex min-w-[12rem] items-center justify-center gap-2 rounded-xl bg-brand-500 px-6 py-2.5 text-sm font-bold text-white shadow-md transition-all hover:-translate-y-0.5 hover:bg-brand-400 active:translate-y-0 disabled:pointer-events-none disabled:opacity-65"
              >
                {generating ? (
                  <>
                    <LoaderCircle className="h-4 w-4 animate-spin" />
                    <span>{t.creatingQuizBtn}</span>
                  </>
                ) : (
                  <>
                    <Plus className="h-4 w-4" />
                    <span>{t.createQuizBtn}</span>
                  </>
                )}
              </button>

              {generating ? (
                <p className="mt-3 text-[11px] text-mist-400">{t.creatingHint}</p>
              ) : null}
            </div>
          ) : (
            <>
              {/* Existing Quiz Sets Overview */}
              <div
                data-quiz-animate
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-ink-800/90 bg-ink-950/50 px-4 py-3"
              >
                <div className="flex items-center gap-2 text-xs font-medium text-mist-200">
                  <Layers className="h-4 w-4 text-gold-400" />
                  <span>
                    {t.setsSummary
                      .replace("{sets}", String(quizSets.length))
                      .replace("{questions}", String(totalQuestions))}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {quizSets.slice(0, 3).map((set) => (
                    <span
                      key={set.id}
                      className="rounded-lg border border-ink-700/80 bg-ink-900 px-2 py-0.5 text-[11px] font-medium text-mist-300"
                    >
                      {set.title}
                    </span>
                  ))}
                  {quizSets.length > 3 ? (
                    <span className="text-[11px] text-mist-400">
                      +{quizSets.length - 3}
                    </span>
                  ) : null}
                </div>
              </div>

              {/* Two side-by-side action cards */}
              <div data-quiz-animate className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {/* Left Card: Navigate to Quiz page */}
                <Link
                  href={`/quiz?c=${encodeURIComponent(lesson.id)}`}
                  onClick={() => {
                    onClose();
                    if (document.fullscreenElement) {
                      void document.exitFullscreen?.().catch(() => undefined);
                    }
                  }}
                  className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-gold-500/40 bg-gradient-to-br from-gold-500/15 via-ink-900 to-ink-950/80 p-5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-gold-400/75 hover:shadow-xl"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-gold-500/30 bg-gold-500/15 text-gold-400">
                        <BookOpenCheck className="h-5 w-5" />
                      </div>
                      <span className="rounded-full border border-gold-500/30 bg-gold-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-gold-300">
                        {t.goToQuizBadge}
                      </span>
                    </div>

                    <h3 className="mt-4 text-base font-bold text-mist-50">
                      {t.goToQuizTitle}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-mist-300">
                      {t.goToQuizDesc}
                    </p>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-gold-500/20 pt-3.5 text-xs font-bold text-gold-300">
                    <span>{t.goToQuizAction}</span>
                    <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
                  </div>
                </Link>

                {/* Right Card: Generate additional Quiz */}
                <div className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-brand-500/40 bg-gradient-to-br from-brand-500/15 via-ink-900 to-ink-950/80 p-5 text-left">
                  <div>
                    <div className="flex items-center justify-between">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-brand-500/30 bg-brand-500/15 text-brand-300">
                        <Sparkles className="h-5 w-5" />
                      </div>
                      <span className="rounded-full border border-brand-500/30 bg-brand-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-brand-200">
                        {t.createMoreBadge}
                      </span>
                    </div>

                    <h3 className="mt-4 text-base font-bold text-mist-50">
                      {t.createMoreTitle}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-mist-300">
                      {t.createMoreDesc}
                    </p>
                  </div>

                  <div className="mt-4 space-y-2.5 border-t border-brand-500/20 pt-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-mist-400">
                        {t.questionCountLabel}
                      </span>
                      <div className="inline-flex rounded-lg border border-ink-700/80 bg-ink-950/70 p-0.5">
                        {QUESTION_COUNTS.map((count) => (
                          <button
                            key={count}
                            type="button"
                            disabled={generating}
                            onClick={() => setQuestionCount(count)}
                            className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition-all ${
                              questionCount === count
                                ? "bg-brand-500 text-white shadow-sm"
                                : "text-mist-400 hover:text-mist-100"
                            }`}
                          >
                            {count}
                          </button>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleGenerateQuiz()}
                      disabled={generating}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-500 px-3.5 py-2 text-xs font-bold text-white shadow-md transition-all hover:bg-brand-400 disabled:pointer-events-none disabled:opacity-65"
                    >
                      {generating ? (
                        <>
                          <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                          <span>{t.generatingMoreAction}</span>
                        </>
                      ) : (
                        <>
                          <Plus className="h-3.5 w-3.5" />
                          <span>{t.createMoreAction}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {error ? (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-ember-500/40 bg-ember-500/10 px-3.5 py-2.5 text-xs text-mist-100"
            >
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-ember-400" />
              <span>{error}</span>
            </p>
          ) : null}
        </div>
      </div>
      <GeneratingModal
        open={generating}
        kind="quiz"
        targetName={lesson.title}
        onCancel={handleCancelGeneration}
      />
    </div>
  );
}
