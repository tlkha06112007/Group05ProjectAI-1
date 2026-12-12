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
    `Ngôn ngữ bài giảng: ${lesson.language || "vi"}`,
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

function languageInstruction(language?: string): string {
  const isEn = (language || "").toLowerCase().startsWith("en");
  if (isEn) {
    return "Toàn bộ nội dung PHẢI viết bằng tiếng Anh (English) tự nhiên, chuẩn xác. TUYỆT ĐỐI KHÔNG dùng ký tự tiếng Trung (汉字/CJK).";
  }
  return "Toàn bộ nội dung PHẢI viết bằng tiếng Việt chuẩn, có thể giữ nguyên thuật ngữ tiếng Anh chuyên ngành khi cần. TUYỆT ĐỐI KHÔNG dùng ký tự tiếng Trung (汉字/CJK).";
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

export async function generatePostLessonQuizQuestions(
  creds: ProviderCredentials,
  lesson: Lesson,
  count: number,
  avoidQuestions: string[] = [],
  modelOverride?: string,
): Promise<QuizQuestion[]> {
  const targetCount = Math.min(25, Math.max(3, Math.round(count)));
  const summary = summarizeLessonForStudy(lesson);
  const avoidBlock =
    avoidQuestions.length > 0
      ? `\n\n# Tránh trùng lặp với các câu hỏi đã có:\n${avoidQuestions
          .slice(0, 15)
          .map((q, idx) => `- ${idx + 1}. ${q.slice(0, 120)}`)
          .join("\n")}`
      : "";

  const system = `Bạn là giáo viên giàu kinh nghiệm đang biên soạn bộ câu hỏi trắc nghiệm ôn tập cho bài học đã giảng.
# Quy tắc bắt buộc
1. Tạo ĐÚNG ${targetCount} câu hỏi bám sát nội dung bài giảng, kiểm tra mức độ hiểu bản chất và vận dụng (không hỏi vẹt chi tiết vụn).
2. Mỗi câu hỏi có ĐÚNG 4 phương án trả lời, đúng MỘT phương án \`isCorrect: true\`; 3 phương án nhiễu phải hợp lý. Phân bố vị trí đáp án đúng đều giữa A, B, C, D.
3. Mỗi phương án đều có \`explanation\` (1-2 câu) giải thích rõ vì sao đúng hoặc sai.
4. ${languageInstruction(lesson.language)}
5. Công thức toán, lý, hóa, biểu thức PHẢI viết bằng LaTeX bọc dấu $...$ (ví dụ "$f(x) = x^2$").`;

  const prompt = `Hãy soạn ${targetCount} câu hỏi trắc nghiệm dựa trên tóm tắt bài giảng sau:\n\n${summary}${avoidBlock}`;

  const result = await generateJson<{ questions?: unknown[] }>(creds, {
    model: modelOverride,
    system,
    prompt,
    schema: QUIZ_SCHEMA,
    temperature: 0.55,
    maxOutputTokens: Math.min(14_000, 1600 + targetCount * 360),
    totalTimeoutMs: Math.min(180_000, 45_000 + targetCount * 4_000),
  });

  const rawQuestions = Array.isArray(result.data?.questions) ? result.data.questions : [];
  const normalized: QuizQuestion[] = rawQuestions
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
    )
    .slice(0, targetCount);

  if (normalized.length === 0) {
    throw new Error("AI không tạo được câu hỏi hợp lệ. Vui lòng thử lại.");
  }

  return spreadCorrectAnswers(sanitizeQuizQuestions(normalized, lesson.language));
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
): Promise<LessonFlashcard[]> {
  const targetCount = Math.min(30, Math.max(4, Math.round(count)));
  const summary = summarizeLessonForStudy(lesson);

  const system = `Bạn là giáo viên đang thiết kế bộ Flashcards (thẻ ghi nhớ hai mặt) ngắn gọn, súc tích, dễ ôn tập cho học sinh.
# Quy tắc bắt buộc
1. Tạo khoảng ${targetCount} thẻ ghi nhớ bao quát các khái niệm cốt lõi, công thức quan trọng, ví dụ điển hình và tổng kết của bài.
2. Mặt trước (\`keyword\`): từ khóa hoặc câu hỏi gợi nhớ ngắn gọn (3-10 từ).
3. Mặt sau:
   - \`definition\`: giải thích/định nghĩa cốt lõi thật ngắn gọn (1-2 câu).
   - \`bullets\`: 2-4 gạch đầu dòng súc tích giúp ghi nhớ nhanh.
   - \`formula\`: công thức LaTeX (bọc dấu $...$ nếu là biểu thức inline hoặc không cần dấu $$ thừa) nếu thẻ thuộc nhóm công thức/định luật; bỏ trống nếu không có.
   - \`explanation\`: ghi chú mẹo nhớ hoặc lưu ý hay nhầm lẫn (1 câu ngắn).
4. ${languageInstruction(lesson.language)}`;

  const prompt = `Hãy tạo ${targetCount} flashcard ôn tập trọng tâm từ bài giảng sau:\n\n${summary}`;

  const result = await generateJson<{ flashcards?: unknown[] }>(creds, {
    model: modelOverride,
    system,
    prompt,
    schema: FLASHCARD_SCHEMA,
    temperature: 0.45,
    maxOutputTokens: Math.min(12_000, 1400 + targetCount * 280),
    totalTimeoutMs: Math.min(180_000, 45_000 + targetCount * 3_500),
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
