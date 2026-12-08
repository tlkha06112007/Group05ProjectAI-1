import {
  LayoutGrid,
  Calculator,
  Atom,
  FlaskConical,
  Dna,
  Landmark,
  Code2,
  Languages,
  Globe,
  BookOpen,
  Sparkles,
  Compass,
  Lightbulb,
  TrendingUp,
  Music,
  Palette,
  Cpu,
  GraduationCap,
  Stethoscope,
  type LucideIcon,
} from "lucide-react";
import { courseMatchesTagFilters, normalizeVietnameseSearch } from "@/lib/format";

export interface TagColorConfig {
  id: string;
  label: string;
  labelEn: string;
  dotHex: string;
  badgeClass: string;
  activePillClass: string;
  accentClass: string;
  borderClass: string;
  bgSubtle: string;
}

export const AVAILABLE_TAG_COLORS: TagColorConfig[] = [
  {
    id: "sky",
    label: "Xanh lam",
    labelEn: "Sky Blue",
    dotHex: "#0284c7",
    badgeClass: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
    activePillClass: "bg-sky-600 text-white font-bold shadow-sm shadow-sky-500/25",
    accentClass: "text-sky-600 dark:text-sky-400",
    borderClass: "border-sky-500/40",
    bgSubtle: "bg-sky-500/10",
  },
  {
    id: "emerald",
    label: "Xanh lục",
    labelEn: "Emerald Green",
    dotHex: "#059669",
    badgeClass: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    activePillClass: "bg-emerald-600 text-white font-bold shadow-sm shadow-emerald-500/25",
    accentClass: "text-emerald-600 dark:text-emerald-400",
    borderClass: "border-emerald-500/40",
    bgSubtle: "bg-emerald-500/10",
  },
  {
    id: "amber",
    label: "Vàng hổ phách",
    labelEn: "Amber Gold",
    dotHex: "#d97706",
    badgeClass: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
    activePillClass: "bg-amber-600 text-white font-bold shadow-sm shadow-amber-500/25",
    accentClass: "text-amber-600 dark:text-amber-400",
    borderClass: "border-amber-500/40",
    bgSubtle: "bg-amber-500/10",
  },
  {
    id: "rose",
    label: "Đỏ hồng",
    labelEn: "Rose Red",
    dotHex: "#e11d48",
    badgeClass: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
    activePillClass: "bg-rose-600 text-white font-bold shadow-sm shadow-rose-500/25",
    accentClass: "text-rose-600 dark:text-rose-400",
    borderClass: "border-rose-500/40",
    bgSubtle: "bg-rose-500/10",
  },
  {
    id: "cyan",
    label: "Xanh lơ",
    labelEn: "Cyan",
    dotHex: "#0891b2",
    badgeClass: "border-cyan-500/30 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300",
    activePillClass: "bg-cyan-600 text-white font-bold shadow-sm shadow-cyan-500/25",
    accentClass: "text-cyan-600 dark:text-cyan-400",
    borderClass: "border-cyan-500/40",
    bgSubtle: "bg-cyan-500/10",
  },
  {
    id: "teal",
    label: "Xanh ngọc",
    labelEn: "Teal",
    dotHex: "#0d9488",
    badgeClass: "border-teal-500/30 bg-teal-500/10 text-teal-700 dark:text-teal-300",
    activePillClass: "bg-teal-600 text-white font-bold shadow-sm shadow-teal-500/25",
    accentClass: "text-teal-600 dark:text-teal-400",
    borderClass: "border-teal-500/40",
    bgSubtle: "bg-teal-500/10",
  },
  {
    id: "orange",
    label: "Cam năng động",
    labelEn: "Orange",
    dotHex: "#ea580c",
    badgeClass: "border-orange-500/30 bg-orange-500/10 text-orange-700 dark:text-orange-300",
    activePillClass: "bg-orange-600 text-white font-bold shadow-sm shadow-orange-500/25",
    accentClass: "text-orange-600 dark:text-orange-400",
    borderClass: "border-orange-500/40",
    bgSubtle: "bg-orange-500/10",
  },
  {
    id: "slate",
    label: "Ghi xám",
    labelEn: "Slate",
    dotHex: "#64748b",
    badgeClass: "border-slate-500/30 bg-slate-500/10 text-slate-700 dark:text-slate-300",
    activePillClass: "bg-slate-700 text-white font-bold shadow-sm shadow-slate-500/25",
    accentClass: "text-slate-600 dark:text-slate-400",
    borderClass: "border-slate-500/40",
    bgSubtle: "bg-slate-500/10",
  },
];

