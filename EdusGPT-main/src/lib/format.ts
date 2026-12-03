/** Timecode helpers — one place, so the scrubber and the player agree. */

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** `01:23.4` for humans, `00:01:23.13` when frame stepping matters. */
export function formatClock(seconds: number, withFrames = false, fps = 30): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const totalSeconds = Math.floor(safe);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const tenths = Math.floor((safe - totalSeconds) * 10);

  if (withFrames) {
    const frames = Math.floor((safe - totalSeconds) * fps);
    const base = `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    return `${base}.${String(frames).padStart(2, "0")}`;
  }

  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${tenths}`;
}

/**
 * "3 minutes ago", in the language on screen.
 *
 * Vietnamese counts the way it likes to and English does not need the
 * distinction, so each language gets its own sentences rather than one set of
 * fragments stitched together. Defaults to English — the primary language.
 */
export function formatRelativeTime(
  iso: string | null | undefined,
  lang: "en" | "vi" = "en",
): string {
  const vi = lang === "vi";
  if (!iso) return vi ? "chưa có" : "never";
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return vi ? "chưa có" : "never";
  const diffSeconds = Math.round((Date.now() - then) / 1000);
  if (diffSeconds < 5) return vi ? "vừa xong" : "just now";
  const seconds = vi ? `${diffSeconds} giây trước` : `${diffSeconds}s ago`;
  if (diffSeconds < 60) return seconds;
  const minutes = Math.round(diffSeconds / 60);
  if (minutes < 60) return vi ? `${minutes} phút trước` : `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return vi ? `${hours} giờ trước` : `${hours}h ago`;
  const days = Math.round(hours / 24);
  return vi ? `${days} ngày trước` : `${days}d ago`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "—";
  const units = ["B", "KB", "MB", "GB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** index;
  return `${value.toFixed(value >= 10 || index === 0 ? 0 : 1)} ${units[index]}`;
}

export function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

/**
 * Normalizes Vietnamese text for accent-insensitive search:
 * "Mạng máy tính" -> "mang may tinh"
 */
export function normalizeVietnameseSearch(str: string): string {
  if (!str) return "";
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .trim();
}

export interface TagFilterSpec {
  id: string;
  terms: string[];
  isCustom?: boolean;
}

/** Canonicalize Vietnamese subject variants for comparison ("Vật lí" === "Vật lý"). */
function normalizeTagKey(str: string): string {
  return normalizeVietnameseSearch(str)
    .replace(/\s+/g, " ")
    .replace(/\bli\b/g, "ly");
}

/**
 * Deduplicates and cleans a course's tag list while keeping readable casing.
 * Falls back to `[fallbackSubject]` for legacy courses that only stored `subject`.
 */
export function normalizeCourseTags(
  tags: unknown,
  fallbackSubject?: string,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];

  const pushTag = (raw: unknown) => {
    if (typeof raw !== "string") return;
    const clean = raw.trim().slice(0, 80);
    if (!clean) return;
    const key = normalizeTagKey(clean);
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push(clean);
  };

  if (Array.isArray(tags)) {
    for (const item of tags) {
      pushTag(item);
      if (out.length >= 12) break;
    }
  }
  if (out.length === 0 && fallbackSubject) {
    pushTag(fallbackSubject);
  }
  return out;
}

/**
 * Matches a single course tag string against a filter pill spec.
 * - Matches ONLY against the course's assigned tags (never its title).
 * - Custom tags require an exact match against one of their terms.
 * - Built-in tags match exact terms and legacy prefixes like "Toán 12" when the
 *   course tag does not exact-match another known filter tag.
 */
function courseTagMatchesFilter(
  courseTag: string,
  filter: TagFilterSpec,
  allKnownExactKeys: Set<string>,
): boolean {
  const courseKey = normalizeTagKey(courseTag);
  if (!courseKey) return false;

  const termKeys = filter.terms
    .map((t) => normalizeTagKey(t))
    .filter(Boolean);

  if (termKeys.some((term) => courseKey === term)) {
    return true;
  }

  if (filter.isCustom || allKnownExactKeys.has(courseKey)) {
    return false;
  }

  // Legacy AI-generated subjects like "Toán 12" or "Vật lý đại cương"
  return termKeys.some((term) => term.length >= 2 && courseKey.startsWith(`${term} `));
}

/**
 * Returns true if a course's assigned tags match EVERY active filter pill (AND logic).
 */
export function courseMatchesTagFilters(
  courseTags: string[],
  filters: TagFilterSpec[],
  allKnownTerms: string[] = [],
): boolean {
  if (filters.length === 0) return true;
  const knownKeys = new Set(
    allKnownTerms.map((t) => normalizeTagKey(t)).filter(Boolean),
  );
  return filters.every((filter) =>
    courseTags.some((tag) => courseTagMatchesFilter(tag, filter, knownKeys)),
  );
}

const NO_IMAGE_VI_PATTERN =
  /(?:^|[\s,;.(])(?:khong|ko|k|dung|bo|xoa|tat|huy|tranh|cam|loai\s+bo)\s+(?:can\s+|muon\s+|dung\s+|tao\s+|ve\s+|chen\s+|them\s+|lay\s+|co\s+|hien\s+|de\s+)?(?:het\s+|tat\s+ca\s+|bat\s+ky\s+)?(?:phan\s+)?(?:hinh\s+anh|hinh|anh)(?:\s+minh\s+hoa)?\b|\b(?:chi\s+dung\s+chu|chi\s+chu|chi\s+text|thuan\s+chu)\b/;

const NO_IMAGE_EN_PATTERN =
  /\b(?:no|without|remove|delete|drop|skip|omit|disable|exclude|avoid)\s+(?:any\s+|all\s+)?(?:images?|pictures?|illustrations?|photos?)\b|\b(?:do\s+not|don'?t)\s+(?:use|include|generate|add|draw|show)\s+(?:any\s+)?(?:images?|pictures?|illustrations?|photos?)\b|\btext[- ]only\b/;

/**
 * Returns true if the teacher's extra notes explicitly ask to remove or omit
 * slide illustrations (so notes override the Advanced "useImages" toggle).
 */
export function notesRequestNoImages(notes?: string | null): boolean {
  if (!notes || typeof notes !== "string") return false;
  const normalized = normalizeVietnameseSearch(notes);
  if (!normalized) return false;
  return NO_IMAGE_VI_PATTERN.test(normalized) || NO_IMAGE_EN_PATTERN.test(normalized);
}
