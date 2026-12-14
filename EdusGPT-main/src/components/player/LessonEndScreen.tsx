"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Eye,
  HelpCircle,
  Layers,
  MessageSquare,
  Play,
  Plus,
  RotateCcw,
  Search,
} from "lucide-react";
import type { Lesson } from "@/lib/lesson/types";
import { extractQuizSetsOf } from "@/lib/lesson/quiz";
import { formatClock, normalizeVietnameseSearch } from "@/lib/format";
import { ensureGsap, prefersReducedMotion } from "@/lib/gsap";
import { useCopy } from "@/i18n/provider";

export interface EndScreenCourseItem {
  id: string;
  title: string;
  subject: string;
  grade?: string;
  source: "sample" | "gemini";
  sceneCount?: number;
  duration?: number;
}

interface LessonEndScreenProps {
  open: boolean;
  lesson: Lesson;
  otherCourses: EndScreenCourseItem[];
  onReplay: () => void;
  onDismiss: () => void;
  onOpenQuiz: () => void;
  onSelectLesson: (id: string) => void;
  onOpenAiChat: () => void;
}

const COPY = {
  en: {
    completedBadge: "Lesson completed",
    scenesUnit: "scenes",
    replayBtn: "Watch again",
    viewLastSlideBtn: "View last slide",
    quizCreateTitle: "Create AI Quiz",
    quizPracticeTitle: "Practice Quiz",
    quizReadyBadge: "{sets} set(s) · {questions} Qs",
    quizEmptyBadge: "Not created",
    quizCreateDesc: "Generate multiple-choice questions to test what you just learned.",
    quizPracticeDesc: "Test your understanding with interactive questions and explanations.",
    quizActionCreate: "Create quiz",
    quizActionStart: "Open quiz",
    flashcardTitle: "Review Flashcards",
    flashcardBadgeAi: "{count} AI cards",
    flashcardBadgeSlides: "From slides",
    flashcardDesc: "Flip key concepts, formulas, and quick definitions to lock them in.",
    flashcardAction: "Open flashcards",
    chooseNextTitle: "Choose your next lesson",
    chooseNextCount: "{n} available",
    chooseNextSearch: "Filter lessons…",
    chooseNextEmptySearch: "No matching lessons",
    suggestedTag: "Same subject",
    createLessonTitle: "Browse Lesson Library",
    createLessonBadge: "Library",
    createLessonDesc: "Explore saved lessons and sample courses in your library.",
    createLessonAction: "Open Library",
    askAiBtn: "Ask AI tutor about this lesson",
  },
  vi: {
    completedBadge: "Đã hoàn thành bài giảng",
    scenesUnit: "cảnh",
    replayBtn: "Xem lại từ đầu",
    viewLastSlideBtn: "Xem slide cuối",
    quizCreateTitle: "Tạo Quiz AI",
    quizPracticeTitle: "Làm bài Quiz",
    quizReadyBadge: "{sets} bộ · {questions} câu",
    quizEmptyBadge: "Chưa có quiz",
    quizCreateDesc: "Sinh nhanh bộ câu hỏi trắc nghiệm bám sát bài vừa học để kiểm tra kiến thức.",
    quizPracticeDesc: "Luyện tập trắc nghiệm tương tác kèm giải thích chi tiết từng câu.",
    quizActionCreate: "Tạo quiz ngay",
    quizActionStart: "Vào làm quiz",
    flashcardTitle: "Ôn tập Flashcards",
    flashcardBadgeAi: "{count} thẻ AI",
    flashcardBadgeSlides: "Từ slide bài học",
    flashcardDesc: "Lật thẻ ghi nhớ khái niệm, công thức và ý chính để nhớ sâu hơn.",
    flashcardAction: "Mở flashcards",
    chooseNextTitle: "Chọn bài học tiếp theo của bạn",
    chooseNextCount: "{n} bài",
    chooseNextSearch: "Tìm bài giảng…",
    chooseNextEmptySearch: "Không tìm thấy bài phù hợp",
    suggestedTag: "Cùng môn",
    createLessonTitle: "Khám phá Thư viện bài học",
    createLessonBadge: "Thư viện",
    createLessonDesc: "Xem toàn bộ bài giảng đã lưu và các bài học mẫu trong thư viện.",
    createLessonAction: "Mở Thư viện",
    askAiBtn: "Hỏi Trợ lý AI về bài này",
  },
};

