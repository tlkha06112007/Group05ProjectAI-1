import { NextResponse, type NextRequest } from "next/server";
import { AiError } from "@/lib/ai/shared";
import { coerceLesson } from "@/lib/lesson/validate";
import { type QuizSet } from "@/lib/lesson/types";
import { isValidCourseId, readCourse, saveCourse } from "@/lib/server/course-store";
import { clientKey, rateLimit, rejectRemote } from "@/lib/server/guard";
import {
  generatePostLessonQuizQuestions,
  prepareCourseGeneration,
} from "@/lib/server/study-generator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  let body: {
    courseId?: string;
    questionCount?: number;
    language?: string;
    title?: string;
    model?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Dữ liệu yêu cầu không hợp lệ." }, { status: 400 });
  }

  const prep = await prepareCourseGeneration(request, body.courseId, "course-quiz", 15);
  if ("error" in prep) return prep.error;

  const { lesson, creds } = prep;
  const existingSets = Array.isArray(lesson.quizSets) ? lesson.quizSets : [];
  const avoidPrompts = existingSets.flatMap((s) => s.questions.map((q) => q.question));

  const questionCount =
    typeof body.questionCount === "number" && Number.isFinite(body.questionCount)
      ? Math.min(25, Math.max(3, Math.round(body.questionCount)))
      : 10;

  const targetLanguage =
    body.language === "en" || body.language === "vi" ? body.language : lesson.language;

  try {
    const questions = await generatePostLessonQuizQuestions(
      creds,
      lesson,
      questionCount,
      avoidPrompts,
      body.model?.trim() || undefined,
      targetLanguage,
      request.signal,
    );

    let nextIndex = existingSets.length + 1;
    while (existingSets.some((s) => s.title.includes(`#${nextIndex}`))) {
      nextIndex += 1;
    }
    const isEn = (targetLanguage || "").toLowerCase().startsWith("en");
    const langKey: "en" | "vi" = isEn ? "en" : "vi";
    const defaultTitle = isEn
      ? `Quiz #${nextIndex} (${questions.length} Qs)`
      : `Bộ Quiz #${nextIndex} (${questions.length} câu)`;
    const finalTitle =
      typeof body.title === "string" && body.title.trim()
        ? body.title.trim().slice(0, 120)
        : defaultTitle;

    const newSet: QuizSet = {
      id: `qset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      title: finalTitle,
      createdAt: new Date().toISOString(),
      language: langKey,
      questions,
      translations: {
        [langKey]: {
          title: finalTitle,
          questions,
        },
      },
    };

    const updated = coerceLesson({
      ...lesson,
      quizSets: [...existingSets, newSet],
    });
    if (!updated) {
      return NextResponse.json(
        { error: "Không thể lưu bộ câu hỏi vào bài giảng." },
        { status: 500 },
      );
    }

    const saved = await saveCourse(updated);
    return NextResponse.json({
      ok: true,
      quizSet: newSet,
      lesson: saved,
    });
  } catch (err) {
    const message =
      err instanceof AiError
        ? err.message
        : err instanceof Error
          ? err.message
          : "Không thể tạo bộ câu hỏi trắc nghiệm.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

export async function DELETE(request: NextRequest) {
  const remote = rejectRemote(request);
  if (remote) return remote;

  const limit = rateLimit(clientKey(request, "course-quiz-delete"), 30, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Quá nhiều yêu cầu. Vui lòng thử lại sau ${limit.retryAfterSeconds}s.` },
      { status: 429, headers: { "retry-after": String(limit.retryAfterSeconds) } },
    );
  }

  const params = new URL(request.url).searchParams;
  let courseId = params.get("courseId")?.trim() || "";
  let quizSetId = params.get("quizSetId")?.trim() || "";

  if (!courseId || !quizSetId) {
    try {
      const body = (await request.json()) as { courseId?: string; quizSetId?: string };
      courseId = courseId || (typeof body.courseId === "string" ? body.courseId.trim() : "");
      quizSetId = quizSetId || (typeof body.quizSetId === "string" ? body.quizSetId.trim() : "");
    } catch {
      /* ignore empty/non-json delete body */
    }
  }

  if (!courseId || !isValidCourseId(courseId) || !quizSetId) {
    return NextResponse.json({ error: "Thiếu courseId hoặc quizSetId hợp lệ." }, { status: 400 });
  }

  const lesson = await readCourse(courseId);
  if (!lesson) {
    return NextResponse.json({ error: "Không tìm thấy bài giảng." }, { status: 404 });
  }

  const nextSets =
    quizSetId === "inline-lesson-quiz"
      ? lesson.quizSets ?? []
      : (lesson.quizSets ?? []).filter((s) => s.id !== quizSetId);

  const nextScenes =
    quizSetId === "inline-lesson-quiz"
      ? lesson.scenes.filter((s) => !(s.kind === "quiz" && s.quiz))
      : lesson.scenes;

  if (quizSetId === "inline-lesson-quiz" && nextScenes.length === 0) {
    return NextResponse.json(
      { error: "Không thể xóa cảnh duy nhất của bài giảng." },
      { status: 400 },
    );
  }

  const updated = coerceLesson({
    ...lesson,
    scenes: nextScenes,
    quizSets: nextSets,
  });
  if (!updated) {
    return NextResponse.json(
      { error: "Không thể cập nhật bài giảng sau khi xóa Quiz." },
      { status: 500 },
    );
  }

  const saved = await saveCourse(updated);
  return NextResponse.json({ ok: true, lesson: saved });
}
