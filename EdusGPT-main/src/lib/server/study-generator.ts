import { NextResponse, type NextRequest } from "next/server";
import { resolveProvider, type ProviderCredentials } from "@/lib/ai/config";
import { credentialGate } from "@/lib/ai/readiness";
import { generateJson } from "@/lib/ai/llm";
import { sanitizeQuizQuestions, spreadCorrectAnswers } from "@/lib/lesson/quiz";
import {
  LESSON_FLASHCARD_CATEGORIES,
  type Lesson,
  type LessonFlashcard,
  type LessonFlashcardCategory,
  type QuizOption,
  type QuizQuestion,
} from "@/lib/lesson/types";
import { isValidCourseId, readCourse } from "@/lib/server/course-store";
import { MAX_FOLDER_LESSONS, type LessonFolder } from "@/lib/lesson/folder-types";
import {
  isValidFolderId,
  readFolder,
  resolveLessonForFolder,
} from "@/lib/server/folder-store";
import { clientKey, rateLimit, rejectRemote } from "@/lib/server/guard";

/**
 * Shared guard + course lookup for post-creation study generation routes
 * (`/api/courses/quiz` and `/api/courses/flashcards`).
 */
export async function prepareCourseGeneration(
  request: NextRequest,
  courseId: unknown,
  scope: string,
  maxPerMinute: number,
): Promise<
  | { error: NextResponse }
  | { lesson: Lesson; creds: ProviderCredentials }
> {
  const remote = rejectRemote(request);
  if (remote) return { error: remote };

  const limit = rateLimit(clientKey(request, scope), maxPerMinute, 60_000);
  if (!limit.allowed) {
    return {
      error: NextResponse.json(
        { error: `Quá nhiều yêu cầu. Vui lòng thử lại sau ${limit.retryAfterSeconds}s.` },
        { status: 429, headers: { "retry-after": String(limit.retryAfterSeconds) } },
      ),
    };
  }

  const id = typeof courseId === "string" ? courseId.trim() : "";
  if (!id || !isValidCourseId(id)) {
    return { error: NextResponse.json({ error: "Id bài giảng không hợp lệ." }, { status: 400 }) };
  }

  const creds = await resolveProvider();
  const gate = await credentialGate(creds);
  if (gate) {
    return { error: NextResponse.json({ error: gate }, { status: 428 }) };
  }

  const lesson = await readCourse(id);
  if (!lesson) {
    return { error: NextResponse.json({ error: "Không tìm thấy bài giảng." }, { status: 404 }) };
  }

  return { lesson, creds };
}

/**
 * Builds a compact, token-efficient outline of a saved lesson's teaching scenes
 * so post-creation Quiz & Flashcard prompts stay well within free-tier token budgets.
 */
export function summarizeLessonForStudy(lesson: Lesson, maxChars = 9000): string {
  const header = [
    `Tiêu đề bài giảng: ${lesson.title}`,
    `Môn học: ${lesson.subject}${lesson.grade ? ` — Khối/Trình độ: ${lesson.grade}` : ""}`,
    "",
    "Nội dung các cảnh:",
  ].join("\n");

  const lines: string[] = [header];
  let total = header.length;

  const contentScenes = (lesson.scenes ?? []).filter((s) => s.kind !== "quiz");
  const scenesToRead = contentScenes.length > 0 ? contentScenes : lesson.scenes ?? [];

  for (let i = 0; i < scenesToRead.length; i += 1) {
    const scene = scenesToRead[i];
    const parts: string[] = [`${i + 1}. [${scene.kind}] ${scene.title}`];
    if (scene.subtitle) parts.push(`   Tóm tắt: ${scene.subtitle}`);
    if (Array.isArray(scene.bullets) && scene.bullets.length > 0) {
      parts.push(`   Ý chính: ${scene.bullets.slice(0, 5).join(" | ")}`);
    }
    if (scene.formula) parts.push(`   Công thức: ${scene.formula}`);
    if (Array.isArray(scene.steps) && scene.steps.length > 0) {
      parts.push(`   Các bước: ${scene.steps.slice(0, 5).join(" -> ")}`);
    }
    if (scene.mindmap?.branches?.length) {
      const mm = scene.mindmap.branches
        .slice(0, 6)
        .map((b) => `${b.label}: ${b.items.slice(0, 3).join(", ")}`)
        .join(" ; ");
      parts.push(`   Sơ đồ: ${mm}`);
    }
    const block = parts.join("\n");
    if (total + block.length + 2 > maxChars) break;
    lines.push(block);
    total += block.length + 2;
  }

  return lines.join("\n");
}

const VI_DIACRITIC_REGEX =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

function isEnglishTarget(language?: string): boolean {
  return (language || "").toLowerCase().startsWith("en");
}

