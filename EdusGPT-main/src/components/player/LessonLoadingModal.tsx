"use client";

import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { ArrowLeft, CheckCircle2, LoaderCircle } from "lucide-react";
import { SceneLoader3D } from "@/components/three/SceneLoader3D";
import { decodeWordMarks, setChannelWords, type NarrationChannel } from "@/lib/karaoke";
import { detectLessonLanguage } from "@/lib/lesson/lesson-languages";
import { DEFAULT_VOICE, pickVoice } from "@/lib/lesson/voices";
import type { Lesson } from "@/lib/lesson/types";
import type { CachedNarration } from "./TeacherVoice";
import { fill, useCopy } from "@/i18n/provider";

const COPY = {
  en: {
    loadingTitle: "Preparing lesson",
    connecting: "Connecting to lesson library…",
    preparingSlides: "Preparing interactive slides & models…",
    loadingVoice: "Loading AI voice & karaoke subtitles…",
    loadingSceneVoice: "Loading voice for slide {current}/{total}…",
    ready: "Ready to learn!",
    cancelButton: "Cancel & back to library",
    progressLabel: "Loading progress",
  },
  vi: {
    loadingTitle: "Đang chuẩn bị bài học",
    connecting: "Đang nạp dữ liệu bài giảng…",
    preparingSlides: "Đang chuẩn bị slide và mô phỏng…",
    loadingVoice: "Đang tải giọng đọc AI và phụ đề karaoke…",
    loadingSceneVoice: "Đang tải giọng đọc slide {current}/{total}…",
    ready: "Sẵn sàng học!",
    cancelButton: "Hủy & quay lại thư viện",
    progressLabel: "Tiến trình nạp",
  },
};

interface LessonLoadingModalProps {
  lesson: Lesson;
  narration: NarrationChannel;
  sharedCacheRef?: MutableRefObject<Map<string, CachedNarration>>;
  isOpen: boolean;
  onFinish: () => void;
  onCancel: () => void;
}

const INITIAL_PRELOAD_COUNT = 3;
const INITIAL_CONCURRENCY = 3;
const BACKGROUND_CONCURRENCY = 2;
const SCENE_TIMEOUT_MS = 7_000;
const MAX_MODAL_WAIT_MS = 10_000;

function resolveLessonSpeechConfig(lesson: Lesson): { language: string; voice: string } {
  const sample = lesson.scenes
    .map((s) => s.narration)
    .filter(Boolean)
    .join(" ");
  const language =
    lesson.language && lesson.language !== "auto"
      ? lesson.language
      : detectLessonLanguage(sample || lesson.title);
  const voice = pickVoice(lesson.voice ?? DEFAULT_VOICE, lesson.title, language);
  return { language, voice };
}

async function warmSceneAudio(params: {
  lessonId: string;
  scene: Lesson["scenes"][number];
  sceneIndex: number;
  voice: string;
  language: string;
  narration: NarrationChannel;
  sharedCacheRef?: MutableRefObject<Map<string, CachedNarration>>;
  parentSignal: AbortSignal;
}): Promise<void> {
  const {
    lessonId,
    scene,
    sceneIndex,
    voice,
    language,
    narration,
    sharedCacheRef,
    parentSignal,
  } = params;
  const cacheKey = `${lessonId}|${scene.id}|${voice}`;
  const cachedEntry = sharedCacheRef?.current.get(cacheKey);
  if (cachedEntry) {
    if (cachedEntry.words.length > 0) {
      setChannelWords(narration, sceneIndex, cachedEntry.words);
    }
    return;
  }

  const sceneController = new AbortController();
  const sceneTimeout = setTimeout(() => sceneController.abort(), SCENE_TIMEOUT_MS);
  const onParentAbort = () => sceneController.abort();
  parentSignal.addEventListener("abort", onParentAbort);

  try {
    const response = await fetch("/api/tts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: scene.narration, voice, language }),
      signal: sceneController.signal,
    });

    if (response.ok && !parentSignal.aborted) {
      const wordsHeader = response.headers.get("x-tts-words");
      const words = await decodeWordMarks(wordsHeader);
      if (words.length > 0) {
        setChannelWords(narration, sceneIndex, words);
      }
      if (sharedCacheRef && !sharedCacheRef.current.has(cacheKey)) {
        const blob = await response.blob();
        if (!parentSignal.aborted && !sharedCacheRef.current.has(cacheKey)) {
          sharedCacheRef.current.set(cacheKey, {
            url: URL.createObjectURL(blob),
            words,
          });
        }
      }
    }
  } catch {
    // Per-scene error or timeout: continue gracefully so playback is never stalled.
  } finally {
    clearTimeout(sceneTimeout);
    parentSignal.removeEventListener("abort", onParentAbort);
  }
}

