import { NextResponse, type NextRequest } from "next/server";
import { AiError } from "@/lib/ai/shared";
import { coerceLesson } from "@/lib/lesson/validate";
import type { QuizSet, QuizSetTranslation } from "@/lib/lesson/types";
import { saveCourse } from "@/lib/server/course-store";
import {
  prepareCourseGeneration,
  translateQuizQuestions,
} from "@/lib/server/study-generator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VI_DIACRITIC_RE =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

export async function POST(request: NextRequest) {
  let body: {
    courseId?: string;
    quizSetId?: string;
    targetLanguage?: string;
    model?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Dữ liệu yêu cầu không hợp lệ." }, { status: 400 });
  }

  const prep = await prepareCourseGeneration(request, body.courseId, "course-quiz-translate", 20);
  if ("error" in prep) return prep.error;

  const { lesson, creds } = prep;
  const quizSetId = typeof body.quizSetId === "string" ? body.quizSetId.trim() : "";
  const targetLanguage: "en" | "vi" = body.targetLanguage === "en" ? "en" : "vi";

  const existingSets = Array.isArray(lesson.quizSets) ? lesson.quizSets : [];
  const targetIdx = existingSets.findIndex((s) => s.id === quizSetId);
  if (targetIdx < 0) {
    return NextResponse.json({ error: "Không tìm thấy bộ Quiz cần dịch." }, { status: 404 });
  }

  const targetSet = existingSets[targetIdx];
  const cached = targetSet.translations?.[targetLanguage];
  if (cached && cached.questions.length > 0) {
    return NextResponse.json({ ok: true, quizSet: targetSet, lesson });
  }

  const sampleText = targetSet.questions
    .slice(0, 5)
    .map((q) => `${q.question} ${q.options.map((o) => o.text).join(" ")}`)
    .join(" ");
  const detectedSource: "en" | "vi" =
    targetSet.language ?? (VI_DIACRITIC_RE.test(sampleText) ? "vi" : "en");

  try {
    const translated = await translateQuizQuestions(
      creds,
      targetSet.title,
      targetSet.questions,
      targetLanguage,
      body.model?.trim() || undefined,
      request.signal,
    );

    const nextTranslations: Partial<Record<"en" | "vi", QuizSetTranslation>> = {
      ...(targetSet.translations ?? {}),
      [detectedSource]: targetSet.translations?.[detectedSource] ?? {
        title: targetSet.title,
        questions: targetSet.questions,
      },
      [targetLanguage]: {
        title: translated.title,
        questions: translated.questions,
      },
    };

    const updatedSet: QuizSet = {
      ...targetSet,
      language: targetSet.language ?? detectedSource,
      translations: nextTranslations,
    };

    const nextSets = existingSets.map((s, idx) => (idx === targetIdx ? updatedSet : s));
    const updatedLesson = coerceLesson({ ...lesson, quizSets: nextSets });
    if (!updatedLesson) {
      return NextResponse.json(
        { error: "Không thể lưu bản dịch bộ Quiz." },
        { status: 500 },
      );
    }

    const saved = await saveCourse(updatedLesson);
    const savedSet = saved.quizSets?.find((s) => s.id === quizSetId) ?? updatedSet;
    return NextResponse.json({ ok: true, quizSet: savedSet, lesson: saved });
  } catch (err) {
    const message =
      err instanceof AiError
        ? err.message
        : err instanceof Error
          ? err.message
          : "Không thể dịch bộ câu hỏi trắc nghiệm.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