function languageInstruction(language?: string): string {
  if (isEnglishTarget(language)) {
    return "NGÔN NGỮ ĐẦU RA BẮT BUỘC: Toàn bộ câu hỏi, đáp án, thẻ ghi nhớ và giải thích PHẢI viết bằng TIẾNG ANH (English) tự nhiên, chuẩn xác (dù tài liệu gốc viết bằng tiếng Việt hay ngôn ngữ khác). TUYỆT ĐỐI KHÔNG dùng tiếng Việt hay ký tự tiếng Trung (汉字/CJK).";
  }
  return "NGÔN NGỮ ĐẦU RA BẮT BUỘC: Toàn bộ câu hỏi, đáp án, thẻ ghi nhớ và giải thích PHẢI viết bằng TIẾNG VIỆT chuẩn ngữ pháp và tự nhiên (dù tài liệu gốc viết bằng tiếng Anh hay ngôn ngữ khác — hãy diễn đạt thuần Việt tự nhiên, tránh dịch word-by-word kiểu 'gì là...' mà hãy dùng 'Biểu thức nào là...', '...là gì?'). TUYỆT ĐỐI KHÔNG viết cả câu bằng tiếng Anh và KHÔNG dùng ký tự tiếng Trung (汉字/CJK).";
}

function promptLanguageReminder(language?: string): string {
  if (isEnglishTarget(language)) {
    return "\n\n[CRITICAL OUTPUT LANGUAGE]: Write 100% of the output in natural ENGLISH regardless of the source material's language.";
  }
  return "\n\n[NGÔN NGỮ BẮT BUỘC]: Toàn bộ kết quả trả về (câu hỏi, 4 đáp án, giải thích / mặt trước & mặt sau) PHẢI viết hoàn toàn bằng TIẾNG VIỆT có dấu chuẩn xác, kể cả khi tài liệu gốc bên trên là tiếng Anh.";
}

function needsLanguageRetry(questions: QuizQuestion[], targetLanguage?: string): boolean {
  if (questions.length === 0) return false;
  const sampleText = questions
    .slice(0, 5)
    .map((q) => `${q.question} ${q.options.map((o) => o.text).join(" ")}`)
    .join(" ");
  if (isEnglishTarget(targetLanguage)) {
    return VI_DIACRITIC_REGEX.test(sampleText);
  }
  return !VI_DIACRITIC_REGEX.test(sampleText);
}

const QUIZ_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    questions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          question: { type: "string" },
          options: {
            type: "array",
            items: {
              type: "object",
              properties: {
                text: { type: "string" },
                isCorrect: { type: "boolean" },
                explanation: { type: "string" },
              },
              required: ["text", "isCorrect", "explanation"],
            },
          },
        },
        required: ["question", "options"],
      },
    },
  },
  required: ["questions"],
};

const MAX_QUESTIONS_PER_BATCH = 13;

function normalizeQuizBatch(rawQuestions: unknown[]): QuizQuestion[] {
  return rawQuestions
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item) => {
      const qText = typeof item.question === "string" ? item.question.trim() : "";
      const rawOpts = Array.isArray(item.options) ? item.options : [];
      const options: QuizOption[] = rawOpts
        .filter((o): o is Record<string, unknown> => Boolean(o && typeof o === "object"))
        .slice(0, 4)
        .map((o, idx) => ({
          id: `opt-${idx + 1}`,
          text: typeof o.text === "string" ? o.text.trim() : "",
          isCorrect: Boolean(o.isCorrect),
          explanation: typeof o.explanation === "string" ? o.explanation.trim() : undefined,
        }))
        .filter((o) => o.text.length > 0);
      return { question: qText, options };
    })
    .filter(
      (q) =>
        q.question.length > 0 &&
        q.options.length >= 2 &&
        q.options.some((o) => o.isCorrect),
    );
}

function buildAvoidBlock(avoidQuestions: string[]): string {
  if (avoidQuestions.length === 0) return "";
  return `\n\n# Tránh trùng lặp với các câu hỏi đã có:\n${avoidQuestions
    .slice(-35)
    .map((q, idx) => `- ${idx + 1}. ${q.slice(0, 120)}`)
    .join("\n")}`;
}

function splitCountIntoBatches(total: number, maxPerBatch = MAX_QUESTIONS_PER_BATCH): number[] {
  const batchCount = Math.max(1, Math.ceil(total / maxPerBatch));
  const base = Math.floor(total / batchCount);
  const remainder = total % batchCount;
  return Array.from({ length: batchCount }, (_, i) => base + (i < remainder ? 1 : 0));
}

async function requestQuizBatch(
  creds: ProviderCredentials,
  system: string,
  prompt: string,
  batchTarget: number,
  targetLanguage?: string,
  modelOverride?: string,
  signal?: AbortSignal,
): Promise<QuizQuestion[]> {
  const runOnce = async (extraReminder = ""): Promise<QuizQuestion[]> => {
    const result = await generateJson<{ questions?: unknown[] }>(creds, {
      model: modelOverride,
      system,
      prompt: extraReminder ? `${prompt}\n\n${extraReminder}` : prompt,
      schema: QUIZ_SCHEMA,
      temperature: 0.55,
      maxOutputTokens: Math.min(8_000, 900 + batchTarget * 240),
      totalTimeoutMs: Math.min(120_000, 35_000 + batchTarget * 3_000),
      signal,
    });
    const rawQuestions = Array.isArray(result.data?.questions) ? result.data.questions : [];
    return normalizeQuizBatch(rawQuestions).slice(0, batchTarget);
  };

  const first = await runOnce();
  if (needsLanguageRetry(first, targetLanguage) && !signal?.aborted) {
    const retryNote = isEnglishTarget(targetLanguage)
      ? "CORRECTION: Your previous output used Vietnamese. Rewrite 100% in ENGLISH."
      : "SỬA LỖI NGÔN NGỮ: Lần trước bạn đã viết bằng tiếng Anh. BẮT BUỘC phải dịch và viết TOÀN BỘ câu hỏi, đáp án và giải thích bằng TIẾNG VIỆT có dấu!";
    try {
      const retried = await runOnce(retryNote);
      if (retried.length > 0 && !needsLanguageRetry(retried, targetLanguage)) {
        return retried;
      }
    } catch (err) {
      if (signal?.aborted) throw err;
    }
  }
  return first;
}