export function LessonLoadingModal({
  lesson,
  narration,
  sharedCacheRef,
  isOpen,
  onFinish,
  onCancel,
}: LessonLoadingModalProps) {
  const t = useCopy(COPY);
  const [progress, setProgress] = useState(15);
  const [statusMessage, setStatusMessage] = useState(t.connecting);
  const [isDone, setIsDone] = useState(false);
  const finishCalledRef = useRef(false);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;
  const lessonRef = useRef(lesson);
  lessonRef.current = lesson;
  const narrationRef = useRef(narration);
  narrationRef.current = narration;

  useEffect(() => {
    if (!isOpen) return;

    finishCalledRef.current = false;
    setProgress(15);
    setStatusMessage(t.connecting);
    setIsDone(false);

    const controller = new AbortController();

    const loadAssets = async () => {
      try {
        // Step 1: Connecting & preparing slides
        await new Promise((r) => setTimeout(r, 200));
        if (controller.signal.aborted) return;
        setProgress(20);
        setStatusMessage(t.preparingSlides);

        // Step 2: Prewarm ONLY the first 3 narrated scenes before opening the player
        // so the user enters playback within ~2-4s; remaining scenes warm in background.
        const currentLesson = lessonRef.current;
        const scenesWithNarration = currentLesson.scenes
          .map((scene, index) => ({ scene, index }))
          .filter((item) => Boolean(item.scene.narration?.trim()));

        const initialBatch = scenesWithNarration.slice(0, INITIAL_PRELOAD_COUNT);
        const totalInitial = initialBatch.length;

        if (totalInitial > 0) {
          const { language: lessonLang, voice } = resolveLessonSpeechConfig(currentLesson);
          const startedAt = Date.now();
          let nextCursor = 0;
          let completed = 0;

          const worker = async () => {
            while (!controller.signal.aborted) {
              if (completed >= 1 && Date.now() - startedAt > MAX_MODAL_WAIT_MS) {
                return;
              }
              const myIdx = nextCursor;
              if (myIdx >= totalInitial) return;
              nextCursor += 1;

              setStatusMessage(
                fill(t.loadingSceneVoice, {
                  current: Math.min(totalInitial, completed + 1),
                  total: totalInitial,
                }),
              );
              const item = initialBatch[myIdx];
              await warmSceneAudio({
                lessonId: currentLesson.id,
                scene: item.scene,
                sceneIndex: item.index,
                voice,
                language: lessonLang,
                narration: narrationRef.current,
                sharedCacheRef,
                parentSignal: controller.signal,
              });
              if (controller.signal.aborted) return;
              completed += 1;
              setProgress(Math.round(20 + (completed / totalInitial) * 75));
            }
          };

          await Promise.all(
            Array.from({ length: Math.min(INITIAL_CONCURRENCY, totalInitial) }, () => worker()),
          );
        }

        if (controller.signal.aborted) return;

        // Step 3: Complete
        setProgress(100);
        setStatusMessage(t.ready);
        setIsDone(true);

        // Brief confirmation frame, then open the player immediately.
        await new Promise((r) => setTimeout(r, 250));
        if (!controller.signal.aborted && !finishCalledRef.current) {
          finishCalledRef.current = true;
          onFinishRef.current();
        }
      } catch {
        if (!controller.signal.aborted && !finishCalledRef.current) {
          finishCalledRef.current = true;
          onFinishRef.current();
        }
      }
    };

    void loadAssets();

    return () => {
      controller.abort();
    };
  }, [isOpen, lesson.id]);

  // Phase 2: once the initial modal has closed and playback starts, gently warm
  // the remaining slides (4..N) into sharedCacheRef in the background.
  useEffect(() => {
    if (isOpen) return;
    const currentLesson = lessonRef.current;
    const remaining = currentLesson.scenes
      .map((scene, index) => ({ scene, index }))
      .filter((item) => Boolean(item.scene.narration?.trim()))
      .slice(INITIAL_PRELOAD_COUNT);

    if (remaining.length === 0) return;

    const bgController = new AbortController();
    const { language: lessonLang, voice } = resolveLessonSpeechConfig(currentLesson);
    let cursor = 0;

    const bgWorker = async () => {
      while (!bgController.signal.aborted) {
        const idx = cursor;
        if (idx >= remaining.length) return;
        cursor += 1;
        const item = remaining[idx];
        await warmSceneAudio({
          lessonId: currentLesson.id,
          scene: item.scene,
          sceneIndex: item.index,
          voice,
          language: lessonLang,
          narration: narrationRef.current,
          sharedCacheRef,
          parentSignal: bgController.signal,
        });
      }
    };

    void Promise.all(
      Array.from({ length: Math.min(BACKGROUND_CONCURRENCY, remaining.length) }, () => bgWorker()),
    );

    return () => {
      bgController.abort();
    };
  }, [isOpen, lesson.id, lesson.voice, sharedCacheRef]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.loadingTitle}
      className="absolute inset-0 z-[55] flex items-start justify-center pt-10 sm:items-center sm:pt-4 p-4 bg-ink-950/95 backdrop-blur-xl rounded-2xl animate-in fade-in duration-200 select-none"
    >
      {/* Background ambient radial glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
      >
        <div className="h-[380px] w-[380px] rounded-full bg-[radial-gradient(circle,rgba(56,189,248,0.15)_0%,rgba(14,165,233,0.06)_40%,transparent_70%)] blur-2xl" />
      </div>

      {/* Center Glass Card (Matching Classroom Creation Glassmorphism) */}
      <div className="relative z-10 w-full max-w-md rounded-3xl border border-ink-700/80 bg-ink-900/95 p-6 sm:p-8 shadow-2xl backdrop-blur-2xl text-center">
        {/* Top 3 dots/pills indicator */}
        <div className="mb-4 flex items-center justify-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-mist-500/60" />
          <span className="h-1.5 w-7 rounded-full bg-brand-400 shadow-[0_0_10px_rgba(56,189,248,0.7)]" />
          <span className="h-1.5 w-1.5 rounded-full bg-mist-500/60" />
        </div>

        {/* 3D Robot Animated Scene */}
        <div className="relative mx-auto mb-2 w-full">
          <SceneLoader3D label={statusMessage} progress={progress} height={190} />
        </div>

        {/* Lesson Titles */}
        <h2 className="text-lg sm:text-xl font-bold tracking-tight text-mist-50 line-clamp-2">
          {lesson.title}
        </h2>
        <p className="mt-1 text-xs text-mist-400 line-clamp-1">
          {lesson.subject}
          {lesson.grade ? ` · ${lesson.grade}` : ""}
        </p>

        {/* Live Step Progress / Checklist */}
        <div className="mt-4 space-y-2 rounded-2xl border border-ink-700 bg-ink-950/80 p-3.5 text-xs text-left">
          <div className="flex items-center justify-between text-mist-400">
            <span>{t.progressLabel}</span>
            <span className="font-mono text-mist-200">{progress}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-brand-400 to-sky-300 transition-[width] duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="flex items-center gap-2 pt-0.5 text-mist-300">
            {isDone ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            ) : (
              <LoaderCircle className="h-3.5 w-3.5 shrink-0 animate-spin text-brand-400" />
            )}
            <span className="truncate">{statusMessage}</span>
          </div>
        </div>

        {/* Cancel Button: Returns to Library without entering player */}
        <button
          type="button"
          onClick={onCancel}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-ink-700/80 bg-ink-800/80 px-4 py-2.5 text-xs font-medium text-mist-200 transition-colors hover:border-ink-600 hover:bg-ink-700/80 hover:text-mist-50 active:scale-[0.99]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>{t.cancelButton}</span>
        </button>
      </div>
    </div>
  );
}