export function getTagColorConfig(colorId?: string): TagColorConfig {
  return AVAILABLE_TAG_COLORS.find((c) => c.id === colorId) || AVAILABLE_TAG_COLORS[0];
}

export interface SubjectTag {
  id: string;
  label: string;
  labelEn: string;
  query: string;
  iconName: string;
  color?: string;
  isCustom?: boolean;
}

export const DEFAULT_SUBJECT_TAGS: SubjectTag[] = [
  { id: "all", label: "Tất cả", labelEn: "All", query: "", iconName: "LayoutGrid", color: "sky" },
  { id: "math", label: "Toán học", labelEn: "Math", query: "Toán", iconName: "Calculator", color: "sky" },
  { id: "physics", label: "Vật lý", labelEn: "Physics", query: "Vật lý", iconName: "Atom", color: "amber" },
  { id: "chemistry", label: "Hóa học", labelEn: "Chemistry", query: "Hóa", iconName: "FlaskConical", color: "emerald" },
  { id: "biology", label: "Sinh học", labelEn: "Biology", query: "Sinh", iconName: "Dna", color: "teal" },
  { id: "history", label: "Lịch sử", labelEn: "History", query: "Lịch sử", iconName: "Landmark", color: "rose" },
  { id: "cs", label: "Tin học", labelEn: "Computer Science", query: "Tin học", iconName: "Code2", color: "cyan" },
  { id: "languages", label: "Tiếng Anh", labelEn: "English", query: "Tiếng Anh", iconName: "Languages", color: "orange" },
];

export const AVAILABLE_TAG_ICONS = [
  { name: "Calculator", label: "Toán học" },
  { name: "Atom", label: "Vật lý" },
  { name: "FlaskConical", label: "Hóa học" },
  { name: "Dna", label: "Sinh học" },
  { name: "Landmark", label: "Lịch sử" },
  { name: "Code2", label: "Tin học / Lập trình" },
  { name: "Languages", label: "Ngoại ngữ / Tiếng Anh" },
  { name: "Globe", label: "Địa lý" },
  { name: "BookOpen", label: "Văn học / Đọc hiểu" },
  { name: "Sparkles", label: "Kỹ năng / AI" },
  { name: "Compass", label: "Triết học / Định hướng" },
  { name: "Lightbulb", label: "Tư duy / Sáng tạo" },
  { name: "TrendingUp", label: "Kinh tế / Tài chính" },
  { name: "Music", label: "Âm nhạc" },
  { name: "Palette", label: "Mỹ thuật / Hội họa" },
  { name: "Cpu", label: "Công nghệ / Kỹ thuật" },
  { name: "GraduationCap", label: "Đại học / Khóa học chung" },
  { name: "Stethoscope", label: "Y tế / Sức khỏe" },
];

export const ICON_MAP: Record<string, LucideIcon> = {
  LayoutGrid,
  Calculator,
  Atom,
  FlaskConical,
  Dna,
  Landmark,
  Code2,
  Languages,
  Globe,
  BookOpen,
  Sparkles,
  Compass,
  Lightbulb,
  TrendingUp,
  Music,
  Palette,
  Cpu,
  GraduationCap,
  Stethoscope,
};

export function getTagIconComponent(iconName: string): LucideIcon {
  return ICON_MAP[iconName] || BookOpen;
}

const STORAGE_KEY = "edusgpt.subject_tags.v1";
const DISMISSED_TAGS_KEY = "edusgpt.dismissed_subject_tags.v1";
const UNTAGGED_PLACEHOLDERS = new Set(["chung", "general", "all", "tat ca"]);