function appendUniqueQuestions(
  collected: QuizQuestion[],
  seenKeys: Set<string>,
  incoming: QuizQuestion[],
  limit: number,
): void {
  for (const q of incoming) {
    if (collected.length >= limit) break;
    const key = q.question.toLowerCase().replace(/\s+/g, " ").trim();
    if (!key || seenKeys.has(key)) continue;
    seenKeys.add(key);
    collected.push(q);
  }
}

export async function generatePostLessonQuizQuestions(
  creds: ProviderCredentials,
  lesson: Lesson,
  count: number,
  avoidQuestions: string[] = [],
  modelOverride?: string,
  targetLanguage?: string,
  signal?: AbortSignal,
): Promise<QuizQuestion[]> {
  const effectiveLang = targetLanguage || lesson.language;
  const targetCount = Math.min(25, Math.max(3, Math.round(count)));
  const summary = summarizeLessonForStudy(lesson, 5_500);

  const collected: QuizQuestion[] = [];
  const seenKeys = new Set(
    avoidQuestions.map((q) => q.toLowerCase().replace(/\s+/g, " ").trim()).filter(Boolean),
  );
  const avoidList = [...avoidQuestions];

  const batches = splitCountIntoBatches(targetCount);
  const maxAttempts = batches.length + 1;

  for (let attempt = 0; attempt < maxAttempts && collected.length < targetCount; attempt += 1) {
    const remaining = targetCount - collected.length;
    const isTopUp = attempt >= batches.length;
    const batchTarget = isTopUp
      ? Math.min(MAX_QUESTIONS_PER_BATCH, remaining)
      : Math.min(batches[attempt], remaining);

    const system = `Bạn là giáo viên giàu kinh nghiệm đang biên soạn bộ câu hỏi trắc nghiệm ôn tập cho bài học đã giảng.
# Quy tắc bắt buộc
1. Tạo ĐÚNG ${batchTarget} câu hỏi bám sát nội dung bài giảng, kiểm tra mức độ hiểu bản chất và vận dụng.
2. Mỗi câu hỏi có ĐÚNG 4 phương án trả lời, đúng MỘT phương án \`isCorrect: true\`; 3 phương án nhiễu hợp lý, phân bố đáp án đúng đều giữa A, B, C, D.
3. Mỗi phương án có \`explanation\` thật ngắn gọn (1 câu súc tích) vì sao đúng/sai.
4. ${languageInstruction(effectiveLang)}
5. Công thức toán, lý, hóa viết bằng LaTeX bọc dấu $...$ (ví dụ "$f(x) = x^2$"); KHÔNG dùng \\displaystyle hoặc \\textstyle bên trong $...$, và luôn thoát dấu gạch chéo kép (\\\\int, \\\\sum, \\\\lim, \\\\Delta) trong JSON.`;

    const prompt = `Hãy soạn ĐÚNG ${batchTarget} câu hỏi trắc nghiệm dựa trên tóm tắt bài giảng sau:\n\n${summary}${buildAvoidBlock(avoidList)}${promptLanguageReminder(effectiveLang)}`;
    try {
      const batch = await requestQuizBatch(
        creds,
        system,
        prompt,
        batchTarget,
        effectiveLang,
        modelOverride,
        signal,
      );
      const beforeCount = collected.length;
      appendUniqueQuestions(collected, seenKeys, batch, targetCount);
      for (let i = beforeCount; i < collected.length; i += 1) {
        avoidList.push(collected[i].question);
      }
    } catch (err) {
      if (collected.length > 0 && !signal?.aborted) break;
      throw err;
    }
  }

  if (collected.length === 0) {
    throw new Error("AI không tạo được câu hỏi hợp lệ. Vui lòng thử lại.");
  }

  return spreadCorrectAnswers(sanitizeQuizQuestions(collected, effectiveLang));
}

const FLASHCARD_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    flashcards: {
      type: "array",
      items: {
        type: "object",
        properties: {
          category: {
            type: "string",
            enum: ["concept", "formula", "example", "summary"],
          },
          keyword: { type: "string" },
          definition: { type: "string" },
          bullets: {
            type: "array",
            items: { type: "string" },
          },
          formula: { type: "string" },
          explanation: { type: "string" },
        },
        required: ["category", "keyword", "definition", "bullets"],
      },
    },
  },
  required: ["flashcards"],
};

