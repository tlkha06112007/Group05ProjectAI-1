"use client";

import { useEffect, useMemo, useRef, useState, useCallback, type MutableRefObject } from "react";
import { ChevronDown, Volume2, VolumeX, LoaderCircle } from "lucide-react";
import type { Timebase } from "@/hooks/useTimebase";
import { sceneIndexAt, type Lesson } from "@/lib/lesson/types";
import { detectLessonLanguage } from "@/lib/lesson/lesson-languages";
import {
  DEFAULT_VOICE,
  pickVoice,
  voiceMatchesLanguage,
  voicesForLanguage,
} from "@/lib/lesson/voices";
import { approximateWords, decodeWordMarks, mediaTimeForOffset, paceFitRate, type WordMark } from "@/lib/karaoke";
import { useCopy, useLang } from "@/i18n/provider";

const COPY = {
  en: {
    voiceBlocked: "The browser blocked playback. Press again to listen.",
    voiceServerFallback: "The server could not read this. Using the browser voice.",
    voiceTurnOff: "Turn off the AI teacher voice",
    voiceTurnOn: "Turn on the AI teacher voice (TTS)",
    voiceChipLabel: "Voice:",
    voicePreparing: "Prep",
    voiceTeaching: "Live",
    voiceOn: "On",
    voiceOff: "Off",
    voiceSelectLabel: "Choose narration voice",
    voiceSelectTitle: "Narration voice",
  },
  vi: {
    voiceBlocked: "Trình duyệt chặn phát. Bấm lại để nghe.",
    voiceServerFallback: "Máy chủ không đọc được. Dùng giọng trình duyệt.",
    voiceTurnOff: "Tắt giọng đọc giáo viên AI",
    voiceTurnOn: "Bật giọng đọc giáo viên AI (TTS)",
    voiceChipLabel: "Giọng:",
    voicePreparing: "Đang tạo",
    voiceTeaching: "Đang đọc",
    voiceOn: "Bật",
    voiceOff: "Tắt",
    voiceSelectLabel: "Chọn giọng đọc",
    voiceSelectTitle: "Giọng đọc bài giảng",
  },
};

interface TeacherVoiceProps {
  lesson: Lesson;
  timebase: Timebase;
  activeSceneIndex: number;
  /**
   * Reports which slide is being spoken and whether its audio is still being
   * fetched. A presenter needs to know the voice is one slide behind, not
   * silent — otherwise a gap in the audio looks like a broken app.
   */
  onVoiceState?: (state: VoiceState) => void;
  /**
   * True while the A→B loop is on.
   *
   * The silence skip below must stand down then: the loop owns the playhead
   * inside its region, and jumping to a scene boundary would cut the loop's
   * tail off on every pass.
   */
  loopEnabled?: boolean;
  /**
   * What the voice is doing right now, for the running subtitle: the playback
   * position within the slide it is reading, plus the word timings for a scene.
   *
   * The voice is a separate <audio> element, so the slide's own playhead knows
   * nothing about how far the reading has got. Without this the highlight would
   * have to be guessed from the slide clock, and it drifts the moment the two
   * fall out of step.
   */
  onNarration?: (update: NarrationUpdate) => void;
  onVoiceChange?: (voice: string) => void;
  /** False while the opening loading modal is pre-warming voices so we don't double-fetch. */
  ready?: boolean;
  /** Optional shared narration cache populated by LessonLoadingModal. */
  sharedCacheRef?: MutableRefObject<Map<string, CachedNarration>>;
}

/** One publication on the narration channel. */
export type NarrationUpdate =
  /** The voice is now reading this scene, and is this far into it. */
  | { type: "position"; sceneIndex: number; time: number }
  /** Timings arrived for a scene, fetched or served from cache. */
  | { type: "words"; sceneIndex: number; words: WordMark[] }
  /** Nothing is being read. */
  | { type: "stop" };

/** One slide's narration, as the running subtitle needs to see it. */
export interface NarrationProgress {
  /** Index into `lesson.scenes`. */
  sceneIndex: number;
  /** Seconds into this slide's narration. */
  time: number;
  words: WordMark[];
}

export interface VoiceState {
  status: "idle" | "preparing" | "speaking";
  /** Index into `lesson.scenes`, or null when nothing is being read. */
  sceneIndex: number | null;
  sceneTitle: string;
  voice: string;
}

interface VoiceOption {
  id: string;
  label: string;
}

