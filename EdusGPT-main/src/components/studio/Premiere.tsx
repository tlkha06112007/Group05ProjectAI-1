"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Play, RotateCcw, SkipForward, Volume2, VolumeX } from "lucide-react";
import type { LiveScene } from "./GenerationTimeline";
import { SceneLoader3D } from "../three/SceneLoader3D";
import { KaraokeSubtitle } from "../player/KaraokeSubtitle";
import { SlideSurface } from "../player/SlideSurface";
import type { Lesson } from "@/lib/lesson/types";
import {
  createNarrationChannel,
  decodeWordMarks,
  type NarrationChannel,
} from "@/lib/karaoke";
import { useCopy } from "@/i18n/provider";
import { pickVoice, DEFAULT_VOICE } from "@/lib/lesson/voices";

const COPY = {
  en: {
    premiereTitle: "Now playing",
    sceneWord: "scene",
    stateReading: "· narrating",
    stateLoadingVoice: "· loading voice…",
    replay: "Play again",
    stopVoice: "Stop voice",
    autoAdvance: "Play on automatically",
    waitingSceneLead: "Writing scene",
    waitingSceneTail: "…",
    gettingReady: "Getting ready to play…",
    playedLead: "Played all",
    sceneUnit: "scenes",
    playedTail: "The full lesson is in the script below.",
    voicePlayFailedLead: "Could not play the voice-over for scene",
    voiceMakeFailedLead: "Could not generate the voice-over for scene",
    skipped: "— skipping.",
    enableSound: "Turn sound on",
    muteSound: "Turn sound off",
    resume: "Resume",
    stateMuted: "· sound off",
    mutedHint: "The slides play silently. Turn the sound on to hear the teacher read them.",
  },
  vi: {
    premiereTitle: "Chiếu ngay",
    sceneWord: "cảnh",
    stateReading: "· đang đọc",
    stateLoadingVoice: "· đang lấy giọng…",
    replay: "Chiếu lại",
    stopVoice: "Dừng giọng",
    autoAdvance: "Tự chiếu tiếp",
    waitingSceneLead: "Đang viết cảnh",
    waitingSceneTail: "…",
    gettingReady: "Chuẩn bị chiếu…",
    playedLead: "Đã chiếu hết",
    sceneUnit: "cảnh",
    playedTail: "Bài đầy đủ nằm ở phần kịch bản bên dưới.",
    voicePlayFailedLead: "Không phát được giọng cảnh",
    voiceMakeFailedLead: "Không tạo được giọng cảnh",
    skipped: "— bỏ qua.",
    enableSound: "Bật tiếng",
    muteSound: "Tắt tiếng",
    resume: "Chiếu tiếp",
    stateMuted: "· đang tắt tiếng",
    mutedHint: "Slide hiện im lặng. Bật tiếng để nghe giọng đọc.",
  },
};

interface CachedAudio {
  url: string;
}

type Phase =
  | { name: "idle" }
  | { name: "loading-audio"; index: number }
  | { name: "playing"; index: number }
  /**
   * The slide is on screen in silence — either sound is muted or the browser
   * blocked autoplay until the user clicks "Bật tiếng".
   */
  | { name: "silent"; index: number }
  /**
   * The slide stays visible after the user stops the voice or when a slide
   * finishes with auto-advance unchecked.
   */
  | { name: "paused"; index: number }
  | { name: "waiting-scene"; index: number }
  | { name: "finished" }
  | { name: "error"; message: string };

function phaseIndexOf(phase: Phase): number | null {
  if (
    phase.name === "loading-audio" ||
    phase.name === "playing" ||
    phase.name === "silent" ||
    phase.name === "paused"
  ) {
    return phase.index;
  }
  return null;
}

function holdPhase(audible: boolean, index: number): Phase {
  return audible ? { name: "paused", index } : { name: "silent", index };
}

/**
 * The openmaic-style premiere: the deck starts playing the moment scene 1 and
 * its voice-over are ready — no waiting for the whole lesson. Each slide
 * plays its narration with a sentence-following caption, then the next ready
 * scene takes over; a three.js loader covers the gap while the model is still
 * writing. Playback ends when the run is done and the last slide has spoken.
 *
 * Audio is prefetched one scene ahead so the only visible wait is the model,
 * never the voice. Object URLs are evicted behind the playhead so a 95-scene
 * deck does not keep ninety-five recordings in memory.
 */