export async function generatePostLessonFlashcards(
  creds: ProviderCredentials,
  lesson: Lesson,
  count: number,
  modelOverride?: string,
  targetLanguage?: string,
  signal?: AbortSignal,
): Promise<LessonFlashcard[]> {
  const effectiveLang = targetLanguage || lesson.language;
  const targetCount = Math.min(30, Math.max(4, Math.round(count)));
  const summary = summarizeLessonForStudy(lesson, 6_500);

  const system = `Bạn là giáo viên đang thiết kế bộ Flashcards (thẻ ghi nhớ hai mặt) ngắn gọn, súc tích, dễ ôn tập cho học sinh.
# Quy tắc bắt buộc
1. Tạo khoảng ${targetCount} thẻ ghi nhớ bao quát các khái niệm cốt lõi, công thức quan trọng, ví dụ điển hình và tổng kết của bài.
2. Mặt trước (\`keyword\`): từ khóa hoặc câu hỏi gợi nhớ ngắn gọn (3-10 từ).
3. Mặt sau:
   - \`definition\`: giải thích/định nghĩa cốt lõi thật ngắn gọn (1-2 câu).
   - \`bullets\`: 2-4 gạch đầu dòng súc tích giúp ghi nhớ nhanh.
   - \`formula\`: công thức LaTeX (bọc dấu $...$ nếu là biểu thức inline hoặc không cần dấu $$ thừa) nếu thẻ thuộc nhóm công thức/định luật; bỏ trống nếu không có.
   - \`explanation\`: ghi chú mẹo nhớ hoặc lưu ý hay nhầm lẫn (1 câu ngắn).
4. ${languageInstruction(effectiveLang)}`;

  const prompt = `Hãy tạo ${targetCount} flashcard ôn tập trọng tâm từ bài giảng sau:\n\n${summary}${promptLanguageReminder(effectiveLang)}`;

  const result = await generateJson<{ flashcards?: unknown[] }>(creds, {
    model: modelOverride,
    system,
    prompt,
    schema: FLASHCARD_SCHEMA,
    temperature: 0.45,
    maxOutputTokens: Math.min(10_000, 1200 + targetCount * 240),
    totalTimeoutMs: Math.min(150_000, 40_000 + targetCount * 3_000),
    signal,
  });

  const rawCards = Array.isArray(result.data?.flashcards) ? result.data.flashcards : [];
  const cards: LessonFlashcard[] = rawCards
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item, idx): LessonFlashcard | null => {
      const keyword = typeof item.keyword === "string" ? item.keyword.trim().slice(0, 160) : "";
      if (!keyword) return null;
      const rawCat = typeof item.category === "string" ? item.category.trim() : "concept";
      const category: LessonFlashcardCategory = LESSON_FLASHCARD_CATEGORIES.includes(
        rawCat as LessonFlashcardCategory,
      )
        ? (rawCat as LessonFlashcardCategory)
        : "concept";
      const definition =
        typeof item.definition === "string" && item.definition.trim()
          ? item.definition.trim().slice(0, 400)
          : undefined;
      const bullets = Array.isArray(item.bullets)
        ? item.bullets
            .filter((b): b is string => typeof b === "string" && b.trim().length > 0)
            .map((b) => b.trim().slice(0, 240))
            .slice(0, 5)
        : [];
      const formula =
        typeof item.formula === "string" && item.formula.trim()
          ? item.formula.trim().slice(0, 500)
          : undefined;
      const explanation =
        typeof item.explanation === "string" && item.explanation.trim()
          ? item.explanation.trim().slice(0, 500)
          : undefined;
      return {
        id: `ai-fc-${Date.now().toString(36)}-${idx + 1}`,
        category,
        keyword,
        definition,
        bullets: bullets.length > 0 ? bullets : definition ? [definition] : [],
        formula,
        explanation,
      };
    })
    .filter((c): c is LessonFlashcard => c !== null)
    .slice(0, 40);

  if (cards.length === 0) {
    throw new Error("AI không tạo được flashcard hợp lệ. Vui lòng thử lại.");
  }

  return cards;
}

/**
 * Shared guard + folder + member lessons lookup for folder-wide study
 * generation routes (`/api/folders/quiz` and `/api/folders/flashcards`).
 */
export async function prepareFolderGeneration(
  request: NextRequest,
  folderId: unknown,
  scope: string,
  maxPerMinute: number,
): Promise<
  | { error: NextResponse }
  | { folder: LessonFolder; lessons: Lesson[]; creds: ProviderCredentials }
> {
  const remote = rejectRemote(request);
  if (remote) return { error: remote };

  const limit = rateLimit(clientKey(request, scope), maxPerMinute, 60_000);
  if (!limit.allowed) {
    return {
      error: NextResponse.json(
        { error: `Quá nhiều yêu cầu. Vui lòng thử lại sau ${limit.retryAfterSeconds}s.` },
        { status: 429, headers: { "retry-after": String(limit.retryAfterSeconds) } },
      ),
    };
  }

  const id = typeof folderId === "string" ? folderId.trim() : "";
  if (!id || !isValidFolderId(id)) {
    return { error: NextResponse.json({ error: "Id thư mục không hợp lệ." }, { status: 400 }) };
  }

  const folder = await readFolder(id);
  if (!folder) {
    return { error: NextResponse.json({ error: "Không tìm thấy thư mục." }, { status: 404 }) };
  }

  const resolved = await Promise.all(
    folder.courseIds.slice(0, MAX_FOLDER_LESSONS).map((cid) => resolveLessonForFolder(cid)),
  );
  const lessons = resolved.filter((item): item is Lesson => item !== null);
  if (lessons.length === 0) {
    return {
      error: NextResponse.json(
        { error: "Thư mục chưa có bài học hợp lệ nào để tạo nội dung ôn tập." },
        { status: 400 },
      ),
    };
  }

  const creds = await resolveProvider();
  const gate = await credentialGate(creds);
  if (gate) {
    return { error: NextResponse.json({ error: gate }, { status: 428 }) };
  }

  return { folder, lessons, creds };
}

