"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { HelpCircle, Layers, LoaderCircle, X } from "lucide-react";
import { ensureGsap, prefersReducedMotion } from "@/lib/gsap";
import { useCopy } from "@/i18n/provider";

interface GeneratingModalProps {
  open: boolean;
  kind: "quiz" | "flashcards";
  mode?: "generate" | "translate";
  targetName?: string;
  onCancel: () => void;
}

const COPY = {
  en: {
    quizTitle: "Generating Quiz…",
    flashcardsTitle: "Generating Flashcards…",
    translateQuizTitle: "Translating Quiz…",
    translateFlashcardsTitle: "Translating Flashcards…",
    quizDesc:
      "AI is analyzing the lesson content and crafting questions. Please wait a moment.",
    flashcardsDesc:
      "AI is summarizing key concepts and building two-sided flashcards. Please wait a moment.",
    translateQuizDesc:
      "AI is translating questions, options, and explanations while keeping math formulas intact.",
    translateFlashcardsDesc:
      "AI is translating flashcards into your selected language while keeping formulas intact.",
    elapsedLabel: "Elapsed",
    cancelBtn: "Cancel generation",
    cancelTranslateBtn: "Cancel translation",
  },
  vi: {
    quizTitle: "Đang tạo bộ Quiz…",
    flashcardsTitle: "Đang tạo bộ Flashcards…",
    translateQuizTitle: "Đang dịch bộ Quiz…",
    translateFlashcardsTitle: "Đang dịch bộ Flashcards…",
    quizDesc:
      "AI đang phân tích nội dung bài học và soạn câu hỏi. Vui lòng đợi trong giây lát.",
    flashcardsDesc:
      "AI đang tổng hợp kiến thức trọng tâm và tạo thẻ ghi nhớ. Vui lòng đợi trong giây lát.",
    translateQuizDesc:
      "AI đang dịch câu hỏi, đáp án và lời giải sang ngôn ngữ đã chọn (giữ nguyên công thức toán).",
    translateFlashcardsDesc:
      "AI đang dịch các thẻ ghi nhớ sang ngôn ngữ đã chọn (giữ nguyên công thức toán).",
    elapsedLabel: "Thời gian",
    cancelBtn: "Hủy tạo",
    cancelTranslateBtn: "Hủy dịch",
  },
};

function formatElapsed(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function GeneratingModal({
  open,
  kind,
  mode = "generate",
  targetName,
  onCancel,
}: GeneratingModalProps) {
  const t = useCopy(COPY);
  const [elapsed, setElapsed] = useState(0);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) {
      setElapsed(0);
      return;
    }
    setElapsed(0);
    const id = window.setInterval(() => {
      setElapsed((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [open]);

  useLayoutEffect(() => {
    if (!open || prefersReducedMotion()) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const gsap = ensureGsap();
    gsap.killTweensOf(dialog);
    gsap.fromTo(
      dialog,
      { opacity: 0, scale: 0.94, y: 12 },
      { opacity: 1, scale: 1, y: 0, duration: 0.28, ease: "back.out(1.3)" },
    );
  }, [open]);

  if (!open) return null;

  const isQuiz = kind === "quiz";
  const isTranslate = mode === "translate";
  const modalTitle = isTranslate
    ? isQuiz
      ? t.translateQuizTitle
      : t.translateFlashcardsTitle
    : isQuiz
      ? t.quizTitle
      : t.flashcardsTitle;
  const modalDesc = isTranslate
    ? isQuiz
      ? t.translateQuizDesc
      : t.translateFlashcardsDesc
    : isQuiz
      ? t.quizDesc
      : t.flashcardsDesc;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={modalTitle}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
    >
      <div
        ref={dialogRef}
        className="relative flex w-full max-w-md flex-col items-center overflow-hidden rounded-3xl border border-ink-700/80 bg-ink-900 px-6 py-7 text-center shadow-2xl"
      >
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b ${
            isQuiz ? "from-brand-500/15" : "from-gold-500/15"
          } to-transparent`}
        />

        <div className="relative mb-4 flex h-16 w-16 items-center justify-center">
          <span
            className={`absolute inset-0 animate-ping rounded-2xl opacity-20 ${
              isQuiz ? "bg-brand-500" : "bg-gold-500"
            }`}
          />
          <div
            className={`relative flex h-16 w-16 items-center justify-center rounded-2xl border ${
              isQuiz
                ? "border-brand-500/40 bg-brand-500/15 text-brand-300"
                : "border-gold-500/40 bg-gold-500/15 text-gold-300"
            }`}
          >
            {isQuiz ? (
              <HelpCircle className="h-7 w-7" />
            ) : (
              <Layers className="h-7 w-7" />
            )}
          </div>
          <span className="absolute -bottom-1.5 -right-1.5 flex h-7 w-7 items-center justify-center rounded-full border border-ink-700 bg-ink-950 shadow-md">
            <LoaderCircle
              className={`h-4 w-4 animate-spin ${
                isQuiz ? "text-brand-400" : "text-gold-400"
              }`}
            />
          </span>
        </div>

        <h3 className="relative text-base font-bold text-mist-50 sm:text-lg">
          {modalTitle}
        </h3>

        {targetName ? (
          <p className="relative mt-1 max-w-full truncate text-xs font-semibold text-brand-300">
            {targetName}
          </p>
        ) : null}

        <p className="relative mt-2 max-w-sm text-xs leading-relaxed text-mist-300">
          {modalDesc}
        </p>

        <div className="relative mt-4 inline-flex items-center gap-2 rounded-full border border-ink-700/80 bg-ink-950/70 px-3.5 py-1 text-xs font-mono text-mist-300">
          <span className="text-mist-400">{t.elapsedLabel}:</span>
          <span className="font-semibold text-mist-100 tabular-nums">
            {formatElapsed(elapsed)}
          </span>
        </div>

        <button
          type="button"
          onClick={onCancel}
          className="relative mt-6 inline-flex items-center gap-1.5 rounded-xl border border-ember-500/45 bg-ember-500/15 px-5 py-2 text-xs font-semibold text-ember-400 transition-colors hover:bg-ember-500/25"
        >
          <X className="h-3.5 w-3.5" />
          <span>{isTranslate ? t.cancelTranslateBtn : t.cancelBtn}</span>
        </button>
      </div>
    </div>
  );
}