const FALLBACK_VOICES: VoiceOption[] = [
  { id: "vi-VN-HoaiMyNeural", label: "Hoài My (nữ)" },
  { id: "vi-VN-HoaiMyNeural#cham", label: "Hoài My chậm (nữ)" },
  { id: "vi-VN-HoaiMyNeural#cao", label: "Hoài My cao (nữ)" },
  { id: "vi-VN-NamMinhNeural", label: "Nam Minh (nam)" },
  { id: "vi-VN-NamMinhNeural#tram", label: "Nam Minh trầm (nam)" },
  { id: "vi-VN-NamMinhNeural#cham", label: "Nam Minh chậm (nam)" },
];

function formatVoiceLabel(label: string, lang: "en" | "vi"): string {
  if (lang === "vi") return label;
  return label
    .replace(/\(nữ\)/g, "(female)")
    .replace(/\(nam\)/g, "(male)")
    .replace(/chậm/g, "slow")
    .replace(/cao/g, "high")
    .replace(/trầm/g, "deep");
}

/** One slide's synthesised narration, kept so it is never fetched twice. */
export interface CachedNarration {
  url: string;
  /** Per-word timings, empty when the server sent no boundaries. */
  words: WordMark[];
}

/**
 * Browser speech is the safety net when the server cannot reach the voice service.
 *
 * The browser reports boundary events but no timings and no total duration, so
 * there is nothing to scale a highlight against. Rather than leave the subtitle
 * dead on this path, the caller is told the scene's length and lays an even
 * sweep over it — approximate, and marked as such at the call site, but a rough
 * guide beats a frozen line.
 */
function speakWithBrowser(
  text: string,
  language: string,
  onDone: () => void,
  onError: () => void,
): void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    onError();
    return;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  const primary = language.split(/[-_]/)[0]?.toLowerCase() || "en";
  utterance.lang = primary === "vi" ? "vi-VN" : "en-US";
  utterance.rate = 1.05;
  const matched = window.speechSynthesis
    .getVoices()
    .find((v) => v.lang.toLowerCase().startsWith(primary));
  if (matched) utterance.voice = matched;
  utterance.onend = onDone;
  utterance.onerror = onError;
  window.speechSynthesis.speak(utterance);
}

