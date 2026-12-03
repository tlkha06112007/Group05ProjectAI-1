"use client";

import { useState, useEffect } from "react";
import {
  Tag,
  Check,
  X,
  LoaderCircle,
  Plus,
  Sparkles,
} from "lucide-react";
import { type SubjectTag, getTagIconComponent, getTagColorConfig } from "@/lib/library/subject-tags";
import { courseMatchesTagFilters, normalizeCourseTags, normalizeVietnameseSearch } from "@/lib/format";

export interface CourseTagEditTarget {
  id: string;
  title: string;
  subject: string;
  tags?: string[];
  grade?: string;
}

interface EditCourseTagModalProps {
  course: CourseTagEditTarget | null;
  isOpen: boolean;
  onClose: () => void;
  availableTags: SubjectTag[];
  onCourseUpdated: (updated: { id: string; subject: string; tags: string[]; grade?: string }) => void;
  lang: "vi" | "en";
}

function tagMatchesPreset(assignedTag: string, preset: SubjectTag, allKnownTerms: string[]): boolean {
  return courseMatchesTagFilters(
    [assignedTag],
    [{ id: preset.id, terms: [preset.label, preset.labelEn, preset.query], isCustom: preset.isCustom }],
    allKnownTerms,
  );
}

export function EditCourseTagModal({
  course,
  isOpen,
  onClose,
  availableTags,
  onCourseUpdated,
  lang,
}: EditCourseTagModalProps) {
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [customSubject, setCustomSubject] = useState("");
  const [grade, setGrade] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sync state when course changes
  useEffect(() => {
    if (course) {
      setSelectedTags(normalizeCourseTags(course.tags, course.subject));
      setCustomSubject("");
      setGrade(course.grade || "");
      setError(null);
    }
  }, [course]);

  if (!isOpen || !course) return null;

  // Filter out "all"
  const selectableTags = availableTags.filter((t) => t.id !== "all");
  const allKnownTerms = selectableTags.flatMap((t) => [t.label, t.labelEn, t.query]).filter(Boolean);

  const pendingCustom = customSubject.trim();
  const effectiveTags = normalizeCourseTags(
    pendingCustom ? [...selectedTags, pendingCustom] : selectedTags,
  );

  const handleTogglePreset = (tag: SubjectTag) => {
    setError(null);
    setSelectedTags((prev) => {
      const hasMatch = prev.some((item) => tagMatchesPreset(item, tag, allKnownTerms));
      if (hasMatch) {
        return prev.filter((item) => !tagMatchesPreset(item, tag, allKnownTerms));
      }
      return normalizeCourseTags([...prev, tag.label]);
    });
  };

  const handleAddCustomTag = () => {
    const clean = customSubject.trim();
    if (!clean) return;
    setSelectedTags((prev) => normalizeCourseTags([...prev, clean]));
    setCustomSubject("");
    setError(null);
  };

  const handleRemoveTag = (tagToRemove: string) => {
    const key = normalizeVietnameseSearch(tagToRemove);
    setSelectedTags((prev) => prev.filter((item) => normalizeVietnameseSearch(item) !== key));
  };

  const handleSave = async () => {
    if (effectiveTags.length === 0) {
      setError(lang === "vi" ? "Vui lòng chọn hoặc nhập ít nhất 1 thẻ môn học." : "Please select or enter at least one subject tag.");
      return;
    }

    setSaving(true);
    setError(null);

    const primarySubject = effectiveTags[0];

    try {
      const res = await fetch("/api/courses", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: course.id,
          subject: primarySubject,
          tags: effectiveTags,
          grade: grade.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Không thể cập nhật thẻ bài giảng.");
      }

      onCourseUpdated({
        id: course.id,
        subject: primarySubject,
        tags: effectiveTags,
        grade: grade.trim() || undefined,
      });

      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Đã có lỗi xảy ra khi lưu.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fade-in">
      <div
        className="relative w-full max-w-lg rounded-2xl border border-ink-700 bg-ink-950 p-6 shadow-2xl space-y-5"
        role="dialog"
        aria-modal="true"
      >
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-3 border-b border-ink-800 pb-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-brand-500/30 bg-brand-500/10 text-brand-400">
              <Tag className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-mist-50">
                {lang === "vi" ? "Chỉnh sửa thẻ môn học bài giảng" : "Edit Lesson Subject Tags"}
              </h2>
              <p className="text-xs text-mist-400">
                {lang === "vi"
                  ? "Có thể chọn một hoặc nhiều thẻ lọc cho bài giảng này"
                  : "Assign one or multiple filter tags to this lesson"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-mist-400 hover:bg-ink-800 hover:text-mist-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Course Info Preview */}
        <div className="rounded-xl border border-ink-800 bg-ink-900/60 p-3.5 space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-mist-400">
            {lang === "vi" ? "Bài giảng đang chọn" : "Target Lesson"}
          </div>
          <div className="text-sm font-bold text-mist-100 line-clamp-1">
            {course.title}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-mist-300">
            <span className="mr-1">{lang === "vi" ? "Thẻ đang gắn:" : "Assigned tags:"}</span>
            {selectedTags.length > 0 ? (
              selectedTags.map((tagLabel) => (
                <span
                  key={tagLabel}
                  className="inline-flex items-center gap-1 rounded-md border border-brand-500/40 bg-brand-500/15 px-2 py-0.5 font-semibold text-brand-300"
                >
                  <span>{tagLabel}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveTag(tagLabel)}
                    className="rounded hover:bg-brand-500/30 p-0.5 text-brand-200"
                    title={lang === "vi" ? `Gỡ thẻ "${tagLabel}"` : `Remove tag "${tagLabel}"`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))
            ) : (
              <span className="rounded-md border border-ink-700 bg-ink-850 px-2 py-0.5 text-mist-400">
                {lang === "vi" ? "Chưa chọn thẻ" : "None selected"}
              </span>
            )}
            {course.grade ? (
              <span className="text-mist-400 ml-1">· {lang === "vi" ? `Khối ${course.grade}` : `Grade ${course.grade}`}</span>
            ) : null}
          </div>
        </div>

        {/* Quick Select Presets (Multi-select) */}
        <div className="space-y-2">
          <label className="text-xs font-semibold text-mist-200 flex items-center justify-between">
            <span>{lang === "vi" ? "Chọn nhanh từ danh sách thẻ:" : "Choose from existing tags:"}</span>
            <span className="text-[11px] font-normal text-mist-400">
              {lang === "vi" ? "Bấm để bật/tắt nhiều thẻ" : "Click to toggle multiple"}
            </span>
          </label>
          <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto p-1.5 border border-ink-850 rounded-xl bg-ink-900/40">
            {selectableTags.map((tag) => {
              const TagIcon = getTagIconComponent(tag.iconName);
              const colorCfg = getTagColorConfig(tag.color);
              const isSelected = selectedTags.some((item) =>
                tagMatchesPreset(item, tag, allKnownTerms),
              );

              return (
                <button
                  key={tag.id}
                  type="button"
                  onClick={() => handleTogglePreset(tag)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
                    isSelected
                      ? `${colorCfg.activePillClass}`
                      : "border border-ink-800 bg-ink-900/80 text-mist-300 hover:border-ink-700 hover:bg-ink-850 hover:text-mist-100"
                  }`}
                >
                  <TagIcon
                    className={`h-3.5 w-3.5 shrink-0 transition-colors ${
                      isSelected ? "text-white" : colorCfg.accentClass
                    }`}
                  />
                  <span>{lang === "vi" ? tag.label : tag.labelEn || tag.label}</span>
                  {isSelected ? <Check className="h-3.5 w-3.5 text-white ml-0.5" /> : null}
                </button>
              );
            })}
          </div>
        </div>

        {/* Or enter custom subject */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-mist-200">
            {lang === "vi" ? "Hoặc thêm thẻ mới riêng cho bài:" : "Or add a custom tag:"}
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={customSubject}
              onChange={(e) => {
                setCustomSubject(e.target.value);
                setError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddCustomTag();
                }
              }}
              placeholder={lang === "vi" ? "Ví dụ: Địa lý, Triết học, Kinh tế..." : "e.g. Geography, Philosophy, Economics..."}
              className="flex-1 rounded-xl border border-ink-800 bg-ink-900 px-3.5 py-2 text-xs sm:text-sm text-mist-100 placeholder:text-mist-500 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
            />
            <button
              type="button"
              onClick={handleAddCustomTag}
              disabled={!customSubject.trim()}
              className="btn-ghost px-3 py-2 text-xs font-semibold shrink-0 disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{lang === "vi" ? "Thêm" : "Add"}</span>
            </button>
          </div>
          {pendingCustom ? (
            <p className="text-[11px] text-amber-500 flex items-center gap-1">
              <Sparkles className="h-3 w-3" />
              {lang === "vi"
                ? `Sẽ thêm thẻ "${pendingCustom}" khi lưu`
                : `Will also add tag "${pendingCustom}" on save`}
            </p>
          ) : null}
        </div>

        {/* Optional Grade */}
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-mist-200">
            {lang === "vi" ? "Khối lớp / Trình độ (tùy chọn):" : "Grade / Level (optional):"}
          </label>
          <input
            type="text"
            value={grade}
            onChange={(e) => setGrade(e.target.value)}
            placeholder={lang === "vi" ? "Ví dụ: 10, 11, 12, Đại học..." : "e.g. 10, 11, 12, University..."}
            className="w-full rounded-xl border border-ink-800 bg-ink-900 px-3.5 py-2.5 text-xs sm:text-sm text-mist-100 placeholder:text-mist-500 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
          />
        </div>

        {/* Error message */}
        {error ? (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-400">
            {error}
          </div>
        ) : null}

        {/* Actions Footer */}
        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-ink-800">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="btn-ghost text-xs px-4 py-2"
          >
            {lang === "vi" ? "Hủy" : "Cancel"}
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={saving || effectiveTags.length === 0}
            className="btn-primary text-xs px-5 py-2 font-bold inline-flex items-center gap-1.5"
          >
            {saving ? (
              <>
                <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                <span>{lang === "vi" ? "Đang lưu..." : "Saving..."}</span>
              </>
            ) : (
              <>
                <Check className="h-3.5 w-3.5" />
                <span>{lang === "vi" ? "Lưu thay đổi" : "Save Changes"}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