function inferTagAppearance(label: string): { iconName: string; color: string } {
  const s = normalizeVietnameseSearch(label);
  if (s.includes("music") || s.includes("am nhac")) return { iconName: "Music", color: "rose" };
  if (s.includes("art") || s.includes("my thuat") || s.includes("hoi hoa")) return { iconName: "Palette", color: "orange" };
  if (s.includes("dia ly") || s.includes("geo")) return { iconName: "Globe", color: "emerald" };
  if (s.includes("kinh te") || s.includes("econ") || s.includes("finance")) return { iconName: "TrendingUp", color: "teal" };
  if (s.includes("triet") || s.includes("philo")) return { iconName: "Compass", color: "amber" };
  if (s.includes("ai") || s.includes("ky nang")) return { iconName: "Sparkles", color: "cyan" };
  if (s.includes("y te") || s.includes("suc khoe") || s.includes("med")) return { iconName: "Stethoscope", color: "rose" };
  if (s.includes("cong nghe") || s.includes("tech")) return { iconName: "Cpu", color: "cyan" };
  return { iconName: "BookOpen", color: "sky" };
}

/**
 * Ensures any custom tags assigned to courses exist in the Library filter bar
 * (unless explicitly dismissed by the user in Manage Tags), ignoring generic
 * placeholders like "Chung" / "General".
 */
export function mergeCourseTagsIntoSubjectTags(
  existingTags: SubjectTag[],
  courseTagNames: string[],
  dismissedKeys: Set<string> = new Set(),
): { nextTags: SubjectTag[]; added: SubjectTag[] } {
  let next = [...existingTags];
  const added: SubjectTag[] = [];

  for (const rawName of courseTagNames) {
    const clean = rawName.trim().slice(0, 80);
    if (!clean) continue;
    const norm = normalizeVietnameseSearch(clean);
    if (!norm || UNTAGGED_PLACEHOLDERS.has(norm) || dismissedKeys.has(norm)) continue;

    const filterable = next.filter((t) => t.id !== "all");
    const allKnownTerms = filterable
      .flatMap((t) => [t.label, t.labelEn, t.query])
      .filter(Boolean);

    const alreadyCovered = filterable.some((tag) =>
      courseMatchesTagFilters(
        [clean],
        [{ id: tag.id, terms: [tag.label, tag.labelEn, tag.query], isCustom: tag.isCustom }],
        allKnownTerms,
      ),
    );
    if (alreadyCovered) continue;

    const appearance = inferTagAppearance(clean);
    const slug = norm.replace(/[^a-z0-9]+/g, "") || "tag";
    let candidateId = `custom_${slug}`;
    let suffix = 1;
    while (next.some((tag) => tag.id === candidateId)) {
      candidateId = `custom_${slug}_${suffix++}`;
    }
    const created: SubjectTag = {
      id: candidateId,
      label: clean,
      labelEn: clean,
      query: clean,
      iconName: appearance.iconName,
      color: appearance.color,
      isCustom: true,
    };
    next = [...next, created];
    added.push(created);
  }

  return { nextTags: next, added };
}

export function loadDismissedTagKeys(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = localStorage.getItem(DISMISSED_TAGS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((item): item is string => typeof item === "string" && item.length > 0));
    }
  } catch {
    // ignore
  }
  return new Set();
}

export function saveDismissedTagKeys(keys: Set<string>): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(DISMISSED_TAGS_KEY, JSON.stringify([...keys]));
  } catch {
    // ignore
  }
}

export function loadSavedSubjectTags(): SubjectTag[] {
  if (typeof window === "undefined") return DEFAULT_SUBJECT_TAGS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SUBJECT_TAGS;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      // Ensure each tag has a valid color fallback and repair 1-char broken queries
      const enriched = parsed.map((t: SubjectTag) => {
        const repairedQuery =
          t.isCustom && t.query && t.query.trim().length === 1 && t.label.trim().length > 1
            ? t.label.trim()
            : t.query;
        const def = DEFAULT_SUBJECT_TAGS.find((d) => d.id === t.id);
        return {
          ...t,
          query: repairedQuery,
          color: t.color || def?.color || "sky",
        };
      });
      // Ensure "all" is always the first tag
      const hasAll = enriched.some((t: SubjectTag) => t.id === "all");
      if (!hasAll) {
        return [DEFAULT_SUBJECT_TAGS[0], ...enriched];
      }
      return enriched;
    }
  } catch {
    // Fall back to defaults
  }
  return DEFAULT_SUBJECT_TAGS;
}

export function saveSubjectTags(tags: SubjectTag[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tags));
  } catch {
    // quota or privacy block
  }
}

export function resetSubjectTagsToDefault(): SubjectTag[] {
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(DISMISSED_TAGS_KEY);
    } catch {
      // ignore
    }
  }
  return DEFAULT_SUBJECT_TAGS;
}