export function LessonEndScreen({
  open,
  lesson,
  otherCourses,
  onReplay,
  onDismiss,
  onOpenQuiz,
  onSelectLesson,
  onOpenAiChat,
}: LessonEndScreenProps) {
  const t = useCopy(COPY);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const cardsRef = useRef<HTMLDivElement | null>(null);
  const [search, setSearch] = useState("");

  const quizSets = useMemo(() => extractQuizSetsOf(lesson), [lesson]);
  const totalQuizQuestions = useMemo(
    () => quizSets.reduce((sum, set) => sum + set.questions.length, 0),
    [quizSets],
  );
  const hasQuiz = quizSets.length > 0;
  const aiFlashcardCount = Array.isArray(lesson.flashcards) ? lesson.flashcards.length : 0;

  const currentSubject = (lesson.subject || "").trim().toLowerCase();

  // Prioritize same-subject lessons first
  const sortedOthers = useMemo(() => {
    return [...otherCourses].sort((a, b) => {
      const aMatch = currentSubject && a.subject.trim().toLowerCase() === currentSubject ? 1 : 0;
      const bMatch = currentSubject && b.subject.trim().toLowerCase() === currentSubject ? 1 : 0;
      return bMatch - aMatch;
    });
  }, [otherCourses, currentSubject]);

  const filteredOthers = useMemo(() => {
    const q = normalizeVietnameseSearch(search);
    if (!q) return sortedOthers;
    return sortedOthers.filter((item) => {
      const title = normalizeVietnameseSearch(item.title);
      const subject = normalizeVietnameseSearch(item.subject || "");
      return title.includes(q) || subject.includes(q);
    });
  }, [sortedOthers, search]);

  useEffect(() => {
    if (!open) setSearch("");
  }, [open, lesson.id]);

  // Entrance animation with GSAP: show black screen briefly (~0.3s), then reveal cards together
  useLayoutEffect(() => {
    if (!open) return;
    const root = rootRef.current;
    if (!root || prefersReducedMotion()) return;

    const gsap = ensureGsap();
    const revealTargets = Array.from(
      root.querySelectorAll<HTMLElement>("[data-end-reveal], [data-end-card]"),
    );
    gsap.killTweensOf([root, ...revealTargets]);

    if (revealTargets.length > 0) {
      gsap.set(revealTargets, { opacity: 0, y: 14, scale: 0.97 });
    }

    const tl = gsap.timeline();
    tl.fromTo(
      root,
      { opacity: 0 },
      { opacity: 1, duration: 0.25, ease: "power2.out" },
    );

    if (revealTargets.length > 0) {
      tl.to(
        revealTargets,
        {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: 0.34,
          ease: "power3.out",
          clearProps: "transform,opacity",
        },
        "+=0.2",
      );
    }

    return () => {
      tl.kill();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      ref={rootRef}
      data-stage-controls=""
      className="scene-end-screen absolute inset-0 z-20 flex flex-col justify-between overflow-y-auto bg-black/95 px-4 pt-4 pb-5 text-white backdrop-blur-sm sm:px-7 sm:pt-6 sm:pb-20"
    >
      {/* Subtle radial glow behind cards */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-44 bg-gradient-to-b from-brand-500/12 via-transparent to-transparent"
      />

      {/* Top bar: completion status + replay + dismiss */}
      <div
        data-end-reveal=""
        className="relative flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3"
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {t.completedBadge}
            </span>
            <span className="text-[11px] text-white/55 tabular-nums">
              {lesson.scenes.length} {t.scenesUnit} · {formatClock(lesson.duration)}
            </span>
          </div>
          <h2 className="mt-1.5 truncate text-sm font-bold text-white sm:text-base">
            {lesson.title}
          </h2>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onReplay}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/20"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{t.replayBtn}</span>
          </button>
          <button
            type="button"
            onClick={onDismiss}
            className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-white/75 transition-colors hover:bg-white/15 hover:text-white"
            title={t.viewLastSlideBtn}
          >
            <Eye className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t.viewLastSlideBtn}</span>
          </button>
        </div>
      </div>

      {/* Center YouTube-style 3-card grid */}
      <div ref={cardsRef} className="relative my-auto py-4">
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3 sm:items-stretch">
          {/* Card 1: Quiz (Create or Open) */}
          <button
            type="button"
            data-end-card=""
            onClick={onOpenQuiz}
            className="group flex flex-col overflow-hidden rounded-2xl border border-brand-500/40 bg-white/[0.04] text-left transition-colors duration-200 hover:border-brand-400/80 hover:bg-white/[0.08]"
          >
            <div className="relative flex aspect-[16/8] w-full items-center justify-center bg-gradient-to-br from-brand-500/30 via-brand-600/15 to-black/60">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-brand-400/40 bg-brand-500/25 text-brand-200 shadow-lg transition-transform duration-200 group-hover:scale-110">
                {hasQuiz ? <HelpCircle className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
              </div>
              <span className="absolute bottom-2 right-2 rounded-md bg-black/80 px-2 py-0.5 text-[10px] font-semibold text-brand-200">
                {hasQuiz
                  ? t.quizReadyBadge
                      .replace("{sets}", String(quizSets.length))
                      .replace("{questions}", String(totalQuizQuestions))
                  : t.quizEmptyBadge}
              </span>
            </div>
            <div className="flex flex-1 flex-col justify-between p-3.5">
              <div>
                <h3 className="text-sm font-bold text-white">
                  {hasQuiz ? t.quizPracticeTitle : t.quizCreateTitle}
                </h3>
                <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-white/65">
                  {hasQuiz ? t.quizPracticeDesc : t.quizCreateDesc}
                </p>
              </div>
              <div className="mt-3 flex items-center justify-between text-xs font-semibold text-brand-300">
                <span>{hasQuiz ? t.quizActionStart : t.quizActionCreate}</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
              </div>
            </div>
          </button>

          {/* Card 2: Flashcards */}
          <Link
            href={`/flashcard?c=${encodeURIComponent(lesson.id)}`}
            data-end-card=""
            className="group flex flex-col overflow-hidden rounded-2xl border border-gold-500/40 bg-white/[0.04] text-left transition-colors duration-200 hover:border-gold-400/80 hover:bg-white/[0.08]"
          >
            <div className="relative flex aspect-[16/8] w-full items-center justify-center bg-gradient-to-br from-gold-500/30 via-amber-500/15 to-black/60">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-gold-400/40 bg-gold-500/25 text-gold-200 shadow-lg transition-transform duration-200 group-hover:scale-110">
                <Layers className="h-5 w-5" />
              </div>
              <span className="absolute bottom-2 right-2 rounded-md bg-black/80 px-2 py-0.5 text-[10px] font-semibold text-gold-300">
                {aiFlashcardCount > 0
                  ? t.flashcardBadgeAi.replace("{count}", String(aiFlashcardCount))
                  : t.flashcardBadgeSlides}
              </span>
            </div>
            <div className="flex flex-1 flex-col justify-between p-3.5">
              <div>
                <h3 className="text-sm font-bold text-white">{t.flashcardTitle}</h3>
                <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-white/65">
                  {t.flashcardDesc}
                </p>
              </div>
              <div className="mt-3 flex items-center justify-between text-xs font-semibold text-gold-400">
                <span>{t.flashcardAction}</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
              </div>
            </div>
          </Link>

          {/* Card 3: Choose your next lesson */}
          {sortedOthers.length > 0 ? (
            <div
              data-end-card=""
              className="flex flex-col overflow-hidden rounded-2xl border border-emerald-500/40 bg-gradient-to-b from-emerald-500/15 via-white/[0.04] to-white/[0.03] p-3.5 text-left"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-emerald-400/40 bg-emerald-500/20 text-emerald-300">
                    <BookOpen className="h-3.5 w-3.5" />
                  </div>
                  <h3 className="truncate text-xs font-bold text-white sm:text-sm">
                    {t.chooseNextTitle}
                  </h3>
                </div>
                <span className="shrink-0 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 tabular-nums">
                  {t.chooseNextCount.replace("{n}", String(sortedOthers.length))}
                </span>
              </div>

              {sortedOthers.length > 3 ? (
                <div className="relative mt-2.5">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-white/45" />
                  <input
                    type="text"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder={t.chooseNextSearch}
                    className="w-full rounded-lg border border-white/15 bg-black/50 py-1.5 pl-7 pr-2.5 text-[11px] text-white placeholder:text-white/40 focus:border-emerald-400/60 focus:outline-none"
                  />
                </div>
              ) : null}

              <div className="mt-2.5 max-h-[9.5rem] flex-1 space-y-1.5 overflow-y-auto pr-1 sm:max-h-[10.5rem]">
                {filteredOthers.length === 0 ? (
                  <p className="py-4 text-center text-[11px] text-white/50">
                    {t.chooseNextEmptySearch}
                  </p>
                ) : (
                  filteredOthers.map((course) => {
                    const sameSubject =
                      Boolean(currentSubject) &&
                      course.subject.trim().toLowerCase() === currentSubject;
                    return (
                      <button
                        key={course.id}
                        type="button"
                        onClick={() => onSelectLesson(course.id)}
                        className="group flex w-full items-center gap-2.5 rounded-xl border border-white/10 bg-black/45 px-2.5 py-2 text-left transition-all hover:border-emerald-400/60 hover:bg-emerald-500/15"
                      >
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/10 text-white/80 transition-colors group-hover:bg-emerald-500 group-hover:text-black">
                          <Play className="h-3 w-3 translate-x-0.5 fill-current" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-white group-hover:text-emerald-200">
                            {course.title}
                          </p>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-white/55">
                            <span className="truncate">{course.subject}</span>
                            {course.duration ? (
                              <>
                                <span>·</span>
                                <span className="shrink-0 tabular-nums">
                                  {formatClock(course.duration)}
                                </span>
                              </>
                            ) : null}
                            {sameSubject ? (
                              <span className="ml-auto shrink-0 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-300">
                                {t.suggestedTag}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              <div className="mt-2.5 flex items-center justify-between border-t border-white/10 pt-2">
                <Link
                  href="/library"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300 transition-colors hover:text-emerald-200"
                >
                  <BookOpen className="h-3 w-3" />
                  <span>{t.createLessonAction}</span>
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </div>
          ) : (
            <Link
              href="/library"
              data-end-card=""
              className="group flex flex-col overflow-hidden rounded-2xl border border-emerald-500/40 bg-white/[0.04] text-left transition-colors duration-200 hover:border-emerald-400/80 hover:bg-white/[0.08]"
            >
              <div className="relative flex aspect-[16/8] w-full items-center justify-center bg-gradient-to-br from-emerald-500/30 via-brand-500/15 to-black/60">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-emerald-400/40 bg-emerald-500/25 text-emerald-200 shadow-lg transition-transform duration-200 group-hover:scale-110">
                  <BookOpen className="h-5 w-5" />
                </div>
                <span className="absolute bottom-2 right-2 rounded-md bg-black/80 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
                  {t.createLessonBadge}
                </span>
              </div>
              <div className="flex flex-1 flex-col justify-between p-3.5">
                <div>
                  <h3 className="text-sm font-bold text-white">{t.createLessonTitle}</h3>
                  <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-white/65">
                    {t.createLessonDesc}
                  </p>
                </div>
                <div className="mt-3 flex items-center justify-between text-xs font-semibold text-emerald-300">
                  <span>{t.createLessonAction}</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                </div>
              </div>
            </Link>
          )}
        </div>

        {/* Clean bottom-right AI tutor shortcut */}
        <div data-end-reveal="" className="mt-3.5 flex justify-end">
          <button
            type="button"
            onClick={onOpenAiChat}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-medium text-white/75 transition-colors hover:border-brand-400/50 hover:bg-brand-500/15 hover:text-brand-200"
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>{t.askAiBtn}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