export function PremierePlayer({
  scenes,
  voice,
  language,
  running,
  autostart = false,
  done,
  progress,
  lessonId,
  jumpTo,
  showIndex = true,
  onSceneChange,
}: {
  scenes: LiveScene[];
  voice: string;
  /** Lesson output language ("vi", "en", etc.) so slide labels match the lesson. */
  language?: string | null;
  /** The stream is still writing scenes. */
  running: boolean;
  /**
   * Sound starts on its own — true when the room was opened from a live run.
   *
   * The teacher asked for a lesson, not for a mute button, and a slide without
   * its voice is half the feature. Replays and reattached snapshots keep the
   * old quiet start. A browser that blocks sound still wins: see the
   * NotAllowedError path in playAt, which parks the deck muted.
   */
  autostart?: boolean;
  /** The stream finished; no more scenes will arrive. */
  done: boolean;
  /** 0..100 deck progress, for the loader bar while waiting. */
  progress: number;
  /** Stable deck id — seeds the slide pictures, same as the saved lesson. */
  lessonId: string;
  /**
   * "Play this slide now", asked for from outside — the classroom's own slide
   * list is the index, and a click there hands the deck back to the player.
   * `seq` makes every click land even when the same slide is asked twice.
   */
  jumpTo?: { index: number; seq: number } | null;
  /** False where the room draws its own numbered list down the side. */
  showIndex?: boolean;
  /**
   * Fires with the scene whose voice starts, and with null when nothing is
   * speaking — the classroom's bottom narration bar listens to this.
   */
  onSceneChange?: (scene: LiveScene | null) => void;
}) {
  const t = useCopy(COPY);
  const [auto, setAuto] = useState(true);
  /**
   * Sound, on by default for a live run.
   *
   * The room follows a generation the teacher just started: silence here means
   * a lesson that does not speak until someone finds the button, which reads
   * as broken. Replays and reattached snapshots still start quiet, and a
   * browser that blocks autoplay parks the deck on the first slide with the
   * "Bật tiếng" button instead (see the NotAllowedError path in playAt).
   */
  const [audible, setAudible] = useState(autostart);
  const [phase, setPhase] = useState<Phase>({ name: "idle" });
  const [note, setNote] = useState<string | null>(null);
  /**
   * The voice channel, as a ref and not state.
   *
   * Playback publishes its position here on every animation frame and the
   * caption reads it inside its own rAF loop, so the highlight never costs a
   * React render — the same bargain the full player makes. `words` carries the
   * per-slide word timings, which is why the caption is never a slide behind.
   */
  const channelRef = useRef<NarrationChannel>(createNarrationChannel());

  const effectiveVoice =
    voice ||
    (typeof window !== "undefined"
      ? localStorage.getItem("edusgpt.classroom-voice.v1") ?? ""
      : "") ||
    DEFAULT_VOICE;

  const playTokenRef = useRef(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const frameRef = useRef<number | null>(null);
  const silentTimerRef = useRef<number | null>(null);
  const cacheRef = useRef(new Map<string, CachedAudio>());
  const playedRef = useRef(new Set<number>());
  const failedRef = useRef(new Set<number>());
  const atRef = useRef<number | null>(null);

  /**
   * The teacher stopped the show. While this is on, the driver stays quiet: a
   * stop that only paused the audio would still be "playing" as far as the
   * player is concerned, and the next slide would either never come or come on
   * its own — both read as a broken button. Replays without autostart begin held.
   */
  const [held, setHeld] = useState(!autostart);

  const scenesRef = useRef(scenes);
  scenesRef.current = scenes;
  const autoRef = useRef(auto);
  autoRef.current = auto;
  const audibleRef = useRef(audible);
  audibleRef.current = audible;
  const heldRef = useRef(held);
  heldRef.current = held;
  const runningRef = useRef(running);
  runningRef.current = running;
  const playAtRef = useRef<(index: number) => Promise<void>>(async () => {});

  const stopAudio = useCallback(() => {
    // Invalidate any in-flight playback or pending TTS fetch
    playTokenRef.current++;
    if (frameRef.current !== null) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }
    if (silentTimerRef.current !== null) {
      window.clearTimeout(silentTimerRef.current);
      silentTimerRef.current = null;
    }
    const currentAudio = audioRef.current;
    if (currentAudio) {
      audioRef.current = null;
      currentAudio.onplay = null;
      currentAudio.onpause = null;
      currentAudio.onended = null;
      currentAudio.onerror = null;
      currentAudio.pause();
      currentAudio.currentTime = 0;
      currentAudio.src = "";
    }
    channelRef.current.live = null;
  }, []);

  const resetAll = useCallback(() => {
    stopAudio();
    for (const cached of cacheRef.current.values()) {
      URL.revokeObjectURL(cached.url);
    }
    cacheRef.current.clear();
    playedRef.current.clear();
    failedRef.current.clear();
    atRef.current = null;
    channelRef.current.live = null;
    setNote(null);
    setPhase({ name: "idle" });
  }, [stopAudio]);

  const lastVoiceRef = useRef(effectiveVoice);
  useEffect(() => {
    if (lastVoiceRef.current !== effectiveVoice) {
      lastVoiceRef.current = effectiveVoice;
      resetAll();
    }
  }, [effectiveVoice, resetAll]);

  // A new run starts with an empty scene list: forget the old deck.
  useEffect(() => {
    if (scenes.length === 0) resetAll();
  }, [scenes.length, resetAll]);
  useEffect(() => resetAll, [resetAll]);

  const fetchAudio = useCallback(
    async (scene: LiveScene): Promise<CachedAudio> => {
      const currentVoice = effectiveVoice;
      const key = `${scene.index}|${currentVoice}`;
      const hit = cacheRef.current.get(key);
      if (hit) return hit;
      const text = scene.narration.trim().slice(0, 4000);
      const chosenVoice = pickVoice(currentVoice, text);
      const response = await fetch("/api/tts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text, voice: chosenVoice }),
      });
      if (!response.ok) throw new Error(`tts voice returned ${response.status}`);
      const [blob, marks] = await Promise.all([
        response.blob(),
        decodeWordMarks(response.headers.get("x-tts-words")),
      ]);
      const url = URL.createObjectURL(blob);
      // Published on the channel, not held here: the caption under the slide is
      // the only thing that reads the timings.
      channelRef.current.words.set(scene.index, marks);
      const cached = { url };
      cacheRef.current.set(key, cached);
      return cached;
    },
    [effectiveVoice],
  );

  const advanceAfter = useCallback(
    (index: number) => {
      if (autoRef.current && !heldRef.current) {
        const nextIndex = index + 1;
        const nextScene = scenesRef.current.find((s) => s.index === nextIndex);
        if (nextScene) {
          void playAtRef.current(nextIndex);
          return;
        }
        if (runningRef.current) {
          setPhase({ name: "waiting-scene", index: nextIndex });
          return;
        }
        setPhase({ name: "finished" });
        onSceneChange?.(null);
        return;
      }
      // Keep the finished slide visible rather than falling back to the loading spinner.
      setPhase(holdPhase(audibleRef.current, index));
    },
    [onSceneChange],
  );

  const playAt = useCallback(
    async (index: number) => {
      const scene = scenesRef.current.find((item) => item.index === index);
      if (!scene) return;

      // Invalidate previous audio/timers and issue a fresh active token
      stopAudio();
      const activeToken = ++playTokenRef.current;
      atRef.current = index;
      setNote(null);

      // Slides without narration (e.g. standalone quiz/empty) stay visible for a
      // brief pause instead of stalling auto-advance on "Writing scene...".
      if (!scene.narration.trim()) {
        onSceneChange?.(scene);
        playedRef.current.add(index);
        setPhase(holdPhase(audibleRef.current, index));
        if (autoRef.current && !heldRef.current) {
          silentTimerRef.current = window.setTimeout(() => {
            if (playTokenRef.current !== activeToken || atRef.current !== index) return;
            advanceAfter(index);
          }, 4000);
        }
        return;
      }

      setPhase({ name: "loading-audio", index });
      onSceneChange?.(scene);

      try {
        const cached = await fetchAudio(scene);
        // The user switched slides or stopped playback while the voice was being generated/fetched
        if (playTokenRef.current !== activeToken || atRef.current !== index) return;

        const audio = new Audio(cached.url);
        audio.muted = !audibleRef.current;
        audioRef.current = audio;

        // Driven by a requestAnimationFrame loop rather than audio.ontimeupdate:
        // ontimeupdate fires only ~4 times a second, which causes subtitle marks
        // to jump in laggy clumps. rAF updates at 60fps and tracks the voice exactly.
        const tick = () => {
          if (
            playTokenRef.current === activeToken &&
            audioRef.current === audio &&
            !audio.paused &&
            !audio.ended
          ) {
            channelRef.current.live = { sceneIndex: index, time: audio.currentTime };
            frameRef.current = requestAnimationFrame(tick);
          }
        };

        audio.onplay = () => {
          if (playTokenRef.current !== activeToken) return;
          if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
          frameRef.current = requestAnimationFrame(tick);
        };

        audio.onpause = () => {
          if (frameRef.current !== null) {
            cancelAnimationFrame(frameRef.current);
            frameRef.current = null;
          }
          if (audioRef.current) {
            channelRef.current.live = { sceneIndex: index, time: audioRef.current.currentTime };
          }
        };

        audio.onended = () => {
          if (playTokenRef.current !== activeToken || audioRef.current !== audio) return;
          stopAudio();
          playedRef.current.add(index);
          advanceAfter(index);
        };

        audio.onerror = () => {
          if (playTokenRef.current !== activeToken || audioRef.current !== audio) return;
          stopAudio();
          failedRef.current.add(index);
          if (audibleRef.current) {
            setNote(`${t.voicePlayFailedLead} ${index + 1} ${t.skipped}`);
          }
          advanceAfter(index);
        };

        setPhase({ name: "playing", index });
        onSceneChange?.(scene);
        await audio.play();

        // Warm upcoming slides (next + 1 and next + 2) in the background so
        // all future slide transitions play with zero latency (instant & smooth).
        for (let offset = 1; offset <= 2; offset++) {
          const target = scenesRef.current.find(
            (item) => item.index === index + offset && item.narration.trim(),
          );
          if (target) {
            void fetchAudio(target).catch(() => null);
          }
        }
      } catch (error) {
        if (playTokenRef.current !== activeToken || atRef.current !== index) return;
        if (error instanceof DOMException && error.name === "AbortError") {
          // Play was interrupted by user switching slides or pausing — expected, harmless
          return;
        }
        if (error instanceof DOMException && error.name === "NotAllowedError") {
          stopAudio();
          if (!audibleRef.current) {
            // Sound is already muted: show the slide silently and advance on a short timer if auto is on.
            playedRef.current.add(index);
            onSceneChange?.(scene);
            setPhase({ name: "silent", index });
            if (autoRef.current && !heldRef.current) {
              silentTimerRef.current = window.setTimeout(() => {
                if (playTokenRef.current !== activeToken || atRef.current !== index) return;
                advanceAfter(index);
              }, 4000);
            }
            return;
          }
          atRef.current = null;
          setAudible(false);
          setHeld(true);
          onSceneChange?.(scene);
          setPhase({ name: "silent", index });
          return;
        }
        stopAudio();
        failedRef.current.add(index);
        atRef.current = null;
        if (audibleRef.current) {
          setNote(`${t.voiceMakeFailedLead} ${index + 1} ${t.skipped}`);
        }
        if (autoRef.current && !heldRef.current) {
          silentTimerRef.current = window.setTimeout(() => {
            if (playTokenRef.current !== activeToken) return;
            advanceAfter(index);
          }, 2500);
          setPhase(holdPhase(audibleRef.current, index));
          return;
        }
        setPhase(holdPhase(audibleRef.current, index));
      }
    },
    [fetchAudio, stopAudio, advanceAfter, onSceneChange, t],
  );
  playAtRef.current = playAt;

  /**
   * Warm the next slide's voice the moment it lands.
   *
   * Scenes arrive one model call apart, so one can land while the current
   * voice is still speaking. Without this it would wait for its own synthesis
   * at the hand-over — the one visible stall left in a rolling run. An extra
   * call is cheap: fetchAudio serves it straight from the cache once the clip
   * exists.
   */
  useEffect(() => {
    if (phase.name !== "playing" && phase.name !== "loading-audio") return;
    const following = scenes.find(
      (item) => item.index === phase.index + 1 && item.narration.trim(),
    );
    if (following) {
      const followingKey = `${following.index}|${effectiveVoice}`;
      if (!cacheRef.current.has(followingKey)) {
        void fetchAudio(following).catch(() => null);
      }
    }
  }, [scenes, phase, effectiveVoice, fetchAudio]);

  // The driver: whenever auto is on and idle (or newly toggled back on after a
  // slide finished), play the next unplayed scene; when missing and running, wait.
  useEffect(() => {
    if (!auto || phase.name === "error") return;
    if (phase.name === "playing" || phase.name === "loading-audio") return;
    if (held) return;

    // Auto-advance was just re-enabled while sitting on an already-finished slide.
    if (phase.name === "paused" || phase.name === "silent") {
      if (playedRef.current.has(phase.index)) {
        advanceAfter(phase.index);
      }
      return;
    }

    if (phase.name === "waiting-scene") {
      const targetScene = scenes.find((s) => s.index === phase.index);
      if (targetScene) {
        void playAt(targetScene.index);
      }
      return;
    }

    const playable = scenes
      .filter(
        (scene) =>
          !playedRef.current.has(scene.index) &&
          !failedRef.current.has(scene.index) &&
          (scene.narration.trim() || scene.bullets.length > 0),
      )
      .sort((a, b) => a.index - b.index);

    // Resume forward from the last played scene — never loop backwards to old slides
    const lastHeard = Math.max(-1, ...playedRef.current);
    const next = playable.find((scene) => scene.index > lastHeard);
    if (next) {
      void playAt(next.index);
      return;
    }
    if (running) {
      const expected = lastHeard + 1;
      setPhase({ name: "waiting-scene", index: expected });
    } else if (done && (playedRef.current.size > 0 || scenes.length > 0)) {
      if (phase.name !== "finished") setPhase({ name: "finished" });
    }
  }, [scenes, auto, held, phase, running, done, playAt, advanceAfter]);

  /**
   * Muted replay start: park on the first slide only while still idle, so manual
   * navigation or pausing on later slides is never hijacked back to slide 1.
   */
  useEffect(() => {
    if (audible || phase.name !== "idle") return;
    const ready = scenes.find(
      (scene) => scene.narration.trim() || scene.bullets.length > 0,
    );
    if (!ready) return;
    setPhase({ name: "silent", index: ready.index });
  }, [audible, scenes, phase.name]);

  /** Keep the live audio element muted state synced with the toggle button. */
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.muted = !audible;
    }
  }, [audible]);

  /**
   * Stop: silence the voice-over and hold the show on the slide that was up.
   * Everything the player needs to resume is left in place — the cache, the
   * word timings and which slides have already been heard.
   */
  const stopHere = useCallback(
    (index: number) => {
      stopAudio();
      atRef.current = null;
      setHeld(true);
      setPhase(holdPhase(audibleRef.current, index));
    },
    [stopAudio],
  );

  /** Back to the show: resume/replay the slide on screen, or advance if it ended. */
  const resume = useCallback(() => {
    setHeld(false);
    const currentIdx = phaseIndexOf(phase);
    if (currentIdx !== null && scenes.some((s) => s.index === currentIdx)) {
      if (playedRef.current.has(currentIdx)) {
        const nextIdx = currentIdx + 1;
        if (scenes.some((s) => s.index === nextIdx)) {
          void playAt(nextIdx);
          return;
        }
        if (running) {
          setPhase({ name: "waiting-scene", index: nextIdx });
          return;
        }
        playedRef.current.delete(currentIdx);
      }
      void playAt(currentIdx);
      return;
    }
    setPhase({ name: "idle" });
  }, [phase, scenes, running, playAt]);

  const toggleSound = useCallback(() => {
    const nextAudible = !audibleRef.current;
    audibleRef.current = nextAudible;
    setAudible(nextAudible);

    const activeAudio = audioRef.current;
    if (activeAudio) {
      activeAudio.muted = !nextAudible;
    }

    if (!nextAudible) {
      if (phase.name === "paused") {
        setPhase({ name: "silent", index: phase.index });
      }
      return;
    }

    if (activeAudio && !activeAudio.ended) {
      if (phase.name === "silent" || phase.name === "paused") {
        setPhase({ name: "playing", index: phase.index });
      }
      if (activeAudio.paused) {
        setHeld(false);
        void activeAudio.play().catch(() => {
          const target = phaseIndexOf(phase) ?? scenes[0]?.index ?? 0;
          void playAt(target);
        });
      }
      return;
    }

    setHeld(false);
    const target = phaseIndexOf(phase) ?? scenes[0]?.index ?? 0;
    if (scenes.some((s) => s.index === target)) {
      void playAt(target);
    } else {
      setPhase({ name: "idle" });
    }
  }, [phase, scenes, playAt]);

  const jump = useCallback(
    (index: number) => {
      setHeld(false);
      // Unmark target and future slides so auto-advance can continue forward from here
      for (const idx of Array.from(playedRef.current)) {
        if (idx >= index) playedRef.current.delete(idx);
      }
      void playAt(index);
    },
    [playAt],
  );

  // The room's slide list drives the deck from outside: it hands over an
  // index and the player takes it from here, so the voice, the captions and
  // the "đang viết cảnh" loader all stay in one place. The sequence number
  // is what makes this fire exactly once per click — the scene list itself
  // changes on every new slide, and a plain index would replay the deck.
  const jumpSeqRef = useRef(0);
  useEffect(() => {
    if (!jumpTo || jumpTo.seq === jumpSeqRef.current) return;
    if (!scenes.some((scene) => scene.index === jumpTo.index)) return;
    jumpSeqRef.current = jumpTo.seq;
    setHeld(false);
    // Unmark target and future slides from playedRef so auto-advance continues naturally
    for (const idx of Array.from(playedRef.current)) {
      if (idx >= jumpTo.index) playedRef.current.delete(idx);
    }
    void playAt(jumpTo.index);
  }, [jumpTo, playAt, scenes]);

  const replay = useCallback(() => {
    stopAudio();
    setHeld(false);
    playedRef.current.clear();
    failedRef.current.clear();
    setNote(null);
    setPhase({ name: "idle" });
    if (scenes.length > 0) {
      void playAt(scenes[0].index);
    }
  }, [stopAudio, playAt, scenes]);

  if (scenes.length === 0) return null;

  const currentIdx = phaseIndexOf(phase);
  const current =
    currentIdx !== null
      ? (scenes.find((scene) => scene.index === currentIdx) ?? null)
      : null;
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
        // The fields that make a formula/graph/table/board-solution/quiz/
        // simulation slide what it is — dropped by the old whitelist, which
        // left those scenes as bare title cards until the saved lesson ran.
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
            <span className="h-2 w-2 animate-pulse rounded-full bg-ember-500" />
            <p className="text-sm font-semibold text-mist-100">{t.premiereTitle}</p>
            {current ? (
              <span className="rounded-md border border-ink-700 bg-ink-800/80 px-2 py-0.5 font-mono text-xs font-semibold text-mist-200">
                {current.index + 1}/{scenes.length}
              </span>
            ) : null}
            <span className="chip border-brand-500/40 bg-brand-500/10 text-[11px] font-medium text-brand-300">
              🎙️ {effectiveVoice.includes(":") ? effectiveVoice.split(":").slice(1).join(" ") : effectiveVoice.replace(/^(vi-VN-|en-US-)/, "").replace(/Neural.*$/, "")}
            </span>
            {current ? (
              <span className="font-mono text-[11px] font-normal text-mist-400">
                {!audible
                  ? t.stateMuted
                  : phase.name === "playing"
                    ? t.stateReading
                    : phase.name === "loading-audio"
                      ? t.stateLoadingVoice
                      : ""}
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            {phase.name === "finished" ? (
              <button
                type="button"
                onClick={replay}
                className="btn-ghost px-3 py-1 text-xs"
              >
                <RotateCcw className="h-3.5 w-3.5" /> {t.replay}
              </button>
            ) : (phase.name === "playing" || phase.name === "loading-audio") && !held ? (
              <button
                type="button"
                onClick={() => stopHere(current?.index ?? 0)}
                className="btn-ghost px-3 py-1 text-xs"
              >
                <Pause className="h-3.5 w-3.5" /> {t.stopVoice}
              </button>
            ) : held || phase.name === "paused" || phase.name === "silent" ? (
              <button
                type="button"
                onClick={resume}
                className="btn-primary px-3 py-1 text-xs"
              >
                <Play className="h-3.5 w-3.5" /> {t.resume}
              </button>
            ) : null}
            <button
              type="button"
              onClick={toggleSound}
              aria-pressed={audible}
              className={`btn-ghost px-3 py-1 text-xs ${audible ? "" : "text-brand-200"}`}
            >
              {audible ? (
                <>
                  <Volume2 className="h-3.5 w-3.5" /> {t.muteSound}
                </>
              ) : (
                <>
                  <VolumeX className="h-3.5 w-3.5" /> {t.enableSound}
                </>
              )}
            </button>
            <label className="flex cursor-pointer items-center gap-1.5 text-xs text-mist-300">
              <input
                type="checkbox"
                checked={auto}
                onChange={(event) => setAuto(event.target.checked)}
                className="h-3.5 w-3.5 accent-emerald-400"
              />
              <SkipForward className="h-3.5 w-3.5" /> {t.autoAdvance}
            </label>
          </div>
        </div>

        {current && currentSlide ? (
          /* The slide itself, exactly as the full player draws it, with the
             karaoke caption in the band the slide reserves at the bottom. */
          <div className="p-3 sm:p-4">
            <SlideSurface
              scene={currentSlide}
              index={current.index}
              lessonId={lessonId}
              language={language ?? undefined}
              channel={channelRef.current}
              playing={phase.name === "playing"}
              caption={
                current.narration.trim() ? (
                  <KaraokeSubtitle
                    key={`ai-${current.index + 1}`}
                    text={current.narration}
                    sceneIndex={current.index}
                    channel={channelRef.current}
                  />
                ) : null
              }
            />
          </div>
        ) : phase.name === "waiting-scene" ? (
          <div className="p-4">
            <SceneLoader3D
              label={`${t.waitingSceneLead} ${phase.index + 1}${t.waitingSceneTail}`}
              progress={progress}
            />
          </div>
        ) : phase.name === "finished" ? (
          <p className="px-4 py-6 text-center text-sm text-mist-300">
            {t.playedLead} {playedRef.current.size} {t.sceneUnit}. {t.playedTail}
          </p>
        ) : phase.name === "error" ? (
          <p className="px-4 py-6 text-center text-sm text-ember-400">{phase.message}</p>
        ) : (
          <div className="p-4">
            <SceneLoader3D label={t.gettingReady} progress={progress} />
          </div>
        )}
      </div>

      {note ? <p className="text-xs text-gold-200">{note}</p> : null}
      {!audible && !held ? (
        <p className="text-xs text-mist-400">{t.mutedHint}</p>
      ) : null}

      {/* The room draws its own index down the side, with slide pictures. */}
      {showIndex ? (
        <ol className="flex flex-wrap gap-1.5">
          {[...scenes]
            .sort((a, b) => a.index - b.index)
            .map((scene) => {
              const isCurrent = currentIdx === scene.index;
              const heard = playedRef.current.has(scene.index);
              return (
                <li key={scene.index}>
                  <button
                    type="button"
                    onClick={() => jump(scene.index)}
                    title={scene.title}
                    className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                      isCurrent
                        ? "border-ember-500/60 bg-ember-500/10 text-ember-200"
                        : heard
                          ? "border-brand-700/60 bg-brand-500/10 text-brand-200"
                          : "border-ink-700 bg-ink-900/50 text-mist-500 hover:text-mist-200"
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