export function TeacherVoice({
  lesson,
  timebase,
  activeSceneIndex,
  onVoiceState,
  loopEnabled = false,
  onNarration,
  onVoiceChange,
  ready = true,
  sharedCacheRef,
}: TeacherVoiceProps) {
  const t = useCopy(COPY);
  const currentLang = useLang();
  const lessonLanguage = useMemo(() => {
    if (lesson.language && lesson.language !== "auto") return lesson.language;
    const sample = lesson.scenes.map((s) => s.narration).filter(Boolean).join(" ") || lesson.title;
    return detectLessonLanguage(sample);
  }, [lesson.language, lesson.scenes, lesson.title]);
  const [enabled, setEnabled] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [allVoices, setAllVoices] = useState<VoiceOption[]>(FALLBACK_VOICES);
  const voices = useMemo(() => {
    const filtered = allVoices.filter((entry) => voiceMatchesLanguage(entry.id, lessonLanguage));
    return filtered.length > 0 ? filtered : [...voicesForLanguage(lessonLanguage)];
  }, [allVoices, lessonLanguage]);
  // Starts on a voice matching the lesson language so an English deck never
  // speaks in Vietnamese before the voice catalogue finishes loading.
  const [voice, setVoice] = useState(() =>
    pickVoice(lesson.voice ?? DEFAULT_VOICE, lesson.title, lessonLanguage),
  );
  const voiceRef = useRef(voice);
  voiceRef.current = voice;

  const lastSpokenSceneRef = useRef<number | null>(null);
  /**
   * The playhead position seen on the previous frame, and the largest forward
   * step one frame is allowed to account for.
   *
   * The scene index alone cannot tell a forward boundary crossing from a scrub:
   * seeking back into the slide being read leaves the index unchanged, and
   * seeking to a slide already read leaves both the index and "has been spoken"
   * unchanged. Comparing positions catches both — a jump is any move the
   * playhead could not have made on its own.
   *
   * The comparison has to be against the *previous frame*, not against the
   * position the current narration was started at. Measured against the start,
   * ordinary playback drifts past the tolerance on its own — half a second of
   * narration reads as a seek, the reader is torn down and rebuilt, and because
   * `stop()` nulls the channel the subtitle drops to idle and re-lights. That is
   * a four-times-a-second restart loop that looks exactly like a flickering
   * caption. Frame to frame, a real frame is ~16ms, so the tolerance can be
   * generous enough to survive a stalled tab and still catch a scrub.
   */
  const lastSeenTimeRef = useRef<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  /**
   * Speed and loudness, mirrored out of the timebase.
   *
   * Refs rather than state because the effect that consumes them must not
   * re-render the narrator on every rate or volume change, and because `play`
   * is a `useCallback` that would otherwise have to take the timebase as a
   * dependency — a new object each render, which restarts the reader.
   */
  const rateRef = useRef(timebase.rate);
  const volumeRef = useRef(timebase.volume);
  const mutedRef = useRef(timebase.muted);
  /** Last per-scene pace correction, so a speed change keeps the fit. */
  const fitRef = useRef(1);
  rateRef.current = timebase.rate;
  volumeRef.current = timebase.volume;
  mutedRef.current = timebase.muted;
  const abortRef = useRef<AbortController | null>(null);
  const voiceEpochRef = useRef(0);
  const localCacheRef = useRef(new Map<string, CachedNarration>());
  /** sceneId|voice -> synthesised narration. Re-reading must not re-synthesise. */
  const cacheRef = sharedCacheRef ?? localCacheRef;
  /** Prefetches already in flight, so warming never doubles up on one slide. */
  const warmingRef = useRef(new Set<string>());
  /** Controllers for in-flight warmScene fetches so voice switches abort stale requests immediately. */
  const warmControllersRef = useRef(new Map<string, AbortController>());
  /** rAF handle driving the subtitle highlight from the audio's own clock. */
  const trackFrameRef = useRef<number | null>(null);
  /** Interval handle for browser TTS position updates. */
  const browserSweepRef = useRef<number | null>(null);
  /** Latest narration callback, so the loop reads it without re-binding. */
  const narrationRef = useRef(onNarration);
  narrationRef.current = onNarration;

  /**
   * Pushes the audio's playback position out for the running subtitle.
   *
   * A rAF loop rather than the audio's `timeupdate` event: `timeupdate` fires
   * about four times a second, which is far too coarse to light up individual
   * words, and it is throttled further in background tabs. Reading
   * `currentTime` every frame costs nothing and tracks the voice exactly.
   */
  const stopTracking = useCallback(() => {
    if (trackFrameRef.current !== null) {
      cancelAnimationFrame(trackFrameRef.current);
      trackFrameRef.current = null;
    }
  }, []);

  const track = useCallback((audio: HTMLAudioElement, sceneIndex: number) => {
    if (trackFrameRef.current !== null) cancelAnimationFrame(trackFrameRef.current);
    const tick = () => {
      narrationRef.current?.({ type: "position", sceneIndex, time: audio.currentTime });
      trackFrameRef.current = requestAnimationFrame(tick);
    };
    trackFrameRef.current = requestAnimationFrame(tick);
  }, []);

  /**
   * Rides along on a lookahead fetch for the same slide+voice, if one is already
   * running, instead of synthesising twice.
   *
   * Returns null when there is nothing to ride (warmer failed or gave up), and
   * the caller falls through to its own fetch. The warmer always removes its
   * key when it settles, so waiting on the key alone can never hang past the
   * timeout — and a switch aborts through the same signal.
   */
  const abortWarms = useCallback((keepVoice?: string) => {
    for (const [key, controller] of warmControllersRef.current.entries()) {
      if (keepVoice && key.endsWith(`|${keepVoice}`)) continue;
      controller.abort();
      warmControllersRef.current.delete(key);
      warmingRef.current.delete(key);
    }
  }, []);

  const waitForWarm = useCallback(
    async (key: string, signal: AbortSignal, epoch: number): Promise<CachedNarration | null> => {
      const start = Date.now();
      for (;;) {
        if (signal.aborted || epoch !== voiceEpochRef.current) return null;
        const hit = cacheRef.current.get(key);
        if (hit) return hit;
        // The warmer finished without caching: it failed, and waiting longer
        // only delays the retry that actually reports the failure.
        if (!warmingRef.current.has(key)) return null;
        if (Date.now() - start > 150_000) return null;
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    },
    [cacheRef],
  );

  useEffect(() => {
    fetch("/api/tts")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data?.voices?.length) return;
        setAllVoices(data.voices);
      })
      .catch(() => {
        /* keep the built-in list; the server is optional */
      });
  }, []);

  useEffect(() => {
    setVoice((current) => {
      if (voices.some((entry) => entry.id === current)) return current;
      return voices[0]?.id ?? pickVoice(current, lesson.title, lessonLanguage);
    });
  }, [lesson.title, lessonLanguage, voices]);

  useEffect(() => {
    const ownedCache = localCacheRef.current;
    const warmControllers = warmControllersRef.current;
    const warming = warmingRef.current;
    return () => {
      stopTracking();
      abortRef.current?.abort();
      for (const controller of warmControllers.values()) {
        controller.abort();
      }
      warmControllers.clear();
      warming.clear();
      audioRef.current?.pause();
      for (const entry of ownedCache.values()) {
        URL.revokeObjectURL(entry.url);
      }
      ownedCache.clear();
    };
  }, [stopTracking]);

  const pauseAudio = useCallback(() => {
    timebaseRef.current.setBuffering?.(false);
    abortRef.current?.abort();
    abortRef.current = null;
    if (audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
    }
    stopTracking();
    if (browserSweepRef.current !== null) {
      window.clearInterval(browserSweepRef.current);
      browserSweepRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
    setLoading(false);
    onVoiceState?.({ status: "idle", sceneIndex: null, sceneTitle: "", voice: voiceRef.current });
  }, [onVoiceState, stopTracking]);

  const stop = useCallback((reportVoice?: string) => {
    voiceEpochRef.current += 1;
    timebaseRef.current.setBuffering?.(false);
    abortRef.current?.abort();
    abortRef.current = null;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.onplay = null;
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current = null;
    }
    stopTracking();
    if (browserSweepRef.current !== null) {
      window.clearInterval(browserSweepRef.current);
      browserSweepRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
    setLoading(false);
    // The voice that is actually done, not the one from the closure: after a
    // switch the stale id would flash on the chip until the new fetch lands.
    onVoiceState?.({
      status: "idle",
      sceneIndex: null,
      sceneTitle: "",
      voice: reportVoice ?? voiceRef.current,
    });
  }, [onVoiceState, stopTracking]);

  /** Hands a decoded narration to the player. */
  const play = useCallback(
    (
      entry: CachedNarration,
      sceneIndex: number,
      sceneTitle: string,
      text: string,
      /** Seconds into the slide to begin at; 0 for ordinary forward playback. */
      startAt = 0,
      /** Timeline end of this slide; the silence skip aims at it. */
      sceneEnd = Number.POSITIVE_INFINITY,
      /** Full length of this slide; the pace fit scales the clip to it. */
      sceneDuration = Number.POSITIVE_INFINITY,
      playedVoice?: string,
    ) => {
      const activeVoice = playedVoice ?? voiceRef.current;
      const audioSeconds =
        entry.words.length > 0 ? entry.words[entry.words.length - 1].end : 0;
      const fitted = paceFitRate(audioSeconds, sceneDuration, rateRef.current);
      fitRef.current = rateRef.current > 0 ? fitted / rateRef.current : 1;
      const media = mediaTimeForOffset(startAt, audioSeconds, sceneDuration);

      // Fast seek on existing audio element if already loaded for this scene
      const sceneAudioKey = `${sceneIndex}|${entry.url}`;
      const existing = audioRef.current;
      if (existing && (existing as unknown as { _sceneKey?: string })._sceneKey === sceneAudioKey) {
        const dur = (Number.isFinite(existing.duration) && existing.duration > 0)
          ? existing.duration
          : audioSeconds;
        const target = dur > 0 ? Math.min(media, Math.max(0, dur - 0.05)) : media;
        existing.currentTime = target;
        existing.playbackRate = fitted;
        existing.volume = volumeRef.current;
        existing.muted = mutedRef.current;
        if (existing.paused) {
          void existing.play().catch(() => {});
        }
        track(existing, sceneIndex);
        narrationRef.current?.({ type: "position", sceneIndex, time: target });
        return;
      }

      if (existing) {
        existing.pause();
        existing.onplay = null;
        existing.onended = null;
        existing.onerror = null;
      }

      const audio = new Audio(entry.url);
      (audio as unknown as { _sceneKey?: string })._sceneKey = sceneAudioKey;
      audioRef.current = audio;
      audio.playbackRate = fitted;
      if ("preservesPitch" in audio) audio.preservesPitch = true;
      audio.volume = volumeRef.current;
      audio.muted = mutedRef.current;

      const applySeekAndPlay = () => {
        if (startAt > 0) {
          const seconds =
            audioSeconds > 0
              ? audioSeconds
              : Number.isFinite(audio.duration)
                ? audio.duration
                : 0;
          const target = mediaTimeForOffset(startAt, seconds, sceneDuration);
          if (Number.isFinite(audio.duration) && audio.duration > 0) {
            audio.currentTime = Math.min(target, Math.max(0, audio.duration - 0.05));
          } else {
            audio.currentTime = target;
          }
        }
        void audio.play().catch(() => {
          setNotice(t.voiceBlocked);
        });
      };

      if (startAt > 0) {
        narrationRef.current?.({ type: "position", sceneIndex, time: media });
        if (audio.readyState >= 1) applySeekAndPlay();
        else audio.addEventListener("loadedmetadata", applySeekAndPlay, { once: true });
      } else {
        void audio.play().catch(() => {
          setNotice(t.voiceBlocked);
        });
      }

      audio.onplay = () => {
        setSpeaking(true);
        setLoading(false);
        track(audio, sceneIndex);
        onVoiceState?.({ status: "speaking", sceneIndex, sceneTitle, voice: activeVoice });
      };
      audio.onended = () => {
        setSpeaking(false);
        setLoading(false);
        stopTracking();
        onVoiceState?.({ status: "idle", sceneIndex: null, sceneTitle: "", voice: activeVoice });
        if (!loopEnabled) {
          const tb = timebaseRef.current;
          if (tb.playing) {
            const now = tb.timeRef.current;
            const total = tb.duration;
            if (
              sceneEnd - now > 2.5 &&
              sceneEnd < total - 0.3 &&
              now < sceneEnd
            ) {
              const target = sceneEnd - 2;
              lastSeenTimeRef.current = target;
              tb.seek(target);
            }
          }
        }
      };
      audio.onerror = () => {
        setSpeaking(false);
        setLoading(false);
        stopTracking();
      };

      if (entry.words.length > 0) {
        narrationRef.current?.({ type: "words", sceneIndex, words: entry.words });
      } else {
        audio.addEventListener(
          "loadedmetadata",
          () => {
            if (Number.isFinite(audio.duration) && audio.duration > 0) {
              narrationRef.current?.({
                type: "words",
                sceneIndex,
                words: approximateWords(text, audio.duration),
              });
            }
          },
          { once: true },
        );
      }
    },
    [onVoiceState, stopTracking, track, t, loopEnabled],
  );

  const speak = useCallback(
    async (
      text: string,
      sceneId: string,
      sceneIndex: number,
      sceneTitle: string,
      sceneSeconds: number,
      /**
       * How far into the slide to begin reading, in seconds.
       */
      startAt = 0,
      /** Timeline end of this slide; the silence skip aims at it. */
      sceneEnd = Number.POSITIVE_INFINITY,
      explicitVoice?: string,
    ) => {
      const myEpoch = voiceEpochRef.current;
      const voiceToUse = explicitVoice || voiceRef.current;
      const key = `${lesson.id}|${sceneId}|${voiceToUse}`;
      const cached = cacheRef.current.get(key);

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      if (cached) {
        timebaseRef.current.setBuffering?.(false);
        play(cached, sceneIndex, sceneTitle, text, startAt, sceneEnd, sceneSeconds, voiceToUse);
        return;
      }

      // If audio is not cached, pause timeline advancement so slides and audio never desync
      timebaseRef.current.setBuffering?.(true);

      if (warmingRef.current.has(key)) {
        setLoading(true);
        onVoiceState?.({ status: "preparing", sceneIndex, sceneTitle, voice: voiceToUse });
        const rode = await waitForWarm(key, controller.signal, myEpoch);
        timebaseRef.current.setBuffering?.(false);
        if (controller.signal.aborted || myEpoch !== voiceEpochRef.current) return;
        if (rode) {
          play(rode, sceneIndex, sceneTitle, text, startAt, sceneEnd, sceneSeconds, voiceToUse);
          return;
        }
      }

      warmingRef.current.add(key);
      const release = () => {
        timebaseRef.current.setBuffering?.(false);
        warmingRef.current.delete(key);
      };

      setLoading(true);
      onVoiceState?.({ status: "preparing", sceneIndex, sceneTitle, voice: voiceToUse });
      try {
        const response = await fetch("/api/tts", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ text, voice: voiceToUse, language: lessonLanguage }),
          signal: controller.signal,
        });
        if (controller.signal.aborted || myEpoch !== voiceEpochRef.current) {
          release();
          return;
        }

        if (!response.ok) {
          const detail = (await response.json().catch(() => null)) as { error?: string } | null;
          throw new Error(detail?.error ?? `HTTP ${response.status}`);
        }

        const words = await decodeWordMarks(response.headers.get("x-tts-words"));
        const blob = await response.blob();
        if (controller.signal.aborted || myEpoch !== voiceEpochRef.current) {
          release();
          return;
        }
        const entry: CachedNarration = { url: URL.createObjectURL(blob), words };
        cacheRef.current.set(key, entry);
        release();
        play(entry, sceneIndex, sceneTitle, text, startAt, sceneEnd, sceneSeconds, voiceToUse);
      } catch (error) {
        release();
        if (controller.signal.aborted || myEpoch !== voiceEpochRef.current) return;
        setLoading(false);
        if (error instanceof Error && error.name === "AbortError") return;
        setNotice(t.voiceServerFallback);
        const wordCount = text.split(/\s+/).filter(Boolean).length;
        const speakingSeconds = Math.max(1.5, wordCount / 3.2);
        const guess = approximateWords(text, speakingSeconds);
        narrationRef.current?.({ type: "words", sceneIndex, words: guess });
        const startedAt = performance.now() - startAt * 1000;
        if (browserSweepRef.current !== null) {
          window.clearInterval(browserSweepRef.current);
        }
        browserSweepRef.current = window.setInterval(() => {
          narrationRef.current?.({
            type: "position",
            sceneIndex,
            time: (performance.now() - startedAt) / 1000,
          });
        }, 120);
        speakWithBrowser(
          text,
          lessonLanguage,
          () => {
            if (browserSweepRef.current !== null) {
              window.clearInterval(browserSweepRef.current);
              browserSweepRef.current = null;
            }
            setSpeaking(false);
            stopTracking();
          },
          () => {
            if (browserSweepRef.current !== null) {
              window.clearInterval(browserSweepRef.current);
              browserSweepRef.current = null;
            }
            setSpeaking(false);
          },
        );
      }
    },
    [cacheRef, lesson.id, lessonLanguage, onVoiceState, play, stopTracking, t, waitForWarm],
  );

  /**
   * Fetches one slide's narration into the cache without playing it.
   *
   * Shared by the prefetch below (current slide, before the first play) and
   * the lookahead (next slides, while playing). The guards make double work
   * impossible: a slide already cached or already being warmed is skipped, and
   * each warm is abortable when the user switches voices mid-lesson.
   */
  const warmScene = useCallback(
    (index: number, explicitVoice?: string) => {
      const scene = lesson.scenes[index];
      if (!scene?.narration) return;
      const voiceToUse = explicitVoice || voiceRef.current;
      const key = `${lesson.id}|${scene.id}|${voiceToUse}`;
      if (cacheRef.current.has(key) || warmingRef.current.has(key)) return;

      const controller = new AbortController();
      warmControllersRef.current.set(key, controller);
      warmingRef.current.add(key);
      fetch("/api/tts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: scene.narration, voice: voiceToUse, language: lessonLanguage }),
        signal: controller.signal,
      })
        .then(async (response) => {
          if (response.ok && !controller.signal.aborted) {
            // Timings are warmed too, otherwise the next slide would come back
            // without a highlight even though the server sent one.
            const words = await decodeWordMarks(response.headers.get("x-tts-words"));
            if (!controller.signal.aborted && !cacheRef.current.has(key)) {
              cacheRef.current.set(key, {
                url: URL.createObjectURL(await response.blob()),
                words,
              });
            }
          }
        })
        .catch(() => {
          // Warming is best effort; the real request retries on its own.
        })
        .finally(() => {
          warmControllersRef.current.delete(key);
          warmingRef.current.delete(key);
        });
    },
    [cacheRef, lesson.id, lesson.scenes, lessonLanguage],
  );

  /**
   * Prefetches the current slide once the lesson loading modal finishes.
   */
  useEffect(() => {
    if (!enabled || !ready) return;
    warmScene(activeSceneIndex);
  }, [activeSceneIndex, enabled, lesson.scenes, ready, voice, warmScene]);

  /**
   * Warms the next two slides' audio while the current one is playing.
   */
  useEffect(() => {
    if (!enabled || !ready || !timebase.playing) return;
    warmScene(activeSceneIndex + 1);
    warmScene(activeSceneIndex + 2);
  }, [activeSceneIndex, enabled, lesson.scenes, ready, timebase.playing, voice, warmScene]);

  /**
   * Everything the playhead subscription needs, published after `speak` exists.
   *
   * Kept in a ref so the subscription is not rebuilt when a parent passes a new
   * callback identity down — see the note on the sync effect for why that would
   * loop.
   */
  const liveRef = useRef({
    lesson,
    speakNow: speak,
  });
  liveRef.current = { lesson, speakNow: speak };

  /**
   * The timebase, read through a ref for the same reason.
   *
   * `useTimebase` returns a fresh object on every render, so naming it in a
   * dependency array re-runs the effect on every render — and this effect, on
   * attach, calls `stop()`, which publishes a new voice state, which re-renders,
   * which builds a new timebase. That cycle is a "Maximum update depth exceeded"
   * as soon as the deck is opened and never stops.
   */
  const timebaseRef = useRef(timebase);
  timebaseRef.current = timebase;

  /**
   * Synchronize voice with the timeline.
   *
   * This follows the playhead by subscribing to it, rather than waiting for the
   * scene index to change. That distinction is the whole fix: a scrub that lands
   * on a slide the voice already read leaves the index *and* the "has this been
   * spoken" flag both unchanged, so an index-driven effect sees nothing to do and
   * that slide's audio plays on from wherever it was — which is the report that
   * seeking did not work and the voice just runs start to finish.
   *
   * A restart is therefore triggered by a *discontinuity* in the playhead: a move
   * larger than playback could have made on its own. Crossing into the next slide
   * is such a jump and restarts that slide at its beginning, which is free because
   * the narration is cached. Ordinary frames move by ~16ms and restart nothing.
   *
   * Everything the callback needs is read from refs, so this effect subscribes
   * once. That is not an optimisation: `subscribe` fires the listener immediately
   * on attach, and if re-subscribing were triggered by an unstable callback
   * identity, the speak it starts would re-render, change that identity, resubscribe
   * and start another speak — "Maximum update depth exceeded", sixty times a
   * second, for as long as the deck was open.
   */
  useEffect(() => {
    if (!enabled) return;
    const tb = timebaseRef.current;

    if (!tb.playing) {
      pauseAudio();
      lastSpokenSceneRef.current = null;
      lastSeenTimeRef.current = null;
      return;
    }

    return tb.subscribe((time) => {
      const { lesson: currentLesson, speakNow } = liveRef.current;
      const sceneIndex = sceneIndexAt(currentLesson, time);
      const scene = currentLesson.scenes[sceneIndex];

      if (!scene?.narration) {
        lastSpokenSceneRef.current = null;
        return;
      }

      const offset = Math.max(0, time - scene.start);

      // One ordinary frame is ~16ms of deck; the timebase clamps its own delta to
      // 250ms, and the rate multiplies that. Anything past that budget could not
      // have happened on its own, and a backward move never could. The previous
      // position is consumed here so the next frame is compared against this one.
      const previous = lastSeenTimeRef.current;
      lastSeenTimeRef.current = time;

      const frameBudget = 0.25 * Math.max(1, rateRef.current) + 0.15;
      const movedBackwards = previous !== null && time < previous - 0.05;
      const jumpedForward = previous !== null && time - previous > frameBudget;
      const isNewScene = lastSpokenSceneRef.current !== sceneIndex;
      const jumped =
        isNewScene ||
        previous === null ||
        movedBackwards ||
        jumpedForward;
      if (!jumped) return;

      lastSpokenSceneRef.current = sceneIndex;
      // When entering a new scene naturally, start at 0 so no opening syllables are clipped.
      // Only seek into the slide when resuming from a hold/seek (>350ms into the scene).
      const startAt = isNewScene && offset <= 0.35 ? 0 : offset;
      void speakNow(scene.narration, scene.id, sceneIndex, scene.title, scene.duration, startAt, scene.start + scene.duration);
    });
    // `enabled` and `playing` are the only things that change what this does.
    // Deliberately not `timebase`: it is a new object every render, and depending
    // on it re-runs the effect that calls `stop()`, which re-renders — forever.
  }, [enabled, pauseAudio, timebase.playing]);

  // Rate or volume changed mid-sentence: the audio element already in flight
  // has to follow, not just the next one to be created. Depends on the two
  // numbers rather than on the timebase object, which is new every render and
  // would restart the reader on every frame.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const target = timebase.rate * fitRef.current;
    if (audio.playbackRate !== target) audio.playbackRate = target;
    if (audio.volume !== timebase.volume) audio.volume = timebase.volume;
    if (audio.muted !== timebase.muted) audio.muted = timebase.muted;
  }, [timebase.rate, timebase.volume, timebase.muted]);

  // A different lesson brings its own voice (the one picked in Studio).
  // Follow it the same way a manual change does: drain the old run so the
  // new lesson is narrated from its first scene instead of staying silent.
  // Depends on the id only, so picking a voice by hand never gets clobbered.
  useEffect(() => {
    const initial = pickVoice(lesson.voice ?? DEFAULT_VOICE, lesson.title, lessonLanguage);
    voiceRef.current = initial;
    setVoice(initial);
    lastSpokenSceneRef.current = null;
    lastSeenTimeRef.current = null;
    setNotice(null);
    abortWarms();
    stop(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson.id, lessonLanguage]);

  // Switching voice immediately cancels stale warms/fetches and switches cleanly
  const changeVoice = (next: string) => {
    voiceRef.current = next;
    setVoice(next);
    onVoiceChange?.(next);
    lastSpokenSceneRef.current = null;
    lastSeenTimeRef.current = null;
    setNotice(null);
    abortWarms(next);
    stop(next);

    // If deck is currently playing, immediately start reading the current scene with the new voice
    // directly via speak() (without pre-warming the same scene first, which would stall on waitForWarm).
    if (timebaseRef.current.playing) {
      const scene = lesson.scenes[activeSceneIndex];
      warmScene(activeSceneIndex + 1, next);
      if (scene?.narration) {
        lastSpokenSceneRef.current = activeSceneIndex;
        lastSeenTimeRef.current = timebaseRef.current.timeRef.current;
        const offset = Math.max(0, timebaseRef.current.timeRef.current - scene.start);
        const startAt = offset <= 0.35 ? 0 : offset;
        void speak(
          scene.narration,
          scene.id,
          activeSceneIndex,
          scene.title,
          scene.duration,
          startAt,
          scene.start + scene.duration,
          next,
        );
      }
    } else {
      warmScene(activeSceneIndex, next);
    }
  };

  const toggle = () => {
    if (enabled) stop();
    else {
      lastSpokenSceneRef.current = null;
      // Same reason as in `changeVoice`: the surviving frame history would make
      // the first frame back look like ordinary playback, and re-enabling would
      // leave the slide silent instead of restarting the narration.
      lastSeenTimeRef.current = null;
    }
    setEnabled(!enabled);
  };

  return (
    /* min-w-0 + flex-wrap: grouped into one compact pill so voice toggle and
       selector read as one control instead of two competing boxes. */
    <div className="inline-flex min-w-0 max-w-full flex-nowrap items-center gap-0.5 rounded-xl border border-ink-700/80 bg-ink-900/60 p-0.5">
      <button
        type="button"
        onClick={toggle}
        className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-semibold transition-colors ${
          enabled
            ? "bg-brand-500/15 text-brand-200"
            : "text-mist-400 hover:text-mist-200"
        }`}
        title={enabled ? t.voiceTurnOff : t.voiceTurnOn}
      >
        {loading ? (
          <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
        ) : enabled ? (
          <Volume2 className={`h-3.5 w-3.5 ${speaking ? "animate-pulse text-gold-300" : "text-brand-300"}`} />
        ) : (
          <VolumeX className="h-3.5 w-3.5" />
        )}
        <span>
          {t.voiceChipLabel}{" "}
          {loading ? t.voicePreparing : speaking ? t.voiceTeaching : enabled ? t.voiceOn : t.voiceOff}
        </span>
      </button>

      {enabled && (
        <div className="relative inline-flex min-w-0 items-center justify-center border-l border-ink-700/70 px-2 py-1 text-xs font-medium text-mist-200 hover:text-mist-50 transition-colors">
          <label className="sr-only" htmlFor="tts-voice">
            {t.voiceSelectLabel}
          </label>
          <span className="pointer-events-none flex min-w-0 items-center justify-center gap-1 text-center">
            <span className="max-w-[7.5rem] truncate xl:max-w-[9.5rem]">
              {formatVoiceLabel(voices.find((v) => v.id === voice)?.label ?? voice, currentLang)}
            </span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-mist-400" aria-hidden="true" />
          </span>
          <select
            id="tts-voice"
            value={voice}
            onChange={(e) => changeVoice(e.target.value)}
            title={notice ?? t.voiceSelectTitle}
            /* Overlaid native select keeps accessibility while letting the visible
               label + chevron sit cleanly centered without platform select gaps. */
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          >
            {voices.map((v) => (
              <option key={v.id} value={v.id} className="bg-ink-900 text-mist-100">
                {formatVoiceLabel(v.label, currentLang)}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}