/**
 * Splits character budget evenly across up to 5 lessons in a folder so every
 * lesson gets fair representation without overflowing free-tier context limits.
 */
export function summarizeFolderForStudy(lessons: Lesson[], totalMaxChars = 12_500): string {
  const count = Math.max(1, lessons.length);
  const perLessonBudget = Math.max(1_500, Math.floor(totalMaxChars / count));
  return lessons
    .map((lesson, idx) => {
      const header = `=== BÀI ${idx + 1}/${lessons.length} ===`;
      const body = summarizeLessonForStudy(lesson, perLessonBudget - header.length - 4);
      return `${header}\n${body}`;
    })
    .join("\n\n");
}

export async function generateFolderQuizQuestions(
  creds: ProviderCredentials,
  folder: LessonFolder,
  lessons: Lesson[],
  count: number,
  targetLanguage: string,
  avoidQuestions: string[] = [],
  modelOverride?: string,
  signal?: AbortSignal,
): Promise<QuizQuestion[]> {
  const targetCount = Math.min(50, Math.max(3, Math.round(count)));
  const batches = splitCountIntoBatches(targetCount);
  const fullSummary = summarizeFolderForStudy(lessons, 4_800);

  const collected: QuizQuestion[] = [];
  const seenKeys = new Set(
    avoidQuestions.map((q) => q.toLowerCase().replace(/\s+/g, " ").trim()).filter(Boolean),
  );
  const avoidList = [...avoidQuestions];

  // Partition lessons sequentially across planned batches so Batch 1 covers
  // earlier lessons and later batches cover later lessons in order.
  const sliceLessonsForBatch = (batchIdx: number): Lesson[] => {
    if (lessons.length <= 1 || batchIdx >= batches.length) return lessons;
    const start = Math.floor((batchIdx * lessons.length) / batches.length);
    const end = Math.max(start + 1, Math.floor(((batchIdx + 1) * lessons.length) / batches.length));
    return lessons.slice(start, end);
  };

  const maxLessonCharsPerBatch = 4_200;
  const BATCH_CONCURRENCY = 2;

  const buildBatchPrompt = (
    batchTarget: number,
    batchLessons: Lesson[],
    summary: string,
    avoidSnapshot: string[],
    partNote = "",
  ) => {
    const system = `Bạn là giáo viên giàu kinh nghiệm đang biên soạn ĐỀ TRẮC NGHIỆM TỔNG HỢP cho thư mục "${folder.name}".
# Quy tắc bắt buộc
1. Tạo ĐÚNG ${batchTarget} câu hỏi bao quát ĐỀU ${batchLessons.length} bài học được cung cấp dưới đây, sắp xếp theo đúng thứ tự từ Bài 1 đến Bài ${batchLessons.length}.${partNote ? `\n   - ${partNote}` : ""}
2. Mỗi câu hỏi có ĐÚNG 4 phương án trả lời, đúng MỘT phương án \`isCorrect: true\`; 3 phương án nhiễu hợp lý, phân bố đáp án đúng đều giữa A, B, C, D.
3. Mỗi phương án có \`explanation\` thật ngắn gọn (1 câu súc tích) vì sao đúng/sai.
4. ${languageInstruction(targetLanguage)}
5. Công thức toán, lý, hóa viết bằng LaTeX bọc dấu $...$ (ví dụ "$f(x) = x^2$"); KHÔNG dùng \\displaystyle hoặc \\textstyle bên trong $...$, và luôn thoát dấu gạch chéo kép (\\\\int, \\\\sum, \\\\lim, \\\\Delta) trong JSON.`;

    const prompt = `Hãy soạn ĐÚNG ${batchTarget} câu hỏi trắc nghiệm theo thứ tự bài học dựa trên nội dung sau:\n\n${summary}${buildAvoidBlock(avoidSnapshot)}${promptLanguageReminder(targetLanguage)}`;
    return { system, prompt };
  };

  // Run planned batches in parallel waves of 2 to ~halve generation latency
  // while preserving lesson order and gentle free-tier pacing.
  let firstError: unknown = null;
  for (let start = 0; start < batches.length && collected.length < targetCount; start += BATCH_CONCURRENCY) {
    if (signal?.aborted) break;
    const waveIndices = Array.from(
      { length: Math.min(BATCH_CONCURRENCY, batches.length - start) },
      (_, offset) => start + offset,
    );
    const avoidSnapshot = [...avoidList];

    const settled = await Promise.allSettled(
      waveIndices.map((batchIdx) => {
        const batchTarget = batches[batchIdx];
        const batchLessons = sliceLessonsForBatch(batchIdx);
        const summary = summarizeFolderForStudy(batchLessons, maxLessonCharsPerBatch);
        const partNote =
          batches.length > 1
            ? `Đây là Phần ${batchIdx + 1}/${batches.length} — ưu tiên khai thác các ý và góc hỏi riêng biệt để không trùng lặp với phần khác.`
            : "";
        const { system, prompt } = buildBatchPrompt(
          batchTarget,
          batchLessons,
          summary,
          avoidSnapshot,
          partNote,
        );
        return requestQuizBatch(
          creds,
          system,
          prompt,
          batchTarget,
          targetLanguage,
          modelOverride,
          signal,
        );
      }),
    );

    if (signal?.aborted) {
      const abortErr = settled.find((r) => r.status === "rejected")?.reason;
      throw abortErr ?? new DOMException("Aborted", "AbortError");
    }

    for (const outcome of settled) {
      if (outcome.status === "fulfilled") {
        const beforeCount = collected.length;
        appendUniqueQuestions(collected, seenKeys, outcome.value, targetCount);
        for (let i = beforeCount; i < collected.length; i += 1) {
          avoidList.push(collected[i].question);
        }
      } else if (!firstError) {
        firstError = outcome.reason;
      }
    }

    if (collected.length === 0 && firstError) {
      throw firstError;
    }
  }

  // Optional single top-up batch if deduplication/LLM shortfall left fewer questions than requested.
  if (collected.length < targetCount && !signal?.aborted) {
    const remaining = Math.min(MAX_QUESTIONS_PER_BATCH, targetCount - collected.length);
    const { system, prompt } = buildBatchPrompt(remaining, lessons, fullSummary, avoidList);
    try {
      const topUp = await requestQuizBatch(
        creds,
        system,
        prompt,
        remaining,
        targetLanguage,
        modelOverride,
        signal,
      );
      appendUniqueQuestions(collected, seenKeys, topUp, targetCount);
    } catch (err) {
      if (collected.length === 0 || signal?.aborted) throw err;
    }
  }

  if (collected.length === 0) {
    throw new Error("AI không tạo được câu hỏi hợp lệ. Vui lòng thử lại.");
  }

  return spreadCorrectAnswers(sanitizeQuizQuestions(collected, targetLanguage));
}

