"use client";

import { useCallback, useMemo, useRef, useState, type DragEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Check,
  Clock,
  Edit3,
  Folder,
  FolderOpen,
  FolderPlus,
  HelpCircle,
  Layers,
  LoaderCircle,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import {
  FOLDER_COLORS,
  MAX_FOLDER_LESSONS,
  type FolderColor,
  type LessonFolder,
} from "@/lib/lesson/folder-types";
import type { QuizSet } from "@/lib/lesson/types";
import { formatClock, normalizeVietnameseSearch } from "@/lib/format";
import { GeneratingModal } from "@/components/player/GeneratingModal";
import { readStoredLang, useCopy, useLang } from "@/i18n/provider";

export interface FolderCourseSummary {
  id: string;
  title: string;
  subject: string;
  grade?: string;
  sceneCount: number;
  duration: number;
  source?: string;
}

interface FolderSectionProps {
  folders: LessonFolder[];
  allCourses: FolderCourseSummary[];
  onFoldersChange: (next: LessonFolder[]) => void;
  /** External request from a course card's menu to add that course to a folder. */
  pickingFolderForCourse: FolderCourseSummary | null;
  onCloseCoursePicker: () => void;
}

const COLOR_STYLES: Record<
  FolderColor,
  { badge: string; border: string; icon: string; dot: string }
> = {
  brand: {
    badge: "border-brand-500/40 bg-brand-500/15 text-brand-300",
    border: "border-brand-500/50 bg-brand-500/10",
    icon: "text-brand-400",
    dot: "bg-brand-500",
  },
  gold: {
    badge: "border-gold-500/40 bg-gold-500/15 text-gold-300",
    border: "border-gold-500/50 bg-gold-500/10",
    icon: "text-gold-400",
    dot: "bg-gold-500",
  },
  emerald: {
    badge: "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    border: "border-emerald-500/50 bg-emerald-500/10",
    icon: "text-emerald-600 dark:text-emerald-400",
    dot: "bg-emerald-500",
  },
  sky: {
    badge: "border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-300",
    border: "border-sky-500/50 bg-sky-500/10",
    icon: "text-sky-600 dark:text-sky-400",
    dot: "bg-sky-500",
  },
  amber: {
    badge: "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300",
    border: "border-amber-500/50 bg-amber-500/10",
    icon: "text-amber-600 dark:text-amber-400",
    dot: "bg-amber-500",
  },
  ember: {
    badge: "border-ember-500/40 bg-ember-500/15 text-ember-400",
    border: "border-ember-500/50 bg-ember-500/10",
    icon: "text-ember-400",
    dot: "bg-ember-500",
  },
};

const QUIZ_COUNTS = [10, 20, 30, 50] as const;
const CARD_COUNTS = [10, 15, 20, 25] as const;

const COPY = {
  en: {
    sectionTitle: "Study Folders",
    sectionHint: "Group up to {max} lessons together to generate one combined Quiz & Flashcards deck. Drag lessons onto a folder or click +.",
    newFolderBtn: "New Folder",
    emptyFolders: "No folders yet — create one to combine up to {max} lessons into a unified Quiz & Flashcards set.",
    lessonsCapacity: "{count}/{max} lessons",
    fullBadge: "Full",
    quizSetsCount: "{n} quiz",
    cardsCount: "{n} cards",
    dropHereHint: "Drop lesson here",
    addLessonBtn: "Add lesson",
    renameBtn: "Rename",
    deleteBtn: "Delete",
    closeFolderBtn: "Close",
    noLessonsInFolder: "This folder is empty. Add up to {max} lessons or drag lesson cards here.",
    removeFromFolder: "Remove from folder",
    folderQuizTitle: "Combined Folder Quiz",
    folderQuizDesc: "Generate multiple-choice questions ordered from lesson 1 to lesson {n}.",
    quizCountLabel: "Questions",
    createQuizBtn: "Generate Quiz",
    creatingQuizBtn: "Generating Quiz…",
    openQuizBtn: "Open Quiz ({n} sets)",
    folderFcTitle: "Combined Folder Flashcards",
    folderFcDesc: "Generate a single two-sided flashcard deck covering all lessons in this folder.",
    fcCountLabel: "Cards",
    createFcBtn: "Generate Flashcards",
    creatingFcBtn: "Generating Flashcards…",
    openFcBtn: "Open Flashcards ({n})",
    needLessonHint: "Add at least 1 lesson to generate a Quiz or Flashcards.",
    modalCreateTitle: "Create Study Folder",
    modalEditTitle: "Edit Folder",
    nameLabel: "Folder name",
    namePlaceholder: "e.g. Midterm Review · OOP",
    colorLabel: "Accent color",
    saveBtn: "Save",
    createBtn: "Create",
    cancelBtn: "Cancel",
    deleteConfirmTitle: "Delete folder \"{name}\"?",
    deleteConfirmDesc: "Only the folder and its folder-level Quiz/Flashcards will be removed. Individual lessons stay safe in your Library.",
    addLessonsModalTitle: "Add lessons to \"{name}\"",
    searchPlaceholder: "Search lessons…",
    alreadyAdded: "Added",
    folderFullNotice: "Folder reached the maximum of {max} lessons.",
    pickFolderTitle: "Add \"{title}\" to a folder",
    pickFolderEmpty: "No folders yet. Create one first.",
    createFolderFailed: "Could not save folder.",
    generateFailed: "Generation failed.",
  },
  vi: {
    sectionTitle: "Thư mục ôn tập",
    sectionHint: "Gom tối đa {max} bài học vào một thư mục để tạo chung một bộ Quiz & Flashcards. Kéo bài học thả vào thư mục hoặc bấm +.",
    newFolderBtn: "Tạo Folder",
    emptyFolders: "Chưa có thư mục nào — tạo một folder để gom tối đa {max} bài thành một bộ Quiz & Flashcards tổng hợp.",
    lessonsCapacity: "{count}/{max} bài",
    fullBadge: "Đã Đầy",
    quizSetsCount: "{n} quiz",
    cardsCount: "{n} thẻ",
    dropHereHint: "Thả bài vào đây",
    addLessonBtn: "Thêm bài",
    renameBtn: "Đổi tên",
    deleteBtn: "Xóa",
    closeFolderBtn: "Đóng",
    noLessonsInFolder: "Thư mục đang trống. Bấm Thêm bài hoặc kéo thả thẻ bài học từ bên dưới vào đây (tối đa {max} bài).",
    removeFromFolder: "Gỡ khỏi thư mục",
    folderQuizTitle: "Quiz tổng hợp thư mục",
    folderQuizDesc: "Sinh bộ câu hỏi trắc nghiệm theo thứ tự từ bài 1 đến bài {n}.",
    quizCountLabel: "Số câu",
    createQuizBtn: "Tạo Quiz tổng hợp",
    creatingQuizBtn: "Đang tạo Quiz…",
    openQuizBtn: "Mở Quiz ({n} bộ)",
    folderFcTitle: "Flashcards tổng hợp thư mục",
    folderFcDesc: "Sinh một bộ thẻ ghi nhớ hai mặt bao quát toàn bộ các bài trong thư mục.",
    fcCountLabel: "Số thẻ",
    createFcBtn: "Tạo Flashcards",
    creatingFcBtn: "Đang tạo thẻ…",
    openFcBtn: "Mở Flashcards ({n})",
    needLessonHint: "Hãy thêm ít nhất 1 bài học vào thư mục để tạo Quiz hoặc Flashcards.",
    modalCreateTitle: "Tạo thư mục mới",
    modalEditTitle: "Chỉnh sửa thư mục",
    nameLabel: "Tên thư mục",
    namePlaceholder: "Ví dụ: Ôn thi giữa kỳ · OOP",
    colorLabel: "Màu nhận diện",
    saveBtn: "Lưu",
    createBtn: "Tạo",
    cancelBtn: "Hủy",
    deleteConfirmTitle: "Xóa thư mục \"{name}\"?",
    deleteConfirmDesc: "Chỉ xóa thư mục và bộ Quiz/Flashcards tổng hợp của thư mục. Các bài học gốc trong Thư viện vẫn giữ nguyên.",
    addLessonsModalTitle: "Thêm bài học vào \"{name}\"",
    searchPlaceholder: "Tìm bài giảng…",
    alreadyAdded: "Đã có",
    folderFullNotice: "Thư mục đã đạt tối đa {max} bài học.",
    pickFolderTitle: "Thêm \"{title}\" vào thư mục",
    pickFolderEmpty: "Chưa có thư mục nào. Hãy tạo một thư mục trước.",
    createFolderFailed: "Không thể lưu thư mục.",
    generateFailed: "Không thể tạo nội dung.",
  },
};

export function FolderSection({
  folders,
  allCourses,
  onFoldersChange,
  pickingFolderForCourse,
  onCloseCoursePicker,
}: FolderSectionProps) {
  const t = useCopy(COPY);
  const lang = useLang();
  const router = useRouter();

  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [dragOverFolderId, setDragOverFolderId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Create / Rename modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<LessonFolder | null>(null);
  const [folderName, setFolderName] = useState("");
  const [folderColor, setFolderColor] = useState<FolderColor>("brand");
  const [savingForm, setSavingForm] = useState(false);

  // Delete confirm modal
  const [deleteTarget, setDeleteTarget] = useState<LessonFolder | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Add-lessons modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [lessonFilter, setLessonFilter] = useState("");
  const [mutatingCourseId, setMutatingCourseId] = useState<string | null>(null);

  // Generators
  const [quizCount, setQuizCount] = useState<number>(20);
  const [fcCount, setFcCount] = useState<number>(15);
  const [generatingQuiz, setGeneratingQuiz] = useState(false);
  const [generatingFc, setGeneratingFc] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const handleCancelGeneration = () => {
    abortRef.current?.abort();
    abortRef.current = null;
  };

  const courseById = useMemo(() => {
    const map = new Map<string, FolderCourseSummary>();
    for (const c of allCourses) map.set(c.id, c);
    return map;
  }, [allCourses]);

  const activeFolder = useMemo(
    () => folders.find((f) => f.id === activeFolderId) ?? null,
    [folders, activeFolderId],
  );

  const activeCourses = useMemo(() => {
    if (!activeFolder) return [];
    return activeFolder.courseIds
      .map((id) => courseById.get(id))
      .filter((c): c is FolderCourseSummary => Boolean(c));
  }, [activeFolder, courseById]);

  const filteredAddCandidates = useMemo(() => {
    const q = normalizeVietnameseSearch(lessonFilter);
    if (!q) return allCourses;
    return allCourses.filter((c) => {
      const title = normalizeVietnameseSearch(c.title);
      const subject = normalizeVietnameseSearch(c.subject || "");
      return title.includes(q) || subject.includes(q);
    });
  }, [allCourses, lessonFilter]);

  const openCreateModal = () => {
    setEditingFolder(null);
    setFolderName("");
    setFolderColor(FOLDER_COLORS[folders.length % FOLDER_COLORS.length]);
    setError(null);
    setFormOpen(true);
  };

  const openEditModal = (folder: LessonFolder) => {
    setEditingFolder(folder);
    setFolderName(folder.name);
    setFolderColor(folder.color);
    setError(null);
    setFormOpen(true);
  };

  const handleSaveForm = async () => {
    const trimmed = folderName.trim();
    if (!trimmed || savingForm) return;
    setSavingForm(true);
    setError(null);
    try {
      const response = await fetch("/api/folders", {
        method: editingFolder ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          editingFolder
            ? { id: editingFolder.id, name: trimmed, color: folderColor }
            : { name: trimmed, color: folderColor },
        ),
      });
      const payload = (await response.json()) as {
        folder?: LessonFolder;
        error?: string;
      };
      if (!response.ok || !payload.folder) {
        throw new Error(payload.error || t.createFolderFailed);
      }
      if (editingFolder) {
        onFoldersChange(
          folders.map((f) => (f.id === payload.folder!.id ? payload.folder! : f)),
        );
      } else {
        onFoldersChange([payload.folder, ...folders]);
        setActiveFolderId(payload.folder.id);
      }
      setFormOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.createFolderFailed);
    } finally {
      setSavingForm(false);
    }
  };

  const handleDeleteFolder = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/folders?id=${encodeURIComponent(deleteTarget.id)}`,
        { method: "DELETE" },
      );
      if (!response.ok) {
        const payload = (await response.json()) as { error?: string };
        throw new Error(payload.error || "Không thể xóa thư mục.");
      }
      onFoldersChange(folders.filter((f) => f.id !== deleteTarget.id));
      if (activeFolderId === deleteTarget.id) setActiveFolderId(null);
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setDeleting(false);
    }
  };

  const mutateFolderCourse = useCallback(
    async (folderId: string, action: "add" | "remove", courseId: string) => {
      setError(null);
      setNotice(null);
      setMutatingCourseId(courseId);
      try {
        const response = await fetch("/api/folders", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ id: folderId, action, courseId }),
        });
        const payload = (await response.json()) as {
          folder?: LessonFolder;
          error?: string;
        };
        if (!response.ok || !payload.folder) {
          throw new Error(payload.error || t.createFolderFailed);
        }
        onFoldersChange(
          folders.map((f) => (f.id === payload.folder!.id ? payload.folder! : f)),
        );
        return payload.folder;
      } catch (err) {
        setError(err instanceof Error ? err.message : t.createFolderFailed);
        return null;
      } finally {
        setMutatingCourseId(null);
      }
    },
    [folders, onFoldersChange, t.createFolderFailed],
  );

  const handleDropOnFolder = async (
    event: DragEvent<HTMLElement>,
    folder: LessonFolder,
  ) => {
    event.preventDefault();
    setDragOverFolderId(null);
    const courseId = event.dataTransfer.getData("text/edusgpt-course").trim();
    if (!courseId) return;
    if (folder.courseIds.includes(courseId)) {
      setActiveFolderId(folder.id);
      return;
    }
    if (folder.courseIds.length >= MAX_FOLDER_LESSONS) {
      setError(t.folderFullNotice.replace("{max}", String(MAX_FOLDER_LESSONS)));
      return;
    }
    const updated = await mutateFolderCourse(folder.id, "add", courseId);
    if (updated) {
      setActiveFolderId(updated.id);
    }
  };

  const handleGenerateQuiz = async () => {
    if (!activeFolder || generatingQuiz || generatingFc || activeCourses.length === 0) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setGeneratingQuiz(true);
    setError(null);
    try {
      const response = await fetch("/api/folders/quiz", {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          folderId: activeFolder.id,
          questionCount: quizCount,
          language: readStoredLang() ?? lang,
        }),
      });
      const payload = (await response.json()) as {
        folder?: LessonFolder;
        quizSet?: QuizSet;
        error?: string;
      };
      if (!response.ok || !payload.folder) {
        throw new Error(payload.error || t.generateFailed);
      }
      onFoldersChange(
        folders.map((f) => (f.id === payload.folder!.id ? payload.folder! : f)),
      );
      const targetUrl = payload.quizSet?.id
        ? `/quiz?f=${encodeURIComponent(activeFolder.id)}&set=${encodeURIComponent(payload.quizSet.id)}`
        : `/quiz?f=${encodeURIComponent(activeFolder.id)}`;
      router.push(targetUrl);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setError(err instanceof Error ? err.message : t.generateFailed);
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setGeneratingQuiz(false);
    }
  };

  const handleGenerateFlashcards = async () => {
    if (!activeFolder || generatingQuiz || generatingFc || activeCourses.length === 0) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setGeneratingFc(true);
    setError(null);
    try {
      const response = await fetch("/api/folders/flashcards", {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          folderId: activeFolder.id,
          cardCount: fcCount,
          language: readStoredLang() ?? lang,
        }),
      });
      const payload = (await response.json()) as {
        folder?: LessonFolder;
        error?: string;
      };
      if (!response.ok || !payload.folder) {
        throw new Error(payload.error || t.generateFailed);
      }
      onFoldersChange(
        folders.map((f) => (f.id === payload.folder!.id ? payload.folder! : f)),
      );
      router.push(`/flashcard?f=${encodeURIComponent(activeFolder.id)}`);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setError(err instanceof Error ? err.message : t.generateFailed);
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setGeneratingFc(false);
    }
  };

  return (
    <section
      data-tour="library-folders"
      className="space-y-4 rounded-2xl border border-ink-800 bg-ink-900/50 p-4 sm:p-5"
    >
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-mist-50 sm:text-base">
            <FolderOpen className="h-4.5 w-4.5 text-brand-400" />
            <span>{t.sectionTitle}</span>
          </h2>
          <p className="mt-0.5 text-xs text-mist-400">
            {t.sectionHint.replace("{max}", String(MAX_FOLDER_LESSONS))}
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 rounded-xl border border-brand-500/40 bg-brand-500/15 px-3 py-1.5 text-xs font-semibold text-brand-200 transition-colors hover:bg-brand-500/25"
        >
          <FolderPlus className="h-3.5 w-3.5" />
          <span>{t.newFolderBtn}</span>
        </button>
      </div>

      {error ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-xl border border-ember-500/40 bg-ember-500/10 px-3.5 py-2 text-xs text-mist-100"
        >
          <span className="flex items-center gap-2">
            <TriangleAlert className="h-4 w-4 shrink-0 text-ember-400" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-mist-400 hover:text-mist-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {notice ? (
        <div
          role="status"
          className="rounded-xl border border-brand-500/40 bg-brand-500/10 px-3.5 py-2 text-xs text-mist-100"
        >
          {notice}
        </div>
      ) : null}

      {/* Folder cards strip */}
      {folders.length === 0 ? (
        <div className="rounded-xl border border-dashed border-ink-700/80 bg-ink-950/40 px-4 py-5 text-center text-xs text-mist-400">
          {t.emptyFolders.replace("{max}", String(MAX_FOLDER_LESSONS))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {folders.map((folder) => {
            const style = COLOR_STYLES[folder.color] ?? COLOR_STYLES.brand;
            const isSelected = activeFolderId === folder.id;
            const isDragOver = dragOverFolderId === folder.id;
            const isFull = folder.courseIds.length >= MAX_FOLDER_LESSONS;

            return (
              <div
                key={folder.id}
                role="button"
                tabIndex={0}
                onClick={() =>
                  setActiveFolderId((prev) => (prev === folder.id ? null : folder.id))
                }
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setActiveFolderId((prev) => (prev === folder.id ? null : folder.id));
                  }
                }}
                onDragOver={(event) => {
                  if (event.dataTransfer.types.includes("text/edusgpt-course")) {
                    event.preventDefault();
                    setDragOverFolderId(folder.id);
                  }
                }}
                onDragLeave={() => {
                  setDragOverFolderId((prev) => (prev === folder.id ? null : prev));
                }}
                onDrop={(event) => void handleDropOnFolder(event, folder)}
                className={`group relative flex cursor-pointer flex-col justify-between rounded-xl border p-3.5 text-left transition-all ${
                  isDragOver
                    ? "scale-[1.01] border-brand-400 bg-brand-500/20 ring-2 ring-brand-500/60"
                    : isSelected
                      ? style.border
                      : "border-ink-800 bg-ink-950/50 hover:border-ink-700 hover:bg-ink-900/70"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${style.badge}`}
                    >
                      {isSelected ? (
                        <FolderOpen className="h-4.5 w-4.5" />
                      ) : (
                        <Folder className="h-4.5 w-4.5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-bold text-mist-50">
                        {folder.name}
                      </h3>
                      <p className="text-[11px] text-mist-400">
                        {t.lessonsCapacity
                          .replace("{count}", String(folder.courseIds.length))
                          .replace("{max}", String(MAX_FOLDER_LESSONS))}
                      </p>
                    </div>
                  </div>

                  {isFull ? (
                    <span className="shrink-0 rounded-full border border-gold-500/40 bg-gold-500/15 px-2 py-0.5 text-[10px] font-semibold text-gold-300">
                      {t.fullBadge}
                    </span>
                  ) : null}
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="rounded-md border border-ink-800 bg-ink-900/80 px-2 py-0.5 text-mist-300">
                    {t.quizSetsCount.replace("{n}", String(folder.quizSets.length))}
                  </span>
                  <span className="rounded-md border border-ink-800 bg-ink-900/80 px-2 py-0.5 text-mist-300">
                    {t.cardsCount.replace("{n}", String(folder.flashcards.length))}
                  </span>
                  {isDragOver ? (
                    <span className="ml-auto font-semibold text-brand-300">
                      {t.dropHereHint}
                    </span>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Active Folder Detail & Study Generators */}
      {activeFolder ? (
        <div className="space-y-4 rounded-2xl border border-ink-700/80 bg-ink-950/75 p-4 sm:p-5">
          {/* Active Folder Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-800 pb-3.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                  (COLOR_STYLES[activeFolder.color] ?? COLOR_STYLES.brand).dot
                }`}
              />
              <h3 className="truncate text-base font-bold text-mist-50">
                {activeFolder.name}
              </h3>
              <span className="shrink-0 rounded-full border border-ink-700 bg-ink-900 px-2.5 py-0.5 text-[11px] font-semibold text-mist-300 tabular-nums">
                {t.lessonsCapacity
                  .replace("{count}", String(activeFolder.courseIds.length))
                  .replace("{max}", String(MAX_FOLDER_LESSONS))}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={activeFolder.courseIds.length >= MAX_FOLDER_LESSONS}
                onClick={() => {
                  setLessonFilter("");
                  setAddModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-brand-500/40 bg-brand-500/15 px-3 py-1.5 text-xs font-semibold text-brand-200 transition-colors hover:bg-brand-500/25 disabled:pointer-events-none disabled:opacity-45"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t.addLessonBtn}</span>
              </button>
              <button
                type="button"
                onClick={() => openEditModal(activeFolder)}
                className="inline-flex items-center gap-1 rounded-xl border border-ink-700 bg-ink-900 px-2.5 py-1.5 text-xs font-medium text-mist-200 hover:bg-ink-800"
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span>{t.renameBtn}</span>
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(activeFolder)}
                className="inline-flex items-center gap-1 rounded-xl border border-ember-500/35 bg-ember-500/10 px-2.5 py-1.5 text-xs font-medium text-ember-400 hover:bg-ember-500/20"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{t.deleteBtn}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveFolderId(null)}
                aria-label={t.closeFolderBtn}
                className="rounded-lg p-1.5 text-mist-400 hover:bg-ink-800 hover:text-mist-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Lessons inside this folder */}
          {activeCourses.length === 0 ? (
            <div className="rounded-xl border border-dashed border-ink-800 bg-ink-900/40 px-4 py-5 text-center text-xs text-mist-400">
              {t.noLessonsInFolder.replace("{max}", String(MAX_FOLDER_LESSONS))}
            </div>
          ) : (
            <ol className="space-y-2">
              {activeCourses.map((course, idx) => (
                <li
                  key={course.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-ink-800 bg-ink-900/60 px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-ink-800 font-mono text-xs font-bold text-brand-300">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <Link
                        href={`/lesson?c=${encodeURIComponent(course.id)}`}
                        className="block truncate text-xs font-semibold text-mist-100 hover:text-brand-300 sm:text-sm"
                      >
                        {course.title}
                      </Link>
                      <p className="flex items-center gap-1.5 text-[11px] text-mist-400">
                        <span>{course.subject}</span>
                        <span>·</span>
                        <span>{course.sceneCount} cảnh</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1 font-mono">
                          <Clock className="h-3 w-3" />
                          {formatClock(course.duration)}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <Link
                      href={`/lesson?c=${encodeURIComponent(course.id)}`}
                      className="rounded-lg border border-ink-700 bg-ink-850 p-1.5 text-mist-200 hover:border-brand-500/50 hover:text-brand-300"
                      title={course.title}
                    >
                      <Play className="h-3.5 w-3.5" />
                    </Link>
                    <button
                      type="button"
                      disabled={mutatingCourseId === course.id}
                      onClick={() =>
                        void mutateFolderCourse(activeFolder.id, "remove", course.id)
                      }
                      className="rounded-lg border border-ink-700 bg-ink-850 p-1.5 text-mist-400 hover:border-ember-500/50 hover:text-ember-400"
                      title={t.removeFromFolder}
                    >
                      {mutatingCourseId === course.id ? (
                        <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <X className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          )}

          {/* Folder-wide Quiz & Flashcard Generators */}
          {activeCourses.length === 0 ? (
            <p className="text-center text-xs text-mist-400">{t.needLessonHint}</p>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {/* Combined Quiz Card */}
              <div className="flex flex-col justify-between rounded-2xl border border-brand-500/35 bg-gradient-to-br from-brand-500/12 via-ink-900 to-ink-950/70 p-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-brand-500/35 bg-brand-500/15 text-brand-300">
                        <HelpCircle className="h-4 w-4" />
                      </div>
                      <h4 className="text-sm font-bold text-mist-50">
                        {t.folderQuizTitle}
                      </h4>
                    </div>
                    {activeFolder.quizSets.length > 0 ? (
                      <Link
                        href={`/quiz?f=${encodeURIComponent(activeFolder.id)}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-brand-500/40 bg-brand-500/15 px-2.5 py-1 text-[11px] font-semibold text-brand-200 hover:bg-brand-500/25"
                      >
                        <span>
                          {t.openQuizBtn.replace(
                            "{n}",
                            String(activeFolder.quizSets.length),
                          )}
                        </span>
                        <ArrowRight className="h-3 w-3" />
                      </Link>
                    ) : null}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-mist-300">
                    {t.folderQuizDesc.replace("{n}", String(activeCourses.length))}
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-brand-500/20 pt-3">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-mist-400">{t.quizCountLabel}:</span>
                    <div className="inline-flex rounded-lg border border-ink-700 bg-ink-950/70 p-0.5">
                      {QUIZ_COUNTS.map((n) => (
                        <button
                          key={n}
                          type="button"
                          disabled={generatingQuiz}
                          onClick={() => setQuizCount(n)}
                          className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                            quizCount === n
                              ? "bg-brand-500 text-white"
                              : "text-mist-400 hover:text-mist-100"
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={generatingQuiz}
                    onClick={() => void handleGenerateQuiz()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-brand-500 px-3.5 py-2 text-xs font-bold text-white shadow-md hover:bg-brand-400 disabled:pointer-events-none disabled:opacity-60"
                  >
                    {generatingQuiz ? (
                      <>
                        <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                        <span>{t.creatingQuizBtn}</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>{t.createQuizBtn}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Combined Flashcards Card */}
              <div className="flex flex-col justify-between rounded-2xl border border-gold-500/35 bg-gradient-to-br from-gold-500/12 via-ink-900 to-ink-950/70 p-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-gold-500/35 bg-gold-500/15 text-gold-300">
                        <Layers className="h-4 w-4" />
                      </div>
                      <h4 className="text-sm font-bold text-mist-50">
                        {t.folderFcTitle}
                      </h4>
                    </div>
                    {activeFolder.flashcards.length > 0 ? (
                      <Link
                        href={`/flashcard?f=${encodeURIComponent(activeFolder.id)}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-gold-500/40 bg-gold-500/15 px-2.5 py-1 text-[11px] font-semibold text-gold-300 hover:bg-gold-500/25"
                      >
                        <span>
                          {t.openFcBtn.replace(
                            "{n}",
                            String(activeFolder.flashcards.length),
                          )}
                        </span>
                        <ArrowRight className="h-3 w-3" />
                      </Link>
                    ) : null}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-mist-300">
                    {t.folderFcDesc}
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-gold-500/20 pt-3">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-mist-400">{t.fcCountLabel}:</span>
                    <div className="inline-flex rounded-lg border border-ink-700 bg-ink-950/70 p-0.5">
                      {CARD_COUNTS.map((n) => (
                        <button
                          key={n}
                          type="button"
                          disabled={generatingFc}
                          onClick={() => setFcCount(n)}
                          className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                            fcCount === n
                              ? "bg-gold-500 text-ink-950"
                              : "text-mist-400 hover:text-mist-100"
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={generatingFc}
                    onClick={() => void handleGenerateFlashcards()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gold-500 px-3.5 py-2 text-xs font-bold text-ink-950 shadow-md hover:bg-gold-400 disabled:pointer-events-none disabled:opacity-60"
                  >
                    {generatingFc ? (
                      <>
                        <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                        <span>{t.creatingFcBtn}</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>{t.createFcBtn}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : null}

      {/* Create / Edit Folder Modal */}
      {formOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => !savingForm && setFormOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-ink-700 bg-ink-900 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-ink-800 pb-3">
              <h3 className="text-sm font-bold text-mist-50">
                {editingFolder ? t.modalEditTitle : t.modalCreateTitle}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-lg p-1 text-mist-400 hover:bg-ink-800 hover:text-mist-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-mist-300">
                  {t.nameLabel}
                </label>
                <input
                  type="text"
                  value={folderName}
                  onChange={(e) => setFolderName(e.target.value)}
                  placeholder={t.namePlaceholder}
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleSaveForm();
                  }}
                  className="mt-1.5 w-full rounded-xl border border-ink-700 bg-ink-950 px-3.5 py-2 text-sm text-mist-100 focus:border-brand-500 focus:outline-none"
                />
              </div>

              <div>
                <span className="block text-xs font-semibold text-mist-300">
                  {t.colorLabel}
                </span>
                <div className="mt-2 flex items-center gap-2">
                  {FOLDER_COLORS.map((c) => {
                    const st = COLOR_STYLES[c];
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setFolderColor(c)}
                        className={`flex h-7 w-7 items-center justify-center rounded-full border transition-transform ${
                          folderColor === c
                            ? "scale-110 border-white ring-2 ring-brand-500/50"
                            : "border-ink-700 opacity-70 hover:opacity-100"
                        }`}
                      >
                        <span className={`h-4 w-4 rounded-full ${st.dot}`} />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-ink-800 pt-3">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded-xl border border-ink-700 bg-ink-850 px-3.5 py-1.5 text-xs font-semibold text-mist-300 hover:bg-ink-800"
              >
                {t.cancelBtn}
              </button>
              <button
                type="button"
                disabled={!folderName.trim() || savingForm}
                onClick={() => void handleSaveForm()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand-500 px-4 py-1.5 text-xs font-bold text-white hover:bg-brand-400 disabled:opacity-50"
              >
                {savingForm ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : null}
                <span>{editingFolder ? t.saveBtn : t.createBtn}</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Delete Folder Confirm Modal */}
      {deleteTarget ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-ink-700 bg-ink-900 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-bold text-mist-50">
              {t.deleteConfirmTitle.replace("{name}", deleteTarget.name)}
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-mist-300">
              {t.deleteConfirmDesc}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-xl border border-ink-700 bg-ink-850 px-3.5 py-1.5 text-xs font-semibold text-mist-300 hover:bg-ink-800"
              >
                {t.cancelBtn}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDeleteFolder()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-ember-500 px-4 py-1.5 text-xs font-bold text-white hover:bg-ember-400 disabled:opacity-60"
              >
                {deleting ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : null}
                <span>{t.deleteBtn}</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Add Lessons to Active Folder Modal */}
      {addModalOpen && activeFolder ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setAddModalOpen(false)}
        >
          <div
            className="flex w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-ink-700 bg-ink-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-ink-800 px-5 py-3.5">
              <div className="min-w-0">
                <h3 className="truncate text-sm font-bold text-mist-50">
                  {t.addLessonsModalTitle.replace("{name}", activeFolder.name)}
                </h3>
                <p className="text-[11px] text-mist-400">
                  {t.lessonsCapacity
                    .replace("{count}", String(activeFolder.courseIds.length))
                    .replace("{max}", String(MAX_FOLDER_LESSONS))}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="rounded-lg p-1 text-mist-400 hover:bg-ink-800 hover:text-mist-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="border-b border-ink-800 px-5 py-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-mist-400" />
                <input
                  type="text"
                  value={lessonFilter}
                  onChange={(e) => setLessonFilter(e.target.value)}
                  placeholder={t.searchPlaceholder}
                  className="w-full rounded-xl border border-ink-700 bg-ink-950 py-2 pl-9 pr-3 text-xs text-mist-100 focus:border-brand-500 focus:outline-none"
                />
              </div>
            </div>

            <ul className="max-h-72 space-y-1.5 overflow-y-auto p-4">
              {filteredAddCandidates.map((course) => {
                const isAdded = activeFolder.courseIds.includes(course.id);
                const isFull = activeFolder.courseIds.length >= MAX_FOLDER_LESSONS;
                return (
                  <li key={course.id}>
                    <button
                      type="button"
                      disabled={isAdded || isFull || mutatingCourseId === course.id}
                      onClick={() =>
                        void mutateFolderCourse(activeFolder.id, "add", course.id)
                      }
                      className="flex w-full items-center justify-between gap-3 rounded-xl border border-ink-800 bg-ink-950/60 px-3.5 py-2.5 text-left transition-colors hover:border-brand-500/50 hover:bg-ink-850 disabled:opacity-55"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-mist-100">
                          {course.title}
                        </p>
                        <p className="text-[11px] text-mist-400">
                          {course.subject} · {course.sceneCount} cảnh
                        </p>
                      </div>
                      {isAdded ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                          <Check className="h-3 w-3" />
                          {t.alreadyAdded}
                        </span>
                      ) : mutatingCourseId === course.id ? (
                        <LoaderCircle className="h-4 w-4 shrink-0 animate-spin text-brand-400" />
                      ) : (
                        <Plus className="h-4 w-4 shrink-0 text-brand-300" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      ) : null}

      {/* Pick-folder Modal triggered from a course card's menu */}
      {pickingFolderForCourse ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={onCloseCoursePicker}
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-2xl border border-ink-700 bg-ink-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-ink-800 px-5 py-3.5">
              <h3 className="truncate text-sm font-bold text-mist-50">
                {t.pickFolderTitle.replace("{title}", pickingFolderForCourse.title)}
              </h3>
              <button
                type="button"
                onClick={onCloseCoursePicker}
                className="rounded-lg p-1 text-mist-400 hover:bg-ink-800 hover:text-mist-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-72 space-y-2 overflow-y-auto p-4">
              {folders.length === 0 ? (
                <div className="py-4 text-center">
                  <p className="text-xs text-mist-400">{t.pickFolderEmpty}</p>
                  <button
                    type="button"
                    onClick={() => {
                      onCloseCoursePicker();
                      openCreateModal();
                    }}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-brand-500 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-brand-400"
                  >
                    <FolderPlus className="h-3.5 w-3.5" />
                    <span>{t.newFolderBtn}</span>
                  </button>
                </div>
              ) : (
                folders.map((folder) => {
                  const isAdded = folder.courseIds.includes(pickingFolderForCourse.id);
                  const isFull = folder.courseIds.length >= MAX_FOLDER_LESSONS;
                  return (
                    <button
                      key={folder.id}
                      type="button"
                      disabled={isAdded || isFull || mutatingCourseId === pickingFolderForCourse.id}
                      onClick={async () => {
                        const updated = await mutateFolderCourse(
                          folder.id,
                          "add",
                          pickingFolderForCourse.id,
                        );
                        if (updated) {
                          setActiveFolderId(updated.id);
                          onCloseCoursePicker();
                        }
                      }}
                      className="flex w-full items-center justify-between gap-3 rounded-xl border border-ink-800 bg-ink-950/60 px-3.5 py-2.5 text-left transition-colors hover:border-brand-500/50 hover:bg-ink-850 disabled:opacity-55"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Folder className="h-4 w-4 shrink-0 text-brand-400" />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-mist-100">
                            {folder.name}
                          </p>
                          <p className="text-[11px] text-mist-400">
                            {t.lessonsCapacity
                              .replace("{count}", String(folder.courseIds.length))
                              .replace("{max}", String(MAX_FOLDER_LESSONS))}
                          </p>
                        </div>
                      </div>
                      {isAdded ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300">
                          <Check className="h-3.5 w-3.5" />
                          {t.alreadyAdded}
                        </span>
                      ) : isFull ? (
                        <span className="text-[11px] font-semibold text-gold-400">
                          {t.fullBadge}
                        </span>
                      ) : (
                        <Plus className="h-4 w-4 text-brand-300" />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      ) : null}
      <GeneratingModal
        open={generatingQuiz || generatingFc}
        kind={generatingQuiz ? "quiz" : "flashcards"}
        targetName={activeFolder?.name}
        onCancel={handleCancelGeneration}
      />
    </section>
  );
}
