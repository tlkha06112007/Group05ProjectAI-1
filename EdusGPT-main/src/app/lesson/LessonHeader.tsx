"use client";

import Link from "next/link";
import { IconFolderOpen, IconPlayerPlay } from "@tabler/icons-react";
import { useCopy } from "@/i18n/provider";

const COPY = {
  en: {
    lessonTitle: "Lesson player",
    lessonLead:
      "Every scene has its own timings, so seeking backwards still lands on the right frame, and the chapter bar shows where you are. The voice follows the slide, and the subtitles light up each word as it is spoken.",
    lessonCtaLibrary: "Lesson library",
  },
  vi: {
    lessonTitle: "Trình phát bài giảng",
    lessonLead:
      "Mỗi cảnh có mốc thời gian riêng nên tua ngược vẫn ra đúng khung, và thanh chương cho biết mình đang ở đâu. Giọng đọc chạy theo slide, phụ đề tô từng chữ theo đúng lúc giọng nói tới.",
    lessonCtaLibrary: "Thư viện bài học",
  },
};

/**
 * The heading above the player.
 *
 * A client island of its own: the page keeps its `metadata` and the `?c=` lookup
 * on the server, and only the words on screen need the language switch.
 */
export function LessonHeader() {
  const t = useCopy(COPY);

  return (
    <header className="mb-3 flex flex-col gap-3 lg:mb-0 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex min-w-0 items-center gap-4">
        <h1 className="flex shrink-0 items-center gap-2 text-xl font-bold tracking-tight text-mist-50 sm:text-2xl lg:text-lg">
          <IconPlayerPlay className="h-5 w-5 shrink-0 text-brand-300" />
          {t.lessonTitle}
        </h1>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href="/library" className="btn-ghost py-1.5 text-xs">
          <IconFolderOpen className="h-3.5 w-3.5" /> {t.lessonCtaLibrary}
        </Link>
      </div>
    </header>
  );
}