export async function generateFolderFlashcards(
  creds: ProviderCredentials,
  folder: LessonFolder,
  lessons: Lesson[],
  count: number,
  targetLanguage: string,
  modelOverride?: string,
  signal?: AbortSignal,
): Promise<LessonFlashcard[]> {
  const targetCount = Math.min(30, Math.max(4, Math.round(count)));
  const summary = summarizeFolderForStudy(lessons, 6_500);

  const system = `Bạn là giáo viên đang thiết kế BỘ FLASHCARDS TỔNG HỢP cho thư mục "${folder.name}" gồm ${lessons.length} bài học.
# Quy tắc bắt buộc
1. Tạo khoảng ${targetCount} thẻ ghi nhớ bao quát ĐỀU TẤT CẢ ${lessons.length} bài học (khái niệm cốt lõi, công thức quan trọng, ví dụ điển hình, tổng kết), sắp xếp theo thứ tự từ Bài 1 đến Bài ${lessons.length}.
2. Mặt trước (\`keyword\`): từ khóa hoặc câu hỏi gợi nhớ ngắn gọn (3-10 từ).
3. Mặt sau:
   - \`definition\`: giải thích/định nghĩa cốt lõi thật ngắn gọn (1-2 câu).
   - \`bullets\`: 2-4 gạch đầu dòng súc tích giúp ghi nhớ nhanh.
   - \`formula\`: công thức LaTeX nếu thẻ thuộc nhóm công thức/định luật; bỏ trống nếu không có.
   - \`explanation\`: ghi chú mẹo nhớ hoặc lưu ý hay nhầm lẫn (1 câu ngắn).
4. ${languageInstruction(targetLanguage)}`;

  const prompt = `Hãy tạo ${targetCount} flashcard ôn tập tổng hợp từ ${lessons.length} bài học sau:\n\n${summary}${promptLanguageReminder(targetLanguage)}`;

  const result = await generateJson<{ flashcards?: unknown[] }>(creds, {
    model: modelOverride,
    system,
    prompt,
    schema: FLASHCARD_SCHEMA,
    temperature: 0.45,
    maxOutputTokens: Math.min(10_000, 1200 + targetCount * 240),
    totalTimeoutMs: Math.min(150_000, 40_000 + targetCount * 3_000),
    signal,
  });

  const rawCards = Array.isArray(result.data?.flashcards) ? result.data.flashcards : [];
  const cards: LessonFlashcard[] = rawCards
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item, idx): LessonFlashcard | null => {
      const keyword = typeof item.keyword === "string" ? item.keyword.trim().slice(0, 160) : "";
      if (!keyword) return null;
      const rawCat = typeof item.category === "string" ? item.category.trim() : "concept";
      const category: LessonFlashcardCategory = LESSON_FLASHCARD_CATEGORIES.includes(
        rawCat as LessonFlashcardCategory,
      )
        ? (rawCat as LessonFlashcardCategory)
        : "concept";
      const definition =
        typeof item.definition === "string" && item.definition.trim()
          ? item.definition.trim().slice(0, 400)
          : undefined;
      const bullets = Array.isArray(item.bullets)
        ? item.bullets
            .filter((b): b is string => typeof b === "string" && b.trim().length > 0)
            .map((b) => b.trim().slice(0, 240))
            .slice(0, 5)
        : [];
      const formula =
        typeof item.formula === "string" && item.formula.trim()
          ? item.formula.trim().slice(0, 500)
          : undefined;
      const explanation =
        typeof item.explanation === "string" && item.explanation.trim()
          ? item.explanation.trim().slice(0, 500)
          : undefined;
      return {
        id: `ai-ffc-${Date.now().toString(36)}-${idx + 1}`,
        category,
        keyword,
        definition,
        bullets: bullets.length > 0 ? bullets : definition ? [definition] : [],
        formula,
        explanation,
      };
    })
    .filter((c): c is LessonFlashcard => c !== null)
    .slice(0, 40);

  if (cards.length === 0) {
    throw new Error("AI không tạo được flashcard hợp lệ. Vui lòng thử lại.");
  }

  return cards;
}

