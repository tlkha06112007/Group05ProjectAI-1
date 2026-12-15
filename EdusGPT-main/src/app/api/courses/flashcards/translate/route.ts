import { NextResponse, type NextRequest } from "next/server";
import { AiError } from "@/lib/ai/shared";
import { coerceLesson } from "@/lib/lesson/validate";
import type { LessonFlashcard } from "@/lib/lesson/types";
import { saveCourse } from "@/lib/server/course-store";
import {
  prepareCourseGeneration,
  translateFlashcards,
} from "@/lib/server/study-generator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VI_DIACRITIC_RE =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

export async function POST(request: NextRequest) {
  let body: {
    courseId?: string;
    targetLanguage?: string;
    model?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Dữ liệu yêu cầu không hợp lệ." }, { status: 400 });
  }

  const prep = await prepareCourseGeneration(
    request,
    body.courseId,
    "course-flashcards-translate",
    20,
  );
  if ("error" in prep) return prep.error;

  const { lesson, creds } = prep;
  const targetLanguage: "en" | "vi" = body.targetLanguage === "en" ? "en" : "vi";
  const baseCards = Array.isArray(lesson.flashcards) ? lesson.flashcards : [];
  if (baseCards.length === 0) {
    return NextResponse.json({ error: "Chưa có bộ Flashcards AI để dịch." }, { status: 404 });
  }

  const cached = lesson.flashcardTranslations?.[targetLanguage];
  if (cached && cached.length > 0) {
    return NextResponse.json({ ok: true, flashcards: cached, lesson });
  }

  const sampleText = baseCards
    .slice(0, 6)
    .map((c) => `${c.keyword} ${c.definition ?? ""} ${c.bullets.join(" ")}`)
    .join(" ");
  const detectedSource: "en" | "vi" = VI_DIACRITIC_RE.test(sampleText) ? "vi" : "en";

  try {
    const translated = await translateFlashcards(
      creds,
      baseCards,
      targetLanguage,
      body.model?.trim() || undefined,
      request.signal,
    );

    const nextTranslations: Partial<Record<"en" | "vi", LessonFlashcard[]>> = {
      ...(lesson.flashcardTranslations ?? {}),
      [detectedSource]: lesson.flashcardTranslations?.[detectedSource] ?? baseCards,
      [targetLanguage]: translated,
    };

    const updatedLesson = coerceLesson({
      ...lesson,
      flashcardTranslations: nextTranslations,
    });
    if (!updatedLesson) {
      return NextResponse.json(
        { error: "Không thể lưu bản dịch Flashcards." },
        { status: 500 },
      );
    }

    const saved = await saveCourse(updatedLesson);
    return NextResponse.json({
      ok: true,
      flashcards: saved.flashcardTranslations?.[targetLanguage] ?? translated,
      lesson: saved,
    });
  } catch (err) {
    const message =
      err instanceof AiError
        ? err.message
        : err instanceof Error
          ? err.message
          : "Không thể dịch bộ Flashcards.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
