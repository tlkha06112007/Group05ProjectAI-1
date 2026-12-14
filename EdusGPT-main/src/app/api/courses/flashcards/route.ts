import { NextResponse, type NextRequest } from "next/server";
import { AiError } from "@/lib/ai/shared";
import { coerceLesson } from "@/lib/lesson/validate";
import { isValidCourseId, readCourse, saveCourse } from "@/lib/server/course-store";
import { clientKey, rateLimit, rejectRemote } from "@/lib/server/guard";
import {
  generatePostLessonFlashcards,
  prepareCourseGeneration,
} from "@/lib/server/study-generator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  let body: {
    courseId?: string;
    cardCount?: number;
    language?: string;
    append?: boolean;
    model?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Dữ liệu yêu cầu không hợp lệ." }, { status: 400 });
  }

  const prep = await prepareCourseGeneration(request, body.courseId, "course-flashcards", 15);
  if ("error" in prep) return prep.error;

  const { lesson, creds } = prep;
  const cardCount =
    typeof body.cardCount === "number" && Number.isFinite(body.cardCount)
      ? Math.min(30, Math.max(4, Math.round(body.cardCount)))
      : Math.min(18, Math.max(6, Math.round((lesson.scenes?.length || 8) * 1.2)));

  const targetLanguage =
    body.language === "en" || body.language === "vi" ? body.language : lesson.language;

  try {
    const generated = await generatePostLessonFlashcards(
      creds,
      lesson,
      cardCount,
      body.model?.trim() || undefined,
      targetLanguage,
      request.signal,
    );

    const langKey: "en" | "vi" = (targetLanguage || "").toLowerCase().startsWith("en")
      ? "en"
      : "vi";
    const existing = Array.isArray(lesson.flashcards) ? lesson.flashcards : [];
    const nextCards = body.append ? [...existing, ...generated] : generated;
    const nextTranslations = body.append
      ? { ...(lesson.flashcardTranslations ?? {}), [langKey]: nextCards }
      : { [langKey]: nextCards };

    const updated = coerceLesson({
      ...lesson,
      flashcards: nextCards,
      flashcardTranslations: nextTranslations,
    });
    if (!updated) {
      return NextResponse.json(
        { error: "Không thể lưu bộ Flashcards vào bài giảng." },
        { status: 500 },
      );
    }

    const saved = await saveCourse(updated);
    return NextResponse.json({
      ok: true,
      flashcards: saved.flashcards ?? generated,
      lesson: saved,
    });
  } catch (err) {
    const message =
      err instanceof AiError
        ? err.message
        : err instanceof Error
          ? err.message
          : "Không thể tạo bộ Flashcards.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

export async function DELETE(request: NextRequest) {
  const remote = rejectRemote(request);
  if (remote) return remote;

  const limit = rateLimit(clientKey(request, "course-flashcards-delete"), 30, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Quá nhiều yêu cầu. Vui lòng thử lại sau ${limit.retryAfterSeconds}s.` },
      { status: 429, headers: { "retry-after": String(limit.retryAfterSeconds) } },
    );
  }

  const params = new URL(request.url).searchParams;
  let courseId = params.get("courseId")?.trim() || "";
  let cardId = params.get("cardId")?.trim() || "";

  if (!courseId) {
    try {
      const body = (await request.json()) as { courseId?: string; cardId?: string };
      courseId = typeof body.courseId === "string" ? body.courseId.trim() : "";
      cardId = cardId || (typeof body.cardId === "string" ? body.cardId.trim() : "");
    } catch {
      /* ignore empty body */
    }
  }

  if (!courseId || !isValidCourseId(courseId)) {
    return NextResponse.json({ error: "Id bài giảng không hợp lệ." }, { status: 400 });
  }

  const lesson = await readCourse(courseId);
  if (!lesson) {
    return NextResponse.json({ error: "Không tìm thấy bài giảng." }, { status: 404 });
  }

  const nextFlashcards = cardId
    ? (lesson.flashcards ?? []).filter((c) => c.id !== cardId)
    : undefined;

  let nextTranslations: typeof lesson.flashcardTranslations | undefined;
  if (cardId && lesson.flashcardTranslations) {
    const filtered: NonNullable<typeof lesson.flashcardTranslations> = {};
    for (const k of ["en", "vi"] as const) {
      const list = lesson.flashcardTranslations[k]?.filter((c) => c.id !== cardId);
      if (list && list.length > 0) filtered[k] = list;
    }
    if (Object.keys(filtered).length > 0) nextTranslations = filtered;
  }

  const updated = coerceLesson({
    ...lesson,
    flashcards: nextFlashcards && nextFlashcards.length > 0 ? nextFlashcards : undefined,
    flashcardTranslations: nextTranslations,
  });
  if (!updated) {
    return NextResponse.json(
      { error: "Không thể cập nhật bài giảng sau khi xóa Flashcards." },
      { status: 500 },
    );
  }

  const saved = await saveCourse(updated);
  return NextResponse.json({ ok: true, lesson: saved });
}