const MAX_TRANSLATE_QUIZ_BATCH = 9;
const MAX_TRANSLATE_FLASHCARD_BATCH = 12;

const TRANSLATE_QUIZ_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    title: { type: "string" },
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          question: { type: "string" },
          options: {
            type: "array",
            items: {
              type: "object",
              properties: {
                text: { type: "string" },
                explanation: { type: "string" },
              },
              required: ["text", "explanation"],
            },
          },
        },
        required: ["question", "options"],
      },
    },
  },
  required: ["items"],
};

const TRANSLATE_FLASHCARD_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          keyword: { type: "string" },
          definition: { type: "string" },
          bullets: {
            type: "array",
            items: { type: "string" },
          },
          explanation: { type: "string" },
        },
        required: ["keyword", "definition", "bullets"],
      },
    },
  },
  required: ["items"],
};

/**
 * Translates an existing quiz set's title, questions, options, and explanations
 * into `targetLanguage` while preserving option ordering, `isCorrect` flags, and LaTeX math.
 */
export async function translateQuizQuestions(
  creds: ProviderCredentials,
  title: string,
  questions: QuizQuestion[],
  targetLanguage: "en" | "vi",
  modelOverride?: string,
  signal?: AbortSignal,
): Promise<{ title: string; questions: QuizQuestion[] }> {
  const translated: QuizQuestion[] = [];
  let translatedTitle = title;

  for (let offset = 0; offset < questions.length; offset += MAX_TRANSLATE_QUIZ_BATCH) {
    const chunk = questions.slice(offset, offset + MAX_TRANSLATE_QUIZ_BATCH);
    const includeTitle = offset === 0 && Boolean(title.trim());

    const payload = chunk.map((q) => ({
      question: q.question,
      options: q.options.map((o) => ({
        text: o.text,
        explanation: o.explanation || "",
      })),
    }));

    const system = `Bạn là biên dịch viên học thuật chuyên nghiệp. Hãy dịch chính xác và tự nhiên toàn bộ câu hỏi trắc nghiệm sang ${targetLanguage === "en" ? "TIẾNG ANH (English)" : "TIẾNG VIỆT chuẩn"}.
# Quy tắc bắt buộc
1. Giữ NGUYÊN số lượng câu hỏi (${chunk.length} câu), ĐÚNG thứ tự câu hỏi và ĐÚNG thứ tự các phương án trong mỗi câu.
2. Giữ NGUYÊN mọi công thức toán/lý/hóa trong dấu $...$ (KHÔNG dịch tên biến/hàm toán học, KHÔNG thêm \\displaystyle, giữ nguyên cấu trúc LaTeX chuẩn).
3. ${languageInstruction(targetLanguage)}
4. Dịch thoát ý, tự nhiên theo văn phong học thuật${includeTitle ? "; đồng thời dịch tiêu đề bộ đề sang trường `title`" : ""}.`;

    const prompt = `Dữ liệu cần dịch (${targetLanguage === "en" ? "English" : "Tiếng Việt"}):\n${
      includeTitle ? `Tiêu đề: ${title}\n\n` : ""
    }${JSON.stringify(payload)}${promptLanguageReminder(targetLanguage)}`;

    const runChunk = async (extraNote = "") => {
      const result = await generateJson<{
        title?: unknown;
        items?: unknown[];
      }>(creds, {
        model: modelOverride,
        system,
        prompt: extraNote ? `${prompt}\n\n${extraNote}` : prompt,
        schema: TRANSLATE_QUIZ_SCHEMA,
        temperature: 0.25,
        maxOutputTokens: Math.min(8_000, 800 + chunk.length * 360),
        totalTimeoutMs: Math.min(120_000, 35_000 + chunk.length * 4_000),
        signal,
      });

      const rawItems = Array.isArray(result.data?.items) ? result.data.items : [];
      const merged: QuizQuestion[] = chunk.map((orig, idx) => {
        const rec =
          rawItems[idx] && typeof rawItems[idx] === "object"
            ? (rawItems[idx] as Record<string, unknown>)
            : null;
        const qText =
          rec && typeof rec.question === "string" && rec.question.trim()
            ? rec.question.trim().slice(0, 400)
            : orig.question;
        const rawOpts = rec && Array.isArray(rec.options) ? rec.options : [];
        const options: QuizOption[] = orig.options.map((origOpt, oi) => {
          const oRec =
            rawOpts[oi] && typeof rawOpts[oi] === "object"
              ? (rawOpts[oi] as Record<string, unknown>)
              : null;
          const optText =
            oRec && typeof oRec.text === "string" && oRec.text.trim()
              ? oRec.text.trim().slice(0, 260)
              : origOpt.text;
          const optExp =
            oRec && typeof oRec.explanation === "string" && oRec.explanation.trim()
              ? oRec.explanation.trim().slice(0, 400)
              : origOpt.explanation;
          return {
            id: origOpt.id,
            text: optText,
            isCorrect: origOpt.isCorrect,
            ...(optExp ? { explanation: optExp } : {}),
          };
        });
        return { question: qText, options };
      });

      if (includeTitle && typeof result.data?.title === "string" && result.data.title.trim()) {
        translatedTitle = result.data.title.trim().slice(0, 120);
      }

      return merged;
    };

    let chunkResult = await runChunk();
    if (needsLanguageRetry(chunkResult, targetLanguage) && !signal?.aborted) {
      const retryNote =
        targetLanguage === "en"
          ? "CORRECTION: Rewrite 100% in natural ENGLISH."
          : "SỬA LẠI: Toàn bộ câu hỏi, đáp án và giải thích PHẢI được dịch sang TIẾNG VIỆT có dấu tự nhiên.";
      const retried = await runChunk(retryNote);
      if (retried.length > 0) chunkResult = retried;
    }

    translated.push(...chunkResult);
  }

  return {
    title: translatedTitle,
    questions: sanitizeQuizQuestions(translated, targetLanguage),
  };
}

