import { NextResponse, type NextRequest } from "next/server";
import { AiError } from "@/lib/ai/shared";
import { isValidFolderId, readFolder, saveFolder } from "@/lib/server/folder-store";
import { clientKey, rateLimit, rejectRemote } from "@/lib/server/guard";
import {
  generateFolderFlashcards,
  prepareFolderGeneration,
} from "@/lib/server/study-generator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  let body: {
    folderId?: string;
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

  const prep = await prepareFolderGeneration(request, body.folderId, "folder-flashcards", 15);
  if ("error" in prep) return prep.error;

  const { folder, lessons, creds } = prep;
  const targetLanguage: "en" | "vi" =
    body.language === "en" ? "en" : body.language === "vi" ? "vi" : folder.language || "vi";

  const cardCount =
    typeof body.cardCount === "number" && Number.isFinite(body.cardCount)
      ? Math.min(30, Math.max(4, Math.round(body.cardCount)))
      : Math.min(24, Math.max(10, lessons.length * 4));

  try {
    const generated = await generateFolderFlashcards(
      creds,
      folder,
      lessons,
      cardCount,
      targetLanguage,
      body.model?.trim() || undefined,
      request.signal,
    );

    const existing = Array.isArray(folder.flashcards) ? folder.flashcards : [];
    const nextCards = body.append ? [...existing, ...generated] : generated;
    const nextTranslations = body.append
      ? { ...(folder.flashcardTranslations ?? {}), [targetLanguage]: nextCards }
      : { [targetLanguage]: nextCards };

    const saved = await saveFolder({
      ...folder,
      language: targetLanguage,
      flashcards: nextCards,
      flashcardTranslations: nextTranslations,
    });

    return NextResponse.json({
      ok: true,
      flashcards: saved.flashcards,
      folder: saved,
      lessons,
    });
  } catch (err) {
    const message =
      err instanceof AiError
        ? err.message
        : err instanceof Error
          ? err.message
          : "Không thể tạo bộ Flashcards cho thư mục.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

export async function DELETE(request: NextRequest) {
  const remote = rejectRemote(request);
  if (remote) return remote;

  const limit = rateLimit(clientKey(request, "folder-flashcards-delete"), 30, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Quá nhiều yêu cầu. Vui lòng thử lại sau ${limit.retryAfterSeconds}s.` },
      { status: 429, headers: { "retry-after": String(limit.retryAfterSeconds) } },
    );
  }

  const params = new URL(request.url).searchParams;
  const folderId = params.get("folderId")?.trim() || "";
  const cardId = params.get("cardId")?.trim() || "";

  if (!folderId || !isValidFolderId(folderId)) {
    return NextResponse.json({ error: "Thiếu folderId hợp lệ." }, { status: 400 });
  }

  const folder = await readFolder(folderId);
  if (!folder) {
    return NextResponse.json({ error: "Không tìm thấy thư mục." }, { status: 404 });
  }

  const nextCards = cardId
    ? (folder.flashcards ?? []).filter((c) => c.id !== cardId)
    : [];

  let nextTranslations: typeof folder.flashcardTranslations | undefined;
  if (cardId && folder.flashcardTranslations) {
    const filtered: NonNullable<typeof folder.flashcardTranslations> = {};
    for (const k of ["en", "vi"] as const) {
      const list = folder.flashcardTranslations[k]?.filter((c) => c.id !== cardId);
      if (list && list.length > 0) filtered[k] = list;
    }
    if (Object.keys(filtered).length > 0) nextTranslations = filtered;
  }

  const saved = await saveFolder({
    ...folder,
    flashcards: nextCards,
    flashcardTranslations: nextTranslations,
  });

  return NextResponse.json({ ok: true, folder: saved });
}
