"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { LiveScene } from "./GenerationTimeline";
import { SceneLoader3D } from "../three/SceneLoader3D";
import { SlideSurface } from "../player/SlideSurface";
import type { Lesson } from "@/lib/lesson/types";
import { useCopy } from "@/i18n/provider";

const COPY = {
  en: {
    previewTitle: "Slide preview",
    generating: "· generating…",
    gettingReady: "Getting ready…",
    prevSlide: "Previous slide",
    nextSlide: "Next slide",
  },
  vi: {
    previewTitle: "Xem trước slide",
    generating: "· đang tạo…",
    gettingReady: "Đang chuẩn bị…",
    prevSlide: "Slide trước",
    nextSlide: "Slide tiếp theo",
  },
};

/**
 * Silent live slide preview shown during and right after lesson generation.
 *
 * Audio narration is intentionally disabled during creation — voice-over only
 * loads and plays once the user opens the lesson in the full video player.
 */
export function PremierePlayer({
  scenes,
  language,
  running,
  done,
  progress,
  lessonId,
  jumpTo,
  showIndex = true,
  onSceneChange,
}: {
  scenes: LiveScene[];
  /** Kept optional for compatibility; voice is not played during creation. */
  voice?: string;
  /** Lesson output language ("vi", "en", etc.) so slide labels match the lesson. */
  language?: string | null;
  /** The stream is still writing scenes. */
  running: boolean;
  /** Kept optional for compatibility; creation preview is always silent. */
  autostart?: boolean;
  /** The stream finished; no more scenes will arrive. */
  done: boolean;
  /** 0..100 deck progress, for the loader bar while waiting. */
  progress: number;
  /** Stable deck id — seeds the slide pictures, same as the saved lesson. */
  lessonId: string;
  /**
   * "Show this slide now", asked for from outside — the classroom's own slide
   * list is the index, and a click there switches the preview silently.
   * `seq` makes every click land even when the same slide is asked twice.
   */
  jumpTo?: { index: number; seq: number } | null;
  /** False where the room draws its own numbered list down the side. */
  showIndex?: boolean;
  /** Fires whenever the active previewed scene changes. */
  onSceneChange?: (scene: LiveScene | null) => void;
}) {
  const t = useCopy(COPY);
  const sortedScenes = useMemo(
    () => [...scenes].sort((a, b) => a.index - b.index),
    [scenes],
  );

  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const userPickedRef = useRef(false);
  const jumpSeqRef = useRef(0);

  // Reset selection when a new run starts with an empty scene list.
  useEffect(() => {
    if (sortedScenes.length === 0) {
      userPickedRef.current = false;
      setSelectedIndex(null);
    }
  }, [sortedScenes.length]);

  // While generating, automatically follow the latest generated slide behind
  // the creation overlay; once finished, ensure a valid slide is selected.
  useEffect(() => {
    if (sortedScenes.length === 0) return;
    if (running && !userPickedRef.current) {
      const latest = sortedScenes[sortedScenes.length - 1];
      setSelectedIndex(latest.index);
      return;
    }
    if (
      selectedIndex === null ||
      !sortedScenes.some((scene) => scene.index === selectedIndex)
    ) {
      setSelectedIndex(sortedScenes[0].index);
    }
  }, [sortedScenes, running, done, selectedIndex]);

  // Respond to sidebar clicks from the classroom.
  useEffect(() => {
    if (!jumpTo || jumpTo.seq === jumpSeqRef.current) return;
    if (!sortedScenes.some((scene) => scene.index === jumpTo.index)) return;
    jumpSeqRef.current = jumpTo.seq;
    userPickedRef.current = true;
    setSelectedIndex(jumpTo.index);
  }, [jumpTo, sortedScenes]);

  const current = useMemo(() => {
    if (sortedScenes.length === 0) return null;
    return (
      sortedScenes.find((scene) => scene.index === selectedIndex) ??
      sortedScenes[0]
    );
  }, [sortedScenes, selectedIndex]);

  const onSceneChangeRef = useRef(onSceneChange);
  onSceneChangeRef.current = onSceneChange;
  const lastNotifiedRef = useRef<{ index: number; title: string } | null>(null);

  useEffect(() => {
    const prev = lastNotifiedRef.current;
    if (!current) {
      if (prev !== null) {
        lastNotifiedRef.current = null;
        onSceneChangeRef.current?.(null);
      }
      return;
    }
    if (prev && prev.index === current.index && prev.title === current.title) {
      return;
    }
    lastNotifiedRef.current = { index: current.index, title: current.title };
    onSceneChangeRef.current?.(current);
  }, [current]);

  if (sortedScenes.length === 0) return null;

  const currentPos = current
    ? sortedScenes.findIndex((scene) => scene.index === current.index)
    : -1;
  const hasPrev = currentPos > 0;
  const hasNext = currentPos >= 0 && currentPos < sortedScenes.length - 1;

  const selectByPos = (pos: number) => {
    const target = sortedScenes[pos];
    if (!target) return;
    userPickedRef.current = true;
    setSelectedIndex(target.index);
  };

  // A full LessonScene for the slide view, with the same stable id the
  // saved lesson will carry (`ai-<n>`) so picture seeds match it.
  const currentSlide: Lesson["scenes"][number] | null = current
    ? {
        id: `ai-${current.index + 1}`,
        kind: (current.kind as Lesson["scenes"][number]["kind"]) ?? "concept",
        accent: "brand",
        title: current.title,
        subtitle: current.subtitle,
        bullets: current.bullets,
        narration: current.narration,
        imagePrompt: current.imagePrompt,
        imageQuery: current.imageQuery,
        layout: current.layout as Lesson["scenes"][number]["layout"],
        blocks: current.blocks,
        steps: current.steps,
        formula: current.formula,
        data: current.data,
        graph: current.graph,
        table: current.table,
        quiz: current.quiz,
        mindmap: current.mindmap,
        simulation3d: current.simulation3d,
        icon: current.icon,
        start: 0,
        duration: 0,
      }
    : null;

  return (
    <div className="mt-4 space-y-3">
      <div className="overflow-hidden rounded-xl border border-ink-600 bg-ink-950">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-600 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${
                running ? "animate-pulse bg-ember-500" : "bg-brand-400"
              }`}
            />
            <p className="text-sm font-semibold text-mist-100">
              {t.previewTitle}
            </p>
            {current ? (
              <span className="rounded-md border border-ink-700 bg-ink-800/80 px-2 py-0.5 font-mono text-xs font-semibold text-mist-200">
                {current.index + 1}/{sortedScenes.length}
              </span>
            ) : null}
            {running ? (
              <span className="font-mono text-[11px] font-normal text-mist-400">
                {t.generating}
              </span>
            ) : null}
          </div>

          {sortedScenes.length > 1 ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => selectByPos(currentPos - 1)}
                disabled={!hasPrev}
                aria-label={t.prevSlide}
                className="btn-ghost px-2 py-1 text-xs disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => selectByPos(currentPos + 1)}
                disabled={!hasNext}
                aria-label={t.nextSlide}
                className="btn-ghost px-2 py-1 text-xs disabled:opacity-40"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : null}
        </div>

        {current && currentSlide ? (
          <div className="p-3 sm:p-4">
            <SlideSurface
              scene={currentSlide}
              index={current.index}
              lessonId={lessonId}
              language={language ?? undefined}
              playing={false}
            />
          </div>
        ) : (
          <div className="p-4">
            <SceneLoader3D label={t.gettingReady} progress={progress} />
          </div>
        )}
      </div>

      {/* Optional compact slide index when rendered outside the classroom sidebar. */}
      {showIndex ? (
        <ol className="flex flex-wrap gap-1.5">
          {sortedScenes.map((scene) => {
            const isCurrent = current?.index === scene.index;
            return (
              <li key={scene.index}>
                <button
                  type="button"
                  onClick={() => {
                    userPickedRef.current = true;
                    setSelectedIndex(scene.index);
                  }}
                  title={scene.title}
                  className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                    isCurrent
                      ? "border-brand-500/70 bg-brand-500/15 text-brand-200"
                      : "border-ink-700 bg-ink-900/50 text-mist-400 hover:text-mist-100"
                  }`}
                >
                  {scene.index + 1}
                </button>
              </li>
            );
          })}
        </ol>
      ) : null}
    </div>
  );
}