/**
 * Translates an existing set of AI flashcards into `targetLanguage` while keeping
 * card IDs, categories, and standalone formulas intact.
 */
export async function translateFlashcards(
  creds: ProviderCredentials,
  cards: LessonFlashcard[],
  targetLanguage: "en" | "vi",
  modelOverride?: string,
  signal?: AbortSignal,
): Promise<LessonFlashcard[]> {
  const translated: LessonFlashcard[] = [];

  for (let offset = 0; offset < cards.length; offset += MAX_TRANSLATE_FLASHCARD_BATCH) {
    const chunk = cards.slice(offset, offset + MAX_TRANSLATE_FLASHCARD_BATCH);
    const payload = chunk.map((c) => ({
      keyword: c.keyword,
      definition: c.definition || "",
      bullets: c.bullets,
      explanation: c.explanation || "",
    }));

    const system = `Bạn là biên dịch viên học thuật chuyên nghiệp. Hãy dịch bộ Flashcards sang ${targetLanguage === "en" ? "TIẾNG ANH (English)" : "TIẾNG VIỆT chuẩn"}.
# Quy tắc bắt buộc
1. Giữ NGUYÊN số lượng thẻ (${chunk.length} thẻ) và ĐÚNG thứ tự.
2. Giữ NGUYÊN mọi công thức toán/lý/hóa trong dấu $...$.
3. ${languageInstruction(targetLanguage)}`;

    const prompt = `Dịch ${chunk.length} flashcard sau sang ${targetLanguage === "en" ? "English" : "Tiếng Việt"}:\n${JSON.stringify(payload)}${promptLanguageReminder(targetLanguage)}`;

    const result = await generateJson<{ items?: unknown[] }>(creds, {
      model: modelOverride,
      system,
      prompt,
      schema: TRANSLATE_FLASHCARD_SCHEMA,
      temperature: 0.25,
      maxOutputTokens: Math.min(8_000, 800 + chunk.length * 260),
      totalTimeoutMs: Math.min(120_000, 35_000 + chunk.length * 3_000),
      signal,
    });

    const rawItems = Array.isArray(result.data?.items) ? result.data.items : [];
    for (let idx = 0; idx < chunk.length; idx += 1) {
      const orig = chunk[idx];
      const rec =
        rawItems[idx] && typeof rawItems[idx] === "object"
          ? (rawItems[idx] as Record<string, unknown>)
          : null;
      const keyword =
        rec && typeof rec.keyword === "string" && rec.keyword.trim()
          ? rec.keyword.trim().slice(0, 160)
          : orig.keyword;
      const definition =
        rec && typeof rec.definition === "string" && rec.definition.trim()
          ? rec.definition.trim().slice(0, 400)
          : orig.definition;
      const bullets =
        rec && Array.isArray(rec.bullets)
          ? rec.bullets
              .filter((b): b is string => typeof b === "string" && b.trim().length > 0)
              .map((b) => b.trim().slice(0, 240))
              .slice(0, 5)
          : orig.bullets;
      const explanation =
        rec && typeof rec.explanation === "string" && rec.explanation.trim()
          ? rec.explanation.trim().slice(0, 500)
          : orig.explanation;

      translated.push({
        id: orig.id,
        category: orig.category,
        keyword,
        definition,
        bullets: bullets.length > 0 ? bullets : orig.bullets,
        formula: orig.formula,
        explanation,
      });
    }
  }

  return translated;
}
