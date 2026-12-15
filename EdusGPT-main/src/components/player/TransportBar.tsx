"use client";

import { useEffect, useRef, useState } from "react";
import {
  Captions,
  Check,
  ChevronLeft,
  ChevronRight,
  FastForward,
  Gauge,
  Keyboard,
  Maximize,
  Minimize,
  Pause,
  Play,
  Repeat,
  Rewind,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { LoopRange, Timebase } from "@/hooks/useTimebase";
import { formatClock } from "@/lib/format";
import { useCopy } from "@/i18n/provider";
import { InlineText } from "./InlineText";

interface TransportBarProps {
  timebase: Timebase;
  loop: LoopRange;
  muted: boolean;
  onToggleLoop: () => void;
  onSetPoint: (point: "a" | "b") => void;
  onClearLoop: () => void;
  onToggleMute: () => void;
  onFullscreen: () => void;
  onToggleHelp: () => void;
  onPrevScene?: () => void;
  onNextScene?: () => void;
  currentSceneTitle?: string;
  /** True when overlaid on top of the dark YouTube-style video gradient. */
  overlay?: boolean;
  /** True when the player stage is currently fullscreen. */
  isFullscreen?: boolean;
  /** Whether karaoke subtitles are currently visible. */
  showSubtitles?: boolean;
  onToggleSubtitles?: () => void;
  /** Optional play/pause wrapper so center-stage feedback can fire alongside toggle. */
  onTogglePlay?: () => void;
}

const RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];

const COPY = {
  en: {
    transportToStart: "Go to start",
    transportToStartTitle: "Go to start (Home)",
    transportBack5: "Back 5 seconds",
    transportBack5Title: "Back 5 seconds (←)",
    transportStepBack: "Back one frame",
    transportStepBackTitle: "Back 1 frame (,)",
    transportPlay: "Play",
    transportPlayTitle: "Play (Space)",
    transportPause: "Pause",
    transportPauseTitle: "Pause (Space)",
    transportStepForward: "Forward one frame",
    transportStepForwardTitle: "Forward 1 frame (.)",
    transportForward5: "Forward 5 seconds",
    transportForward5Title: "Forward 5 seconds (→)",
    transportToEnd: "Go to end",
    transportToEndTitle: "Go to end (End)",
    transportPrevScene: "Previous scene",
    transportPrevSceneTitle: "Previous scene (P)",
    transportNextScene: "Next scene",
    transportNextSceneTitle: "Next scene (N)",
    transportLoopTitle: "Turn the A→B loop on/off (\\)",
    transportMarkATitle: "Set marker A at the current position ([)",
    transportMarkBTitle: "Set marker B at the current position (])",
    transportClearLoop: "Clear",
    transportClearLoopTitle: "Clear the loop",
    transportSpeed: "Playback speed",
    transportSpeedTitle: "Playback speed (− / + to change it fast)",
    transportMute: "Mute or unmute",
    transportMuteTitle: "Mute/unmute (M)",
    transportVolume: "Volume",
    transportShortcuts: "Keyboard shortcuts",
    transportShortcutsTitle: "Keyboard shortcuts (?)",
    transportFullscreen: "Fullscreen",
    transportFullscreenTitle: "Fullscreen (F)",
    transportExitFullscreen: "Exit fullscreen",
    transportExitFullscreenTitle: "Exit fullscreen (F or Esc)",
    transportSubtitlesOn: "Hide subtitles",
    transportSubtitlesOff: "Show subtitles",
  },
  vi: {
    transportToStart: "Về đầu",
    transportToStartTitle: "Về đầu (Home)",
    transportBack5: "Tua lui 5 giây",
    transportBack5Title: "Tua lui 5 giây (←)",
    transportStepBack: "Lùi một khung hình",
    transportStepBackTitle: "Lùi 1 khung hình (,)",
    transportPlay: "Phát",
    transportPlayTitle: "Phát (Space)",
    transportPause: "Tạm dừng",
    transportPauseTitle: "Tạm dừng (Space)",
    transportStepForward: "Tiến một khung hình",
    transportStepForwardTitle: "Tiến 1 khung hình (.)",
    transportForward5: "Tua tới 5 giây",
    transportForward5Title: "Tua tới 5 giây (→)",
    transportToEnd: "Tới cuối",
    transportToEndTitle: "Tới cuối (End)",
    transportPrevScene: "Cảnh trước",
    transportPrevSceneTitle: "Quay lại cảnh trước (P)",
    transportNextScene: "Cảnh tiếp theo",
    transportNextSceneTitle: "Cảnh tiếp theo (N)",
    transportLoopTitle: "Bật/tắt lặp trong khoảng A→B (\\)",
    transportMarkATitle: "Đặt mốc A tại vị trí hiện tại ([)",
    transportMarkBTitle: "Đặt mốc B tại vị trí hiện tại (])",
    transportClearLoop: "xoá",
    transportClearLoopTitle: "Xoá khoảng lặp",
    transportSpeed: "Tốc độ phát",
    transportSpeedTitle: "Tốc độ phát (− / + để đổi nhanh)",
    transportMute: "Tắt hoặc bật tiếng",
    transportMuteTitle: "Tắt/bật tiếng (M)",
    transportVolume: "Âm lượng",
    transportShortcuts: "Danh sách phím tắt",
    transportShortcutsTitle: "Danh sách phím tắt (?)",
    transportFullscreen: "Toàn màn hình",
    transportFullscreenTitle: "Toàn màn hình (F)",
    transportExitFullscreen: "Thoát toàn màn hình",
    transportExitFullscreenTitle: "Thoát toàn màn hình (F hoặc Esc)",
    transportSubtitlesOn: "Tắt phụ đề",
    transportSubtitlesOff: "Bật phụ đề",
  },
};

