/**
 * The voice catalogue, as plain data.
 *
 * It used to live inside the server-only speech module, but the classroom and
 * the studio both need to know which voice suits a lesson — a Vietnamese voice
 * reading an English script is the kind of thing a teacher notices
 * immediately — and a client component cannot import a server module. So the
 * list lives here, and the speech module imports it.
 *
 * Ids are Microsoft Edge neural voice names, optionally with a `#suffix`
 * carrying the prosody ("...#cham" reads slow).
 */

import { detectLessonLanguage, type LessonLanguage } from "./lesson-languages";

export interface VoiceEntry {
  id: string;
  label: string;
  language: "vi" | "en";
  prosody?: { rate?: "slow"; pitch?: "high" | "low" };
}

export const VI_VOICES: readonly VoiceEntry[] = [
  { id: "vi-VN-HoaiMyNeural", label: "Hoài My (nữ)", language: "vi" },
  { id: "vi-VN-HoaiMyNeural#cham", label: "Hoài My chậm (nữ)", language: "vi", prosody: { rate: "slow" } },
  { id: "vi-VN-HoaiMyNeural#cao", label: "Hoài My cao (nữ)", language: "vi", prosody: { pitch: "high" } },
  { id: "vi-VN-NamMinhNeural", label: "Nam Minh (nam)", language: "vi" },
  { id: "vi-VN-NamMinhNeural#tram", label: "Nam Minh trầm (nam)", language: "vi", prosody: { pitch: "low" } },
  { id: "vi-VN-NamMinhNeural#cham", label: "Nam Minh chậm (nam)", language: "vi", prosody: { rate: "slow" } },
];

export const EN_VOICES: readonly VoiceEntry[] = [
  { id: "en-US-AriaNeural", label: "Aria (female)", language: "en" },
  { id: "en-US-AriaNeural#slow", label: "Aria slow (female)", language: "en", prosody: { rate: "slow" } },
  { id: "en-US-GuyNeural", label: "Guy (male)", language: "en" },
  { id: "en-US-GuyNeural#slow", label: "Guy slow (male)", language: "en", prosody: { rate: "slow" } },
  { id: "en-GB-SoniaNeural", label: "Sonia, UK (female)", language: "en" },
  { id: "en-US-ChristopherNeural", label: "Christopher (male)", language: "en" },
];

/** Every voice the picker offers, Vietnamese first. */
export const VOICES: readonly VoiceEntry[] = [...VI_VOICES, ...EN_VOICES];

export type LessonVoiceId = string;

export const DEFAULT_VOICE: LessonVoiceId = "vi-VN-HoaiMyNeural";

/**
 * The three engines that read a lesson on this machine, each named by a prefix
 * on the voice id.
 *
 * A local voice id is written `provider:target` — `piper:vi_VN-vais1000-medium`,
 * `vieneu:nano:Hải Đăng` — so a saved lesson remembers not just which
 * voice but which program has to speak it. The catalogue above is a fixed list;
 * this half is discovered at runtime, because which of these voices exist depends
 * on what the teacher has installed (`src/lib/server/local-voices.ts`).
 */
export const LOCAL_PROVIDERS = ["piper", "vieneu"] as const;

export type LocalProvider = (typeof LOCAL_PROVIDERS)[number];

export function localProviderOf(value: unknown): LocalProvider | null {
  if (typeof value !== "string") return null;
  const head = value.split(":", 1)[0];
  return (LOCAL_PROVIDERS as readonly string[]).includes(head) ? (head as LocalProvider) : null;
}

export function isLocalVoiceId(value: unknown): value is LessonVoiceId {
  return typeof value === "string" && localProviderOf(value) !== null && value.includes(":");
}

export function isVoiceId(value: unknown): value is LessonVoiceId {
  if (typeof value !== "string") return false;
  // A local id is only as real as the install behind it, and that install lives
  // on the server; the client asks `/api/tts` for the list rather than guessing.
  return VOICES.some((v) => v.id === value) || isLocalVoiceId(value);
}

export function voiceLanguageOf(value: unknown): "vi" | "en" | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const entry = VOICES.find((v) => v.id === value);
  if (entry) return entry.language;
  const provider = localProviderOf(value);
  if (provider === "vieneu") return "vi";
  if (provider === "piper") {
    const modelId = value.slice("piper:".length).toLowerCase();
    return modelId.startsWith("en") ? "en" : "vi";
  }
  const head = value.split(/[-_]/)[0]?.toLowerCase();
  if (head === "vi") return "vi";
  if (head === "en") return "en";
  return null;
}

export function voiceMatchesLanguage(value: unknown, language: string): boolean {
  const voiceLang = voiceLanguageOf(value);
  if (!voiceLang) return false;
  const primary = language.split(/[-_]/)[0]?.toLowerCase() || "en";
  return primary === "vi" ? voiceLang === "vi" : voiceLang === "en";
}

export function isVietnameseVoice(value: unknown): boolean {
  return voiceLanguageOf(value) === "vi";
}

/** The Edge name plus the prosody the service needs. */
export function resolveVoice(voice: LessonVoiceId): {
  name: string;
  prosody?: VoiceEntry["prosody"];
} {
  const entry = VOICES.find((v) => v.id === voice);
  return {
    name: voice.split("#")[0] ?? voice,
    ...(entry?.prosody ? { prosody: entry.prosody } : {}),
  };
}

/**
 * A sensible voice for a language, without pretending to cover the whole
 * catalogue: English and Vietnamese have real voices, and every other language
 * falls back to the English pair, which reads them far better than the
 * Vietnamese one would.
 */
export function voiceForLanguage(language: string): LessonVoiceId {
  switch (language) {
    case "vi":
      return "vi-VN-HoaiMyNeural";
    case "en":
    default:
      return "en-US-AriaNeural";
  }
}

/**
 * The voice to actually read a piece of text with.
 *
 * The teacher's choice wins when it matches the target language; when it does
 * not — e.g. a Vietnamese voice saved from an earlier lesson meeting an English
 * script, or vice versa — the language decides so a voice never misreads a
 * script in the wrong accent or number system.
 */
export function pickVoice(
  preferred: unknown,
  text: string,
  explicitLanguage?: string,
): LessonVoiceId {
  const language = explicitLanguage?.trim() || detectLessonLanguage(text);
  if (isVoiceId(preferred) && voiceMatchesLanguage(preferred, language)) {
    return preferred;
  }
  return voiceForLanguage(language);
}

/** For the settings screen: the voices a language can use. */
export function voicesForLanguage(
  language: string,
): readonly VoiceEntry[] {
  return language === "vi" ? VI_VOICES : EN_VOICES;
}

export type { LessonLanguage };