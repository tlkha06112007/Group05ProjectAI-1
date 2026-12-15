"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { ensureGsap } from "@/lib/gsap";
import type { Timebase } from "@/hooks/useTimebase";
import { sceneIndexAt, sceneKindLabel, lessonUiLang, defaultSlideLayout, type Lesson, type SlideLayout } from "@/lib/lesson/types";
import { motionFor } from "@/lib/lesson/motion";
import { quizHold } from "@/lib/lesson/quiz";
import { mindmapFreshFrom } from "@/lib/lesson/mindmap";
import { slideIcon } from "@/lib/lesson/slide-icons";
import { DEFAULT_SLIDE_THEME, isDarkTheme, paletteStyle } from "@/lib/lesson/themes";
import { InteractiveSimulation } from "./InteractiveSimulation";
import { InteractiveQuiz } from "./InteractiveQuiz";
import { MindMap } from "./MindMap";
import { InlineText } from "./InlineText";
import { SceneDataChart, SceneFormula, SceneTable, SlideImageView, SlideImagePreload, FunctionGraph, FigureZoom } from "./SceneFigure";
import { KaraokeSubtitle } from "./KaraokeSubtitle";
import { ScenePointer } from "./ScenePointer";
import { pointerColorToRgb } from "@/lib/lesson/pollinations";
import { formatClock } from "@/lib/format";
import { mediaTimeForOffset, type NarrationChannel } from "@/lib/karaoke";
import { useCopy, useLang } from "@/i18n/provider";

const COPY = {
  en: {
    stageTimeline: "Timeline",
    stageScene: "Scene",
    stagePlaying: "playing",
    stageRewinding: "back",
    stageForwarding: "forward",
    stagePaused: "paused",
    stageDataTitle: "Data",
    zoomFormula: "Zoom the formula",
    zoom: "Zoom",
    zoomGraph: "the graph",
    zoomMindmap: "the summary map",
  },
  vi: {
    stageTimeline: "Dòng thời gian",
    stageScene: "cảnh",
    stagePlaying: "đang phát",
    stageRewinding: "tua lui",
    stageForwarding: "tua tới",
    stagePaused: "tạm dừng",
    stageDataTitle: "Số liệu",
    zoomFormula: "Phóng to công thức",
    zoom: "Phóng to",
    zoomGraph: "đồ thị",
    zoomMindmap: "sơ đồ tóm tắt",
  },
};


interface GsapSlideStageProps {
  lesson: Lesson;
  timebase: Timebase;
  activeScene: number;
  /** The shared voice channel, so each slide can light up as it is read. */
  narration: NarrationChannel;
  /** The caption fades out when paused; a stopped deck is one being read. */
  playing: boolean;
  /**
   * A running MP4 export must roll through quizzes: nobody is in the room to
   * answer them while the take records, and an armed gate would stall the
   * deck on a frozen slide for the rest of the file.
   */
  recording?: boolean;
  /** Whether the running karaoke subtitle is visible. */
  showSubtitles?: boolean;
  /** Transient centered Play/Pause bezel feedback shown when toggling playback. */
  playFeedback?: { kind: "play" | "pause"; key: number } | null;
}

/**
 * The seekable "film": every scene lives on one deterministic GSAP timeline
 * built exclusively from `fromTo` tweens, so scrubbing is exact in both
 * directions — rewind and replay never drift.
 *
 * Nothing here re-renders during playback: the playhead pushes straight into
 * `timeline.time()` and into plain DOM nodes.
 */
