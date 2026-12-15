import { NextResponse, type NextRequest } from "next/server";
import { AiError } from "@/lib/ai/shared";
import type { LessonFlashcard } from "@/lib/lesson/types";
import { saveFolder } from "@/lib/server/folder-store";
import {
  prepareFolderGeneration,
  translateFlashcards,
} from "@/lib/server/study-generator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VI_DIACRITIC_RE =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

export async function POST(request: NextRequest) {
  let body: {
    folderId?: string;
    targetLanguage?: string;
    model?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Dữ liệu yêu cầu không hợp lệ." }, { status: 400 });
  }

  const prep = await prepareFolderGeneration(
    request,
    body.folderId,
    "folder-flashcards-translate",
    20,
  );
  if ("error" in prep) return prep.error;

  const { folder, lessons, creds } = prep;
  const targetLanguage: "en" | "vi" = body.targetLanguage === "en" ? "en" : "vi";
  const baseCards = Array.isArray(folder.flashcards) ? folder.flashcards : [];
  if (baseCards.length === 0) {
    return NextResponse.json({ error: "Chưa có bộ Flashcards AI để dịch." }, { status: 404 });
  }

  const cached = folder.flashcardTranslations?.[targetLanguage];
  if (cached && cached.length > 0) {
    return NextResponse.json({ ok: true, flashcards: cached, folder, lessons });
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
      ...(folder.flashcardTranslations ?? {}),
      [detectedSource]: folder.flashcardTranslations?.[detectedSource] ?? baseCards,
      [targetLanguage]: translated,
    };

    const saved = await saveFolder({
      ...folder,
      flashcardTranslations: nextTranslations,
    });
    return NextResponse.json({
      ok: true,
      flashcards: saved.flashcardTranslations?.[targetLanguage] ?? translated,
      folder: saved,
      lessons,
    });
  } catch (err) {
    const message =
      err instanceof AiError
        ? err.message
        : err instanceof Error
          ? err.message
          : "Không thể dịch bộ Flashcards cho thư mục.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
