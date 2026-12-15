import { NextResponse, type NextRequest } from "next/server";
import { AiError } from "@/lib/ai/shared";
import type { QuizSet } from "@/lib/lesson/types";
import { isValidFolderId, readFolder, saveFolder } from "@/lib/server/folder-store";
import { clientKey, rateLimit, rejectRemote } from "@/lib/server/guard";
import {
  generateFolderQuizQuestions,
  prepareFolderGeneration,
} from "@/lib/server/study-generator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  let body: {
    folderId?: string;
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

  const prep = await prepareFolderGeneration(request, body.folderId, "folder-quiz", 15);
  if ("error" in prep) return prep.error;

  const { folder, lessons, creds } = prep;
  const existingSets = Array.isArray(folder.quizSets) ? folder.quizSets : [];
  const avoidPrompts = existingSets.flatMap((s) => s.questions.map((q) => q.question));

  const targetLanguage: "en" | "vi" =
    body.language === "en" ? "en" : body.language === "vi" ? "vi" : folder.language || "vi";

  const questionCount =
    typeof body.questionCount === "number" && Number.isFinite(body.questionCount)
      ? Math.min(50, Math.max(3, Math.round(body.questionCount)))
      : Math.min(20, Math.max(10, lessons.length * 4));

  try {
    const questions = await generateFolderQuizQuestions(
      creds,
      folder,
      lessons,
      questionCount,
      targetLanguage,
      avoidPrompts,
      body.model?.trim() || undefined,
      request.signal,
    );

    let nextIndex = existingSets.length + 1;
    while (existingSets.some((s) => s.title.includes(`#${nextIndex}`))) {
      nextIndex += 1;
    }
    const defaultTitle =
      targetLanguage === "en"
        ? `Folder Quiz #${nextIndex} (${questions.length} Qs)`
        : `Bộ Quiz #${nextIndex} (${questions.length} câu)`;
    const finalTitle =
      typeof body.title === "string" && body.title.trim()
        ? body.title.trim().slice(0, 120)
        : defaultTitle;

    const newSet: QuizSet = {
      id: `fqset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      title: finalTitle,
      createdAt: new Date().toISOString(),
      language: targetLanguage,
      questions,
      translations: {
        [targetLanguage]: {
          title: finalTitle,
          questions,
        },
      },
    };

    const saved = await saveFolder({
      ...folder,
      language: targetLanguage,
      quizSets: [...existingSets, newSet],
    });

    return NextResponse.json({
      ok: true,
      quizSet: newSet,
      folder: saved,
      lessons,
    });
  } catch (err) {
    const message =
      err instanceof AiError
        ? err.message
        : err instanceof Error
          ? err.message
          : "Không thể tạo bộ câu hỏi trắc nghiệm cho thư mục.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

export async function DELETE(request: NextRequest) {
  const remote = rejectRemote(request);
  if (remote) return remote;

  const limit = rateLimit(clientKey(request, "folder-quiz-delete"), 30, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Quá nhiều yêu cầu. Vui lòng thử lại sau ${limit.retryAfterSeconds}s.` },
      { status: 429, headers: { "retry-after": String(limit.retryAfterSeconds) } },
    );
  }

  const params = new URL(request.url).searchParams;
  const folderId = params.get("folderId")?.trim() || "";
  const quizSetId = params.get("quizSetId")?.trim() || "";

  if (!folderId || !isValidFolderId(folderId) || !quizSetId) {
    return NextResponse.json({ error: "Thiếu folderId hoặc quizSetId hợp lệ." }, { status: 400 });
  }

  const folder = await readFolder(folderId);
  if (!folder) {
    return NextResponse.json({ error: "Không tìm thấy thư mục." }, { status: 404 });
  }

  const nextSets = (folder.quizSets ?? []).filter((s) => s.id !== quizSetId);
  const saved = await saveFolder({
    ...folder,
    quizSets: nextSets,
  });
  return NextResponse.json({ ok: true, folder: saved });
}