/** Play/pause, rewind, fast-forward, frame stepping, speed and the A→B loop. */
export function TransportBar({
  timebase,
  loop,
  muted,
  onToggleLoop,
  onSetPoint,
  onClearLoop,
  onToggleMute,
  onFullscreen,
  onToggleHelp,
  onPrevScene,
  onNextScene,
  currentSceneTitle,
  overlay = false,
  isFullscreen = false,
  showSubtitles = true,
  onToggleSubtitles,
  onTogglePlay,
}: TransportBarProps) {
  const t = useCopy(COPY);
  const clockRef = useRef<HTMLSpanElement>(null);
  const [speedOpen, setSpeedOpen] = useState(false);
  const speedRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!speedOpen) return;
    const onOutside = (event: MouseEvent) => {
      if (speedRef.current && !speedRef.current.contains(event.target as Node)) {
        setSpeedOpen(false);
      }
    };
    window.addEventListener("pointerdown", onOutside);
    return () => window.removeEventListener("pointerdown", onOutside);
  }, [speedOpen]);

  const iconBtnClass = overlay
    ? "flex h-9 w-9 items-center justify-center rounded-full text-white/95 transition-colors hover:bg-white/15 hover:text-white"
    : "btn-icon";
  const pillGroupClass = overlay
    ? "flex items-center rounded-full border border-white/15 bg-black/75 shadow-lg"
    : "flex items-center";

  const subscribeClock = timebase.subscribe;
  useEffect(() => {
    return subscribeClock((time, meta) => {
      if (clockRef.current) {
        clockRef.current.textContent = `${formatClock(time, false)} / ${formatClock(
          meta.duration,
          false,
        )}`;
      }
    });
  }, [subscribeClock]);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 lg:flex-nowrap">
      {/* Left controls: Pill 1 (5 time/scene buttons), Pill 2 (hover volume), Pill 3 (clock + chapter title) */}
      <div className="flex min-w-0 flex-wrap items-center gap-2 sm:flex-nowrap">
        <div className={`${pillGroupClass} gap-0.5 p-1`}>
          {onPrevScene && (
            <button
              type="button"
              onClick={onPrevScene}
              className={iconBtnClass}
              title={t.transportPrevSceneTitle}
              aria-label={t.transportPrevScene}
            >
              <SkipBack className="h-[18px] w-[18px]" />
            </button>
          )}

          <button
            type="button"
            onClick={() => timebase.seekBy(-5)}
            className={iconBtnClass}
            title={t.transportBack5Title}
            aria-label={t.transportBack5}
          >
            <Rewind className="h-[18px] w-[18px]" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay ?? timebase.toggle}
            className={`inline-flex items-center justify-center ${
              overlay
                ? "h-10 w-10 rounded-full bg-white/15 text-white hover:bg-white/25"
                : "h-9 w-9 rounded-xl bg-gradient-to-br from-brand-500 via-blue-600 to-amber-500 text-white shadow-md shadow-brand-500/25 border border-amber-400/30"
            } transition-all hover:scale-105 active:scale-95`}
            title={timebase.playing ? t.transportPauseTitle : t.transportPlayTitle}
            aria-label={timebase.playing ? t.transportPause : t.transportPlay}
          >
            {timebase.playing ? (
              <Pause className="h-5 w-5 fill-current" />
            ) : (
              <Play className="h-5 w-5 fill-current translate-x-[1px]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => timebase.seekBy(5)}
            className={iconBtnClass}
            title={t.transportForward5Title}
            aria-label={t.transportForward5}
          >
            <FastForward className="h-[18px] w-[18px]" />
          </button>

          {onNextScene && (
            <button
              type="button"
              onClick={onNextScene}
              className={iconBtnClass}
              title={t.transportNextSceneTitle}
              aria-label={t.transportNextScene}
            >
              <SkipForward className="h-[18px] w-[18px]" />
            </button>
          )}
        </div>

        {/* YouTube-style Volume pill: slider stays collapsed until hover or focus */}
        <div
          className={`group/vol ${pillGroupClass} p-1 transition-colors ${
            overlay ? "hover:bg-black/85" : "hover:bg-ink-800/60"
          }`}
        >
          <button
            type="button"
            onClick={onToggleMute}
            className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
              overlay ? "text-white/95 hover:bg-white/15 hover:text-white" : "text-mist-200 hover:text-mist-50"
            }`}
            title={t.transportMuteTitle}
            aria-label={t.transportMute}
          >
            {timebase.muted ? (
              <VolumeX className={`h-[18px] w-[18px] ${overlay ? "text-white/60" : "text-mist-400"}`} />
            ) : timebase.volume < 0.5 ? (
              <Volume1 className="h-[18px] w-[18px]" />
            ) : (
              <Volume2 className="h-[18px] w-[18px]" />
            )}
          </button>
          <div className="flex h-9 w-0 items-center overflow-hidden opacity-0 transition-all duration-200 group-hover/vol:ml-0.5 group-hover/vol:mr-2.5 group-hover/vol:w-20 group-hover/vol:opacity-100 focus-within:ml-0.5 focus-within:mr-2.5 focus-within:w-20 focus-within:opacity-100">
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={timebase.muted ? 0 : timebase.volume}
              onChange={(event) => {
                const next = Number(event.target.value);
                if (timebase.muted && next > 0) onToggleMute();
                timebase.setVolume(next);
              }}
              aria-label={t.transportVolume}
              title={`${t.transportVolume} ${Math.round((timebase.muted ? 0 : timebase.volume) * 100)}%`}
              style={{
                background: overlay
                  ? `linear-gradient(to right, rgba(255,255,255,0.92) ${Math.round(
                      (timebase.muted ? 0 : timebase.volume) * 100,
                    )}%, rgba(255,255,255,0.22) ${Math.round(
                      (timebase.muted ? 0 : timebase.volume) * 100,
                    )}%)`
                  : `linear-gradient(to right, var(--color-brand-500) ${Math.round(
                      (timebase.muted ? 0 : timebase.volume) * 100,
                    )}%, var(--color-ink-700) ${Math.round(
                      (timebase.muted ? 0 : timebase.volume) * 100,
                    )}%)`,
              }}
              className="player-range m-0 block w-20"
            />
          </div>
        </div>

        {/* Timestamp clock + scene/chapter title pill */}
        <div
          className={
            overlay
              ? "flex h-11 items-center gap-2.5 rounded-full border border-white/15 bg-black/75 px-3.5 shadow-lg"
              : "flex items-center gap-2"
          }
        >
          <span
            ref={clockRef}
            className={`font-mono text-[13px] tabular-nums ${
              overlay ? "text-white" : "text-mist-200"
            }`}
          >
            00:00 / 00:00
          </span>

          {currentSceneTitle && (
            <span
              className={`hidden xl:inline-block max-w-[220px] truncate text-[13px] font-medium pl-2.5 border-l ${
                overlay ? "text-white/95 border-white/25" : "text-mist-400 border-ink-700"
              }`}
            >
              <InlineText text={currentSceneTitle} />
            </span>
          )}
        </div>
      </div>

      {/* Right controls pill: A→B Loop, Subtitles (CC), Speed, Shortcuts, Fullscreen */}
      <div className={`${pillGroupClass} gap-1 p-1`}>
        {/* A→B Loop */}
        <div
          className={`flex items-center gap-0.5 rounded-full px-0.5 ${
            overlay ? "" : "border border-ink-700/80 bg-ink-900/70 p-0.5"
          }`}
        >
          <button
            type="button"
            onClick={onToggleLoop}
            className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold transition-colors ${
              loop.enabled
                ? "bg-gold-400 text-black"
                : overlay
                  ? "text-white/95 hover:bg-white/15 hover:text-white"
                  : "text-mist-300 hover:bg-ink-800 hover:text-mist-100"
            }`}
            title={t.transportLoopTitle}
            aria-pressed={loop.enabled}
          >
            <Repeat className="h-3.5 w-3.5" /> A→B
          </button>
          {loop.b > loop.a && (
            <>
              <button
                type="button"
                onClick={() => onSetPoint("a")}
                className={`inline-flex h-7 items-center rounded-full px-1.5 font-mono text-[11px] ${
                  overlay ? "text-white/90 hover:bg-white/15" : "text-mist-200 hover:bg-ink-800"
                }`}
                title={t.transportMarkATitle}
              >
                A {formatClock(loop.a, false)}
              </button>
              <button
                type="button"
                onClick={() => onSetPoint("b")}
                className={`inline-flex h-7 items-center rounded-full px-1.5 font-mono text-[11px] ${
                  overlay ? "text-white/90 hover:bg-white/15" : "text-mist-200 hover:bg-ink-800"
                }`}
                title={t.transportMarkBTitle}
              >
                B {formatClock(loop.b, false)}
              </button>
              <button
                type="button"
                onClick={onClearLoop}
                className={`inline-flex h-7 items-center rounded-full px-1.5 text-[11px] ${
                  overlay
                    ? "text-white/70 hover:bg-white/15 hover:text-ember-400"
                    : "text-mist-400 hover:bg-ink-800 hover:text-ember-400"
                }`}
                title={t.transportClearLoopTitle}
              >
                {t.transportClearLoop}
              </button>
            </>
          )}
        </div>

        {onToggleSubtitles && (
          <button
            type="button"
            onClick={onToggleSubtitles}
            className={`relative ${iconBtnClass}`}
            title={showSubtitles ? t.transportSubtitlesOn : t.transportSubtitlesOff}
            aria-label={showSubtitles ? t.transportSubtitlesOn : t.transportSubtitlesOff}
            aria-pressed={showSubtitles}
          >
            <Captions
              className={`h-[18px] w-[18px] ${
                overlay
                  ? showSubtitles
                    ? "text-white"
                    : "text-white/55"
                  : showSubtitles
                    ? "text-brand-500"
                    : "text-mist-400"
              }`}
            />
            {showSubtitles ? (
              <span className="absolute bottom-1 left-1/2 h-[2px] w-3.5 -translate-x-1/2 rounded-full bg-sky-400" />
            ) : null}
          </button>
        )}

        {/* Speed selector popover */}
        <div
          ref={speedRef}
          className="relative flex items-center"
          title={`${t.transportSpeedTitle} (${timebase.rate}×)`}
        >
          <button
            type="button"
            onClick={() => setSpeedOpen((open) => !open)}
            aria-expanded={speedOpen}
            className={`flex h-9 items-center gap-1.5 rounded-full px-3 font-mono text-[13px] font-semibold transition-colors ${
              overlay
                ? "text-white/95 hover:bg-white/15 hover:text-white"
                : "border border-ink-700/80 bg-ink-900/70 text-mist-200 hover:bg-ink-800 hover:text-mist-50"
            }`}
            title={t.transportSpeedTitle}
          >
            <Gauge className={`h-4 w-4 ${overlay ? "text-white/80" : "text-mist-400"}`} />
            <span>{timebase.rate === 1 ? "1×" : `${timebase.rate}×`}</span>
          </button>

          {speedOpen ? (
            <div className="absolute bottom-full right-0 z-40 mb-2 min-w-[6.5rem] overflow-hidden rounded-xl border border-white/15 bg-black/92 py-1 shadow-2xl">
              {RATES.map((rate) => {
                const active = rate === timebase.rate;
                return (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => {
                      timebase.setRate(rate);
                      setSpeedOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 px-3 py-1.5 font-mono text-xs transition-colors hover:bg-white/15 ${
                      active ? "font-bold text-sky-400" : "text-white/85"
                    }`}
                  >
                    <span>{rate === 1 ? "1×" : `${rate}×`}</span>
                    {active ? <Check className="h-3.5 w-3.5 text-sky-400" /> : null}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>

        <button
          type="button"
          onClick={onToggleHelp}
          className={iconBtnClass}
          title={t.transportShortcutsTitle}
          aria-label={t.transportShortcuts}
        >
          <Keyboard className="h-[18px] w-[18px]" />
        </button>

        <button
          type="button"
          onClick={onFullscreen}
          className={iconBtnClass}
          title={isFullscreen ? t.transportExitFullscreenTitle : t.transportFullscreenTitle}
          aria-label={isFullscreen ? t.transportExitFullscreen : t.transportFullscreen}
        >
          {isFullscreen ? <Minimize className="h-[18px] w-[18px]" /> : <Maximize className="h-[18px] w-[18px]" />}
        </button>
      </div>
    </div>
  );
}