export function GsapSlideStage({
  lesson,
  timebase,
  activeScene,
  narration,
  playing,
  recording = false,
  showSubtitles = true,
  playFeedback = null,
}: GsapSlideStageProps) {
  const t = useCopy(COPY);
  const lang = useLang();
  const stageRef = useRef<HTMLDivElement>(null);
  const timelineRef = useRef<gsap.core.Timeline | null>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const directionRef = useRef<HTMLSpanElement>(null);
  /**
   * The playhead writes its status word straight into `directionRef` from a
   * subscription that is attached once and never re-attached. The dictionary
   * therefore travels through a ref: a language switch has to change the word
   * without re-running this effect and disturbing the timeline it follows.
   */
  const copyRef = useRef(t);
  useEffect(() => {
    copyRef.current = t;
  }, [t]);

  const activeSceneData = lesson.scenes[activeScene];

  // --- the quiz gate --------------------------------------------------------
  /**
   * Quizzes already answered in this session, by scene id.
   *
   * A ref rather than state: the gate is read on every frame, and answering a
   * question must not re-render the deck. Revisiting an answered quiz leaves it
   * open — the room already had its turn at it.
   */
  const answeredRef = useRef<Set<string>>(new Set());
  const advanceTimerRef = useRef<number | null>(null);
  /**
   * True from the moment a bank is answered until the stage's advance timer
   * fires. The countdown line reads it: a revisited quiz has no timer pending,
   * and must not promise a jump that will never come.
   */
  const [autoNextPending, setAutoNextPending] = useState(false);
  /** Guards the advance timer: `next` belongs to the lesson that armed it. */
  const lessonIdRef = useRef(lesson.id);
  /**
   * `holdRef` is the same ref object for the life of the timebase, so naming it
   * here is stable even though the `timebase` object is rebuilt every render.
   */
  const holdRef = timebase.holdRef;

  // Arm the gate for the slide on screen, disarm it everywhere else. Keyed on
  // the scene rather than run per frame: the index changes only when the deck
  // crosses a boundary, which is the only moment a gate can need arming.
  useEffect(() => {
    // While an MP4 export records, the deck must run straight through: the gate
    // exists for a room that can answer, and a recorder is not one.
    holdRef.current = recording
      ? null
      : quizHold(lesson, activeSceneData?.start ?? 0, answeredRef.current);
  }, [activeSceneData, holdRef, lesson, recording]);

  // A different lesson is a different set of unanswered quizzes — and the
  // advance timer's `next` belongs to the old one.
  useEffect(() => {
    answeredRef.current = new Set();
    lessonIdRef.current = lesson.id;
  }, [lesson.id]);

  // Nothing left to advance to once the stage is gone.
  useEffect(
    () => () => {
      if (advanceTimerRef.current !== null) window.clearTimeout(advanceTimerRef.current);
    },
    [],
  );

  /**
   * Answered: let go of the gate, stop the deck, and come back to move on.
   *
   * The deck is paused rather than left running because the point of the wait is
   * reading the explanation. The narrator stops with it — it watches the same
   * clock — so the room hears nothing over the words it is reading. The timeout
   * then seeks to the next slide and resumes, so nobody has to press anything.
   */
  const handleQuizAnswer = (result: { sceneId: string; readSeconds: number }) => {
    const { sceneId, readSeconds } = result;
    answeredRef.current.add(sceneId);
    holdRef.current = null;
    timebase.pause();
    if (advanceTimerRef.current !== null) window.clearTimeout(advanceTimerRef.current);

    const index = lesson.scenes.findIndex((scene) => scene.id === sceneId);
    const scene = index >= 0 ? lesson.scenes[index] : undefined;
    const next = scene ? lesson.scenes[index + 1] : undefined;
    const sceneEnd = scene ? scene.start + scene.duration : Number.POSITIVE_INFINITY;
    const sceneStart = scene ? scene.start : 0;
    const lessonId = lesson.id;
    setAutoNextPending(true);

    // ponytail: real seconds, not deck seconds — the rate slider is the
    // narrator's, and this wait is for reading.
    advanceTimerRef.current = window.setTimeout(() => {
      advanceTimerRef.current = null;
      setAutoNextPending(false);
      // The lesson changed under the timer: `next` is a timestamp in a deck
      // nobody is looking at any more.
      if (lessonIdRef.current !== lessonId) return;
      const now = timebase.timeRef.current;
      // A teacher who seeked — forward past this quiz, or back to re-read
      // something — is steering; the timer must not yank the deck away from
      // either position.
      if (now > sceneEnd + 1 || now < sceneStart - 0.5) return;
      if (!next) {
        timebase.seek(lesson.duration || timebase.duration);
        return;
      }
      timebase.seek(next.start + 0.05);
      timebase.play();
    }, readSeconds * 1000);
  };

  // --- build the master timeline -------------------------------------------
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const gsap = ensureGsap();
    const scenes = Array.from(stage.querySelectorAll<HTMLElement>("[data-scene]"));
    if (scenes.length === 0) return;

    gsap.set(scenes, { autoAlpha: 0 });

    const tl = gsap.timeline({ paused: true, defaults: { ease: "power3.out" } });

    const motion = motionFor(lesson.motion ?? "none");

    scenes.forEach((element, index) => {
      const scene = lesson.scenes[index];
      if (!scene) return;
      const at = scene.start;
      const card = element.querySelector(".scene-card");
      const title = element.querySelector(".scene-title");
      const subtitle = element.querySelector(".scene-sub");
      const formula = element.querySelector(".scene-formula");
      const table = element.querySelector(".scene-table");
      const bar = element.querySelector(".scene-bar");

      /*
       * `immediateRender: false` on every intro tween, and the first scene is
       * pre-set to its end state below.
       *
       * A `fromTo` scheduled at time 0 renders as its *from* state when the
       * timeline is parked at 0 — which is where a deck sits until someone
       * presses play. Without this the first slide is a blank white rectangle,
       * with a header and a progress bar and nothing between them. Deferring
       * the tween's first render lets the "already there" state stand until
       * playback actually moves through it.
       */
      tl.set(element, { autoAlpha: 1, zIndex: 2 }, at);
      // Two-second fade into the next scene: the outgoing slide dissolves
      // (and settles a touch) across its last two seconds, handing a dark
      // stage to the incoming entrance instead of a hard cut. Ends exactly
      // where the cut used to land, which is why scrubbing stays exact and
      // the total never moves.
      //
      // The last scene has no next to hand over to: fading it out left the
      // deck parked on a blank card (and recorded an MP4 ending on one), so
      // the summary stays up instead.
      {
        const fade = Math.min(2, scene.duration / 2);
        if (index < scenes.length - 1) {
          tl.to(
            element,
            { autoAlpha: 0, scale: 0.985, duration: fade, ease: "power2.inOut" },
            at + scene.duration - fade,
          );
        }
        // This set stays for every scene — it is what pins the timeline's
        // total length at the lesson's end.
        tl.set(element, { zIndex: 1 }, at + scene.duration);
      }
      // The studio's entrance motion, one table for the whole deck: the card,
      // the title and the items each take their "from" from it, and the "to"
      // is always the natural layout. `none` skips the intros outright — the
      // progress bar below is the timeline, not an entrance, so it stays.
      if (!motion.instant) {
        const rest = {
          x: 0,
          y: 0,
          yPercent: 0,
          scale: 1,
          rotationY: 0,
          transformPerspective: 900,
          opacity: 1,
          filter: "blur(0px)",
          immediateRender: false as const,
        };
        const items = [
          ...Array.from(element.querySelectorAll(".scene-bullet")),
          ...Array.from(element.querySelectorAll(".scene-step")),
        ];
        tl.fromTo(
          card,
          motion.card,
          { ...rest, duration: motion.duration, ease: motion.ease },
          at,
        )
          .fromTo(
            title,
            motion.title,
            { ...rest, duration: motion.duration, ease: motion.ease },
            at + 0.08,
          )
          .fromTo(
            subtitle,
            { y: 14, opacity: 0 },
            { y: 0, opacity: 1, duration: 0.5, immediateRender: false },
            at + 0.18,
          )
          .fromTo(
            items,
            motion.item,
            {
              ...rest,
              duration: motion.duration,
              stagger: motion.stagger,
              ease: motion.ease,
            },
            at + 0.3,
          );
      }

      if (!motion.instant && formula) {
        tl.fromTo(
          formula,
          { scale: 0.94, opacity: 0 },
          {
            scale: 1,
            opacity: 1,
            duration: 0.5,
            ease: "back.out(1.5)",
            immediateRender: false,
          },
          at + 0.45,
        );
      }
      if (!motion.instant && table) {
        tl.fromTo(
          table,
          { y: 18, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.55,
            ease: "back.out(1.2)",
            immediateRender: false,
          },
          at + 0.5,
        );
      }
      // No tween for the narration: it now lives outside the scene articles, as
      // one fixed caption band for the whole deck. A per-scene fade here would
      // have restarted it from the top on every re-evaluation, which is exactly
      // what the running highlight must not do.
      if (bar) {
        tl.fromTo(
          bar,
          { scaleX: 0, transformOrigin: "left center" },
          { scaleX: 1, duration: scene.duration, ease: "none" },
          at,
        );
      }
    });

    tl.duration(Math.max(lesson.duration, tl.duration()));
    timelineRef.current = tl;
    tl.pause();

    // Force a render rather than a plain `time(t)`: seeking to the position the
    // timeline already sits at is a no-op, so nothing would be drawn.
    tl.render(Math.min(timebase.timeRef.current, tl.duration()), false, true);

    /*
     * Put the first scene in its finished state, *after* the render above.
     *
     * Two things have to be true for the opening slide to be readable, and they
     * fight: the intro tweens must not paint their "from" state when the
     * timeline is parked at 0 (where a deck sits until someone presses play),
     * and the deck must still be able to animate normally once it does play.
     *
     * `immediateRender: false` handles the tweens. This handles what they leave
     * behind — and it has to run after the render, because the render is what
     * walks the timeline's own `set`s. Set before it and the card tween, which
     * sits at position 0, paints over the finished state on the very next line.
     *
     * Seeking back to 0 later replays the intro as usual, which is the
     * behaviour a presenter expects.
     */
    const first = scenes[0];
    const atOpener = timebase.timeRef.current < (lesson.scenes[0]?.duration ?? 0.5);
    if (first && atOpener) {
      const firstCard = first.querySelector(".scene-card");
      const firstTitle = first.querySelector(".scene-title");
      const firstSub = first.querySelector(".scene-sub");
      const firstBullets = first.querySelectorAll(".scene-bullet");
      const firstFigure = first.querySelector(".scene-formula, .scene-table");
      gsap.set(first, { autoAlpha: 1, zIndex: 2 });
      if (firstCard) gsap.set(firstCard, { y: 0, opacity: 1 });
      if (firstTitle) gsap.set(firstTitle, { yPercent: 0, opacity: 1 });
      if (firstSub) gsap.set(firstSub, { y: 0, opacity: 1 });
      if (firstBullets.length) gsap.set(firstBullets, { x: 0, opacity: 1 });
      if (firstFigure) {
        gsap.set(
          firstFigure,
          firstFigure.classList.contains("scene-formula")
            ? { scale: 1, opacity: 1 }
            : { y: 0, opacity: 1 },
        );
      }
    }

    return () => {
      timelineRef.current = null;
      tl.kill();
    };
    // `timebase` and `lesson.voice` are deliberately excluded: rebuilding on every
    // voice switch or playhead tick destroys the timeline mid-playback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson.id, lesson.duration, lesson.fps, lesson.motion, lesson.scenes]);

  // --- follow the shared playhead ------------------------------------------
  // `subscribe`/`timeRef` are stable; the `timebase` object is fresh every
  // render, so naming it here re-attached this subscription every render.
  const followTimeRef = timebase.timeRef;
  const followSubscribe = timebase.subscribe;
  useEffect(() => {
    let previous = followTimeRef.current;

    return followSubscribe((time, meta) => {
      const timeline = timelineRef.current;
      if (timeline) {
        timeline.pause();
        timeline.time(Math.min(time, timeline.duration()));
      }

      const sceneIndex = sceneIndexAt(lesson, time);
      const scene = lesson.scenes[sceneIndex];
      if (!meta.playing && scene && Math.abs(time - scene.start) < 0.05) {
        const sceneEl = stageRef.current?.querySelectorAll<HTMLElement>("[data-scene]")[sceneIndex];
        if (sceneEl) {
          const gsap = ensureGsap();
          const targets = sceneEl.querySelectorAll(
            ".scene-card, .scene-title, .scene-sub, .scene-bullet, .scene-step, .scene-formula, .scene-table",
          );
          if (targets.length > 0) {
            gsap.set(targets, {
              x: 0,
              y: 0,
              yPercent: 0,
              scale: 1,
              rotationY: 0,
              opacity: 1,
              filter: "blur(0px)",
            });
          }
        }
      }
      if (scene) {
        const offset = Math.max(0, time - scene.start);
        if (!meta.playing) {
          const marks = narration.words.get(sceneIndex);
          const audioSeconds = marks && marks.length > 0 ? marks[marks.length - 1].end : 0;
          const media = mediaTimeForOffset(offset, audioSeconds, scene.duration);
          narration.live = { sceneIndex, time: media };
        }
      }

      const total = meta.duration || lesson.duration || 1;
      // `scale`, not `transform` — see the note on the fullscreen scrub line.
      // Tailwind v4's `scale-x-0` sets the standalone `scale` property, which wins
      // over `transform` and left this rail permanently empty.
      if (fillRef.current) {
        fillRef.current.style.scale = `${Math.min(Math.max(time / total, 0), 1)} 1`;
      }
      if (directionRef.current) {
        const delta = time - previous;
        previous = time;
        if (meta.playing) {
          directionRef.current.textContent = `▶ ${copyRef.current.stagePlaying} ${meta.rate.toFixed(2)}×`;
        } else if (delta < -0.004) {
          directionRef.current.textContent = `◀◀ ${copyRef.current.stageRewinding}`;
        } else if (delta > 0.004) {
          directionRef.current.textContent = `▶▶ ${copyRef.current.stageForwarding}`;
        } else {
          directionRef.current.textContent = `⏸ ${copyRef.current.stagePaused}`;
        }
      }
    });
  }, [followSubscribe, followTimeRef, lesson.duration]);

  /**
   * Shrinks a slide whose content is taller than the card, rather than letting it
   * run off the bottom.
   *
   * A generated scene can hold a heading, four bullets, a formula and a
   * seven-row table. That does not fit a 16:9 card, and every earlier answer was
   * worse than the next: centring clipped the title off the top, letting the
   * list shrink made the bullets vanish to a 1px sliver, and letting the block
   * overflow put a table on top of the subtitle. Scaling the whole thing down
   * keeps every row and every word and only costs a little type size, which is
   * what a person does when a slide is too full.
   *
   * `transform` rather than a font-size cascade, because it is one composited
   * change instead of a re-layout of the whole card, and it is undone exactly by
   * setting it back to `none` when the content fits — so a slide that is merely
   * full, not too big, is never shrunk at all.
   *
   * A ResizeObserver rather than a window listener, because the card changes
   * size when the player goes fullscreen or the panel reflows, and the caption
   * track is measured in `cqw` — both change the answer without the page
   * resizing.
   */
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    let rafId = 0;
    const fit = () => {
      stage.querySelectorAll<HTMLElement>(".scene-card").forEach((card) => {
        const content = card.querySelector<HTMLElement>(".scene-fit");
        if (!content) return;

        // Always reset previous crowding/scale state before re-measuring, so entering
        // fullscreen or resizing clears stale `data-crowded` scrollbars cleanly.
        card.removeAttribute("data-crowded");
        content.style.transform = "none";
        content.style.width = "";
        content.style.maxHeight = "";
        content.style.overflowY = "";

        const style = getComputedStyle(card);
        const available =
          card.clientHeight -
          parseFloat(style.paddingTop) -
          parseFloat(style.paddingBottom);
        /*
         * Measure the natural un-capped, un-scaled layout height of `.scene-fit`
         * (`offsetHeight` / `scrollHeight` ignore parent GSAP transforms) so every
         * child keeps its true flow height and never collapses upward over `.scene-head`.
         */
        content.style.maxHeight = "none";
        const natural = Math.max(content.offsetHeight, content.scrollHeight);
        if (natural <= available || available <= 0) {
          content.style.maxHeight = "";
          return;
        }

        const scale = Math.max(0.52, (available * 0.98) / natural);
        content.style.transformOrigin = "top center";
        if (scale * natural <= available) {
          // Keep `maxHeight: "none"` while `transform: scale()` fits `natural` inside
          // `available`: restoring `max-height: 100%` here would squeeze flex children
          // before scaling and leave empty space below a compressed header/body overlap.
          content.style.transform = `scale(${scale})`;
          return;
        }

        // Still taller than `available` even at the 0.52 floor: cap tables/zoom boxes via
        // `data-crowded` and re-measure before falling back to scrolling.
        card.setAttribute("data-crowded", "true");
        const capped = Math.max(content.offsetHeight, content.scrollHeight);
        const finalScale = Math.max(0.52, Math.min(1, (available * 0.98) / capped));
        if (finalScale * capped <= available + 1) {
          content.style.overflowY = "visible";
          content.style.transform = `scale(${finalScale})`;
        } else {
          content.style.maxHeight = `${Math.floor(available / finalScale)}px`;
          content.style.transform = `scale(${finalScale})`;
        }
      });
    };

    const scheduleFit = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        fit();
      });
    };

    fit();
    let cancelled = false;
    void document.fonts?.ready.then(() => {
      if (!cancelled) scheduleFit();
    });

    // Observe the stage, every card, and every `.scene-fit` direct child so
    // late-settling figures, quizzes, or fonts trigger re-fitting without loops.
    const observer = new ResizeObserver(scheduleFit);
    observer.observe(stage);
    stage.querySelectorAll<HTMLElement>(".scene-card").forEach((card) => observer.observe(card));
    stage.querySelectorAll<HTMLElement>(".scene-fit > *").forEach((child) => observer.observe(child));
    stage.addEventListener("load", scheduleFit, true);
    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
      stage.removeEventListener("load", scheduleFit, true);
    };
  }, [lesson.id, lesson.scenes, lesson.theme, lesson.pattern]);

  return (
    <div className="panel overflow-hidden bg-ink-950/70">
      <div className="stage-bar flex flex-wrap items-center justify-between gap-3 border-b border-ink-800 bg-ink-850/70 px-3.5 py-1.5">
        <div className="flex items-center gap-2.5">
          <span className="flex items-center gap-1.5">
            <span
              className={`h-2 w-2 rounded-full ${timebase.playing ? "bg-ember-500 animate-pulse" : "bg-mist-400"}`}
            />
            <span className="text-xs font-semibold text-mist-100">{t.stageTimeline}</span>
          </span>
          <span className="text-xs text-mist-400">
            {t.stageScene} {activeScene + 1}/{lesson.scenes.length} ·{" "}
            {sceneKindLabel(lesson.scenes[activeScene]?.kind ?? "concept", lang)}
          </span>
        </div>
        <div className="flex items-center gap-3 font-mono text-xs text-mist-400">
          <span ref={directionRef}>⏸ {t.stagePaused}</span>
        </div>
      </div>

      <div
        ref={stageRef}
        className="slide-fitted overflow-hidden ring-1 ring-ink-700/40"
        // The paper, not a dashboard. The theme is a lesson-level choice made
        // when the lesson was written, and it is the one thing that has to be on
        // this node: every colour below resolves through the variables it sets.
        data-theme={lesson.theme ?? DEFAULT_SLIDE_THEME}
        data-pattern={lesson.pattern ?? "none"}
        // Only dark papers get the fullscreen backdrop. A boolean attribute
        // rather than a name, so the rule keys off the resolved luminance and
        // every one of the dark palettes is covered without naming thirty of
        // them in the stylesheet.
        data-theme-dark={isDarkTheme(lesson.theme) ? "" : undefined}
        // The palette arrives as custom properties, which is what keeps one set
        // of stylesheet rules valid for all forty-two papers.
        style={paletteStyle(lesson.theme)}
      >
        {lesson.scenes.map((scene, index) => {
          const KickerIcon = slideIcon(scene.icon);
          const slideLang = lessonUiLang(lesson.language, lang);
          const slideCopy = COPY[slideLang];

          const hasFigure = Boolean(
            scene.formula ||
              scene.table ||
              scene.data?.length ||
              scene.graph ||
              scene.mindmap ||
              scene.simulation3d ||
              (scene.kind === "quiz" && scene.quiz) ||
              (scene.imagePrompt ?? "").trim() ||
              (scene.imageQuery ?? "").trim() ||
              scene.image?.url,
          );

          const requested: SlideLayout =
            scene.layout && typeof scene.layout === "string"
              ? (scene.layout as SlideLayout)
              : defaultSlideLayout(scene);

          const hasContent =
            scene.bullets.length > 0 || ((scene.steps?.length ?? 0) > 0);

          // If a slide has a picture or figure AND has bullets/steps: split layout gives balanced,
          // beautiful two-column presentation without text overlapping the figure/diagram.
          const shouldSplit =
            hasFigure &&
            scene.kind !== "quiz" &&
            hasContent &&
            (requested === "image-left" ||
              requested === "image-right" ||
              requested === "cards" ||
              requested === "statement" ||
              requested === "two-col" ||
              requested === "compare" ||
              requested === "flow" ||
              requested === "spotlight" ||
              requested === "quote" ||
              (requested === "full-figure" && scene.bullets.length > 2));

          const layout: SlideLayout = shouldSplit
            ? requested === "image-left"
              ? "image-left"
              : "image-right"
            : requested === "full-figure"
            ? "full-figure"
            : requested;
          const isSplit = shouldSplit;

          const text = (
            <div className="scene-content-text w-full min-w-0 space-y-3">
              {scene.bullets.length > 0 ? (
                <ul
                  className={`scene-body relative z-10 grid w-full gap-2.5 sm:gap-3 ${
                    isSplit || scene.bullets.length <= 2
                      ? "grid-cols-1 max-w-full"
                      : "sm:grid-cols-2 max-w-[92%]"
                  }`}
                >
                  {scene.bullets.map((bullet, bulletIndex) => (
                    <li
                      key={`${bulletIndex}-${bullet}`}
                      className="scene-bullet flex items-baseline gap-[1.5cqw] leading-relaxed"
                    >
                      <span className="scene-bullet-index tabular-nums">
                        {String(bulletIndex + 1).padStart(2, "0")}
                      </span>
                      <InlineText text={bullet} />
                    </li>
                  ))}
                </ul>
              ) : null}

              {scene.steps && scene.steps.length > 0 ? (
                <ol
                  className={`scene-steps relative z-10 grid w-full gap-2.5 sm:gap-3 ${
                    isSplit ? "grid-cols-1 max-w-full" : "sm:grid-cols-2 max-w-[92%]"
                  }`}
                >
                  {scene.steps.map((step, stepIndex) => (
                    <li
                      key={`step-${stepIndex}`}
                      className="scene-step flex items-baseline gap-[1.5cqw] leading-relaxed"
                    >
                      <span className="scene-step-index tabular-nums">
                        B{stepIndex + 1}
                      </span>
                      <InlineText text={step} />
                    </li>
                  ))}
                </ol>
              ) : null}
            </div>
          );

          const figure = (
            <div className="scene-figure-container w-full min-w-0 flex items-center min-h-0">
              {scene.kind === "simulation3d" || scene.simulation3d ? (
                <div className="scene-interactive-panel relative z-10 my-2 w-full">
                  <InteractiveSimulation config={scene.simulation3d} />
                </div>
              ) : scene.kind === "quiz" && scene.quiz ? (
                <div className="scene-interactive-panel scene-interactive-quiz relative z-10 my-2 w-full">
                  <InteractiveQuiz
                    sceneId={scene.id}
                    question={scene.quiz.question}
                    questions={scene.quiz.questions}
                    options={scene.quiz.options}
                    language={lesson.language}
                    autoNextPending={autoNextPending}
                    onAnswer={handleQuizAnswer}
                  />
                </div>
              ) : scene.formula ? (
                <FigureZoom label={slideCopy.zoomFormula}>
                  <SceneFormula formula={scene.formula} />
                </FigureZoom>
              ) : scene.table ? (
                <SceneTable table={scene.table} />
              ) : scene.data && scene.data.length > 0 ? (
                <SceneDataChart data={scene.data} title={slideCopy.stageDataTitle} />
              ) : scene.graph ? (
                <FigureZoom label={`${slideCopy.zoom} ${scene.graph.title ?? slideCopy.zoomGraph}`}>
                  <FunctionGraph graph={scene.graph} />
                </FigureZoom>
              ) : scene.mindmap ? (
                <FigureZoom label={`${slideCopy.zoom} ${slideCopy.zoomMindmap}`}>
                  <MindMap
                    branches={scene.mindmap.branches}
                    freshFrom={mindmapFreshFrom(lesson, scene.id)}
                  />
                </FigureZoom>
              ) : (
                <SlideImageView
                  lessonId={lesson.id}
                  scene={scene}
                  active={Math.abs(index - activeScene) <= 1}
                />
              )}
            </div>
          );

          return (
          <article
            key={scene.id}
            data-scene={index}
            className="absolute inset-0 opacity-0"
            aria-hidden={index !== activeScene}
          >
            <div className="scene-card relative flex h-full flex-col overflow-hidden">
              {lesson.pattern && lesson.pattern !== "none" ? (
                <div aria-hidden="true" className="scene-wash" />
              ) : null}
              <div
                className={`scene-fit scene-layout-${layout}${
                  (scene.simulation3d || scene.kind === "simulation3d") && scene.kind !== "quiz"
                    ? " scene-has-interactive"
                    : ""
                }`}
              >
              <header className="scene-head relative z-10 w-full">
                <span className="scene-kicker">
                  {KickerIcon ? (
                    <KickerIcon className="scene-kicker-icon" aria-hidden="true" />
                  ) : null}
                  {sceneKindLabel(scene.kind, slideLang)}
                </span>
                <h3 className="scene-title mt-[2%] text-balance font-bold tracking-tight">
                  <InlineText text={scene.title} />
                </h3>
                {scene.subtitle ? (
                  <p className="scene-sub mt-[1.5%]">
                    <InlineText text={scene.subtitle} />
                  </p>
                ) : null}
                <hr className="scene-rule mt-[2.5%]" />
              </header>

              {isSplit ? (
                <div className="scene-split relative z-10 grid w-full max-w-[92%] gap-x-[5%] sm:grid-cols-2 shrink-0 my-auto">
                  {layout === "image-left" ? (
                    <>
                      <div className="scene-split-figure flex items-center min-h-0 min-w-0 w-full">
                        {figure}
                      </div>
                      <div className="scene-split-text flex flex-col min-h-0 min-w-0 w-full">
                        {text}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="scene-split-text flex flex-col min-h-0 min-w-0 w-full">
                        {text}
                      </div>
                      <div className="scene-split-figure flex items-center min-h-0 min-w-0 w-full">
                        {figure}
                      </div>
                    </>
                  )}
                </div>
              ) : scene.kind === "quiz" && scene.quiz ? (
                <div className="scene-quiz-stage flex flex-col shrink-0 w-full min-w-0 my-auto px-[2%]">
                  {figure}
                </div>
              ) : layout === "full-figure" ? (
                <div className="scene-full-figure relative z-10 flex flex-col items-center shrink-0 w-full max-w-[92%] min-w-0 mx-auto my-auto space-y-2">
                  <div className="w-full min-w-0 flex justify-center min-h-0">{figure}</div>
                  {scene.bullets.length > 0 && scene.bullets.length <= 2 ? (
                    <div className="w-full min-w-0 opacity-90">{text}</div>
                  ) : null}
                </div>
              ) : (
                <div className="scene-standard-body relative z-10 flex flex-col justify-start shrink-0 w-full min-w-0 space-y-3">
                  {text}
                  {hasFigure && figure}
                </div>
              )}
              </div>

              <span
                aria-hidden="true"
                className="scene-watermark pointer-events-none absolute bottom-[4%] right-[6%] font-mono tabular-nums"
              >
                {String(index + 1).padStart(2, "0")}
              </span>
            </div>
          </article>
          );
        })}

        {/*
          The running subtitle, centred at the foot of the slide the way a
          media player's captions are.

          It lives outside the per-scene articles on purpose. Inside a scene it
          would be laid out with that scene's text — sitting under the
          left-aligned column rather than centred, and moving up and down as each
          scene's content height differed. Out here it is one fixed position for
          the whole deck, and it is no longer a node the GSAP timeline fades.

          Two things keep it from swallowing the slide. It is capped at three
          lines, because a narration of a few hundred characters is 10 lines of
          text and an uncapped block grew upwards until it covered the title and
          the bullets. And it fades out when paused, because a paused deck is
          being read, not watched — the highlight is only useful while the voice
          is moving through the sentence.
        */}
        {showSubtitles && activeSceneData?.narration ? (
          <div
            className="pointer-events-none absolute inset-x-0 z-20 flex justify-center px-[4%] transition-opacity duration-200 opacity-100"
            style={{ bottom: "calc(var(--slide-caption-track) * 0.12)" }}
          >
            <KaraokeSubtitle
              key={activeSceneData.id}
              text={activeSceneData.narration}
              sceneIndex={activeScene}
              channel={narration}
            />
          </div>
        ) : null}
        {/*
          The teacher's pointer, synced to the narration sentence by sentence.
          It lives on the stage (not inside a scene article) so its coordinates
          are stable while slides fade under it, and it is pointer-events-none
          so quizzes and simulations stay clickable through it.
        */}
        <ScenePointer
          lesson={lesson}
          stageRef={stageRef}
          channel={narration}
          playing={playing}
          enabled={lesson.showPointer !== false}
          colorRgb={pointerColorToRgb(lesson.pointerColor)}
        />

        {playFeedback ? (
          <div
            key={playFeedback.key}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center"
          >
            <div className="animate-play-bezel flex h-16 w-16 items-center justify-center rounded-full border border-white/20 bg-black/65 text-white shadow-2xl backdrop-blur-[2px] sm:h-20 sm:w-20">
              {playFeedback.kind === "play" ? (
                <Play className="h-8 w-8 translate-x-[2px] fill-current sm:h-9 sm:w-9" />
              ) : (
                <Pause className="h-8 w-8 fill-current sm:h-9 sm:w-9" />
              )}
            </div>
          </div>
        ) : null}
      </div>

      <div className="stage-rail relative h-1 w-full bg-ink-800">
        <div
          ref={fillRef}
          className="h-full w-full origin-left bg-gradient-to-r from-brand-400 via-brand-300 to-gold-400"
          style={{ scale: "0 1" }}
        />
      </div>
    </div>
  );
}

