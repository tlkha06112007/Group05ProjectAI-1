import { sceneIndexAt, type Lesson, type QuizOption, type QuizQuestion } from "./types.ts";

/**
 * The quiz gate.
 *
 * A quiz slide used to be a slide like any other: the deck reached the end of
 * its duration and moved on, whether or not anyone had answered. In a room that
 * meant the question went past in the time it took to read it, and the answer
 * was never used.
 *
 * The deck now stops at the end of an unanswered quiz and waits. Two pure
 * functions decide where it stops and how long it then waits for the
 * explanation, so the stage only has to wire them to the clock.
 */

/** Seconds of fade-out a slide ends with, so the hold lands on a lit slide. */
const SCENE_FADE = 2;

/** Below this, a slide is too short to hold anywhere useful. */
const MIN_SLIDE = 3;

/**
 * Where the playhead must stop for the quiz at `time`, or `null` when it may
 * run.
 *
 * `answered` holds the ids of the quizzes already answered in this session, so
 * seeking back to one does not re-arm a gate the teacher already passed.
 */
export function quizHold(
  lesson: Lesson,
  time: number,
  answered: ReadonlySet<string>,
): number | null {
  const scene = lesson.scenes[sceneIndexAt(lesson, time)];
  if (scene?.kind !== "quiz" || !scene.quiz || answered.has(scene.id)) return null;
  const end = scene.start + scene.duration;
  if (scene.duration <= MIN_SLIDE) return null;
  return end - SCENE_FADE;
}

/**
 * How long the answered quiz holds the deck for reading, 5 to 10 seconds.
 *
 * `WORDS_PER_SECOND` matches the lesson-length presets: a long explanation needs
 * longer than a short one, but the answer is never held for so long that the
 * room waits on a slide nobody is reading.
 */
const WORDS_PER_SECOND = 3;
const MIN_READ = 5;
const MAX_READ = 10;

export function quizReadSeconds(explanation: string | undefined): number {
  const words = (explanation ?? "").trim().split(/\s+/).filter(Boolean).length;
  const seconds = 2 + words / WORDS_PER_SECOND;
  // Whole seconds: the slide prints this number ("in Ns"), and 8.333…s read as
  // a bug. Rounded up so the hold never undershoots the reading time it promises.
  return Math.min(MAX_READ, Math.max(MIN_READ, Math.ceil(seconds)));
}

export interface QuizTargetOptions {
  /** Whether quizzes should be generated in the lesson. Defaults to true. */
  enabled?: boolean;
  /** "auto" calculates pedagogical defaults based on scene count; "custom" enforces user min/max bounds. */
  mode?: "auto" | "custom";
  /** Minimum number of total questions. Clamped to >= 1. */
  minQuestions?: number;
  /** Maximum number of total questions. Clamped to >= minQuestions. */
  maxQuestions?: number;
  /** Custom checkpoint size per milestone. Default is typically 2 or 3. */
  checkpointSize?: number;
}

export type QuizSettings = QuizTargetOptions;

export const DEFAULT_QUIZ_SETTINGS: Required<QuizTargetOptions> = {
  enabled: true,
  mode: "auto",
  minQuestions: 5,
  maxQuestions: 25,
  checkpointSize: 3,
};

export interface QuizAllocationPlan {
  enabled: boolean;
  /** Number of checkpoint quizzes inserted mid-lesson. */
  checkpointCount: number;
  /** Questions per checkpoint quiz. */
  questionsPerCheckpoint: number;
  /** Total checkpoint questions. */
  checkpointTotal: number;
  /** Target questions for the final closing quiz. */
  finalTarget: number;
  /** Total questions across all checkpoints + final exam. */
  totalQuestions: number;
  /** Pedagogical rationale or summary note. */
  reasoning: string;
}

/**
 * Intelligent algorithm that computes the optimal quiz question allocation
 * across mid-lesson checkpoints and the final closing assessment.
 *
 * It balances pedagogical pacing with user-defined min/max bounds:
 * - Micro lessons (3-5 slides): Avoids question overload; 0 checkpoints and 5-10 final questions.
 * - Standard lessons (6-15 slides): 1 checkpoint mid-way (2-3 questions) + comprehensive closing quiz.
 * - Deep lectures (16+ slides): 2 checkpoints at 1/3 and 2/3 milestones + thorough closing exam.
 */
export function calculateOptimalQuizPlan(
  sceneCount: number,
  options?: QuizTargetOptions,
): QuizAllocationPlan {
  const enabled = options?.enabled !== false;
  if (!enabled) {
    return {
      enabled: false,
      checkpointCount: 0,
      questionsPerCheckpoint: 0,
      checkpointTotal: 0,
      finalTarget: 0,
      totalQuestions: 0,
      reasoning: "Quiz is disabled by user settings.",
    };
  }

  const mode =
    options?.mode ??
    (options?.minQuestions !== undefined || options?.maxQuestions !== undefined
      ? "custom"
      : "auto");

  let defaultCheckpointCount = 0;
  let defaultCheckpointSize = 3;
  let defaultFinalTarget = 10;

  if (sceneCount <= 5) {
    defaultCheckpointCount = 0;
    defaultCheckpointSize = 0;
    defaultFinalTarget = 10;
  } else if (sceneCount <= 15) {
    defaultCheckpointCount = 1;
    defaultCheckpointSize = 3;
    defaultFinalTarget = 15;
  } else {
    defaultCheckpointCount = 2;
    defaultCheckpointSize = 3;
    defaultFinalTarget = 20;
  }

  if (mode === "auto") {
    const checkpointTotal = defaultCheckpointCount * defaultCheckpointSize;
    return {
      enabled: true,
      checkpointCount: defaultCheckpointCount,
      questionsPerCheckpoint: defaultCheckpointSize,
      checkpointTotal,
      finalTarget: defaultFinalTarget,
      totalQuestions: checkpointTotal + defaultFinalTarget,
      reasoning: `Tự động tối ưu cho ${sceneCount} cảnh: ${defaultCheckpointCount} chặng (${defaultCheckpointSize} câu/chặng) + ${defaultFinalTarget} câu tổng kết.`,
    };
  }

  // Custom mode: calculates distribution strictly respecting minQuestions and maxQuestions
  const rawMin =
    typeof options?.minQuestions === "number" && !isNaN(options.minQuestions)
      ? Math.max(1, Math.floor(options.minQuestions))
      : 5;
  const rawMax =
    typeof options?.maxQuestions === "number" && !isNaN(options.maxQuestions)
      ? Math.max(rawMin, Math.floor(options.maxQuestions))
      : Math.max(rawMin, 25);

  const minQ = Math.min(rawMin, rawMax);
  const maxQ = Math.max(rawMin, rawMax);

  let checkpointCount = defaultCheckpointCount;
  if (maxQ <= 4 || sceneCount < 6) {
    checkpointCount = 0;
  } else if (maxQ <= 8 && checkpointCount > 1) {
    checkpointCount = 1;
  }

  const checkpointSize =
    typeof options?.checkpointSize === "number" && options.checkpointSize > 0
      ? Math.floor(options.checkpointSize)
      : checkpointCount > 0
        ? maxQ <= 8
          ? 2
          : 3
        : 0;

  const checkpointTotal = checkpointCount * checkpointSize;

  let finalTarget = defaultFinalTarget;
  if (checkpointTotal + finalTarget > maxQ) {
    finalTarget = Math.max(1, maxQ - checkpointTotal);
  }
  if (checkpointTotal + finalTarget < minQ) {
    finalTarget = Math.max(1, minQ - checkpointTotal);
  }

  finalTarget = Math.max(1, Math.min(maxQ, finalTarget));
  const totalQuestions = checkpointTotal + finalTarget;

  return {
    enabled: true,
    checkpointCount,
    questionsPerCheckpoint: checkpointSize,
    checkpointTotal,
    finalTarget,
    totalQuestions,
    reasoning: `Tuỳ chỉnh [${minQ}–${maxQ} câu]: ${checkpointCount} chặng (${checkpointSize} câu) + ${finalTarget} câu tổng kết (Tổng cộng: ${totalQuestions} câu).`,
  };
}

/**
 * How many questions the closing bank asks.
 * When called without options, preserves original fixed counts for backward compatibility.
 * When called with options, uses calculateOptimalQuizPlan.
 */
export function quizQuestionTarget(sceneCount: number, options?: QuizTargetOptions): number {
  if (!options) {
    if (sceneCount <= 5) return 10;
    if (sceneCount <= 15) return 15;
    return 20;
  }
  return calculateOptimalQuizPlan(sceneCount, options).finalTarget;
}

/**
 * The question list of a quiz scene. Old decks carry one question; every
 * mount reads both shapes through this, so the single-question look is just a
 * bank of one and no renderer needs a second code path.
 */
export function quizQuestionsOf(quiz: {
  question: string;
  options: QuizOption[];
  questions?: Array<{ question: string; options: QuizOption[] }>;
}): Array<{ question: string; options: QuizOption[] }> {
  return quiz.questions?.length ? quiz.questions : [{ question: quiz.question, options: quiz.options }];
}

/**
 * Splits the flat bank response into the checkpoint banks and the closing one.
 *
 * The model answers in one ordered list — the checkpoints first, then the
 * closing questions — because the response schema subset has no nested arrays,
 * so position is the contract. A short answer fills the earlier buckets first,
 * and a missing one is survivable: a deck with fewer questions still plays.
 */
export function splitBankQuestions(
  questions: QuizQuestion[],
  checkpointSizes: number[],
  finalTarget: number,
): { checkpoints: QuizQuestion[][]; final: QuizQuestion[] } {
  const rest = questions.slice();
  const checkpoints = checkpointSizes.map((size) => rest.splice(0, size));
  return { checkpoints, final: rest.slice(0, finalTarget) };
}

/**
 * The closing remark's tier, by ratio rather than by perfection: a 9-of-10 run
 * is an excellent result, not a middling one — the plan's thresholds are 85%
 * and 60%. Lives here, not in the component, so the boundaries are testable
 * and cannot quietly rot back to "perfect score only".
 */
export function quizPraiseTier(
  correct: number,
  total: number,
): "excellent" | "good" | "review" {
  if (correct * 100 >= total * 85) return "excellent";
  if (correct * 100 >= total * 60) return "good";
  return "review";
}

/**
 * Keeps the correct answer out of a single position.
 *
 * A real 18-question run put every correct answer first — a bank anyone can
 * beat by always pressing A, and a wrong signal for self-checking. Each
 * question's options are rotated so the correct one lands on `index % len`;
 * the texts move as a block, so wording and explanations survive untouched.
 * Applied only to model-generated banks (the route), never in coerceLesson:
 * rotating an imported hand-authored question ("Cả A và B" style) would
 * change what its options mean.
 */
export function spreadCorrectAnswers(questions: QuizQuestion[]): QuizQuestion[] {
  return questions.map((question, index) => {
    const { options } = question;
    if (options.length < 2) return question;
    const correct = options.findIndex((option) => option.isCorrect);
    if (correct < 0) return question;
    const target = index % options.length;
    if (correct === target) return question;
    const shift = (correct - target + options.length) % options.length;
    return { ...question, options: options.map((_, i) => options[(i + shift) % options.length]) };
  });
}

/**
 * Regular expressions to detect and purge Han (Chinese), Japanese kana, Korean hangul,
 * and CJK symbols / punctuation (such as 【, 】, 、, 。, ：, etc.) from quizzes.
 */
export const CJK_CHAR_REGEX =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303f\uff01-\uff60]/u;
export const CJK_RUN_GLOBAL =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303f\uff01-\uff60]+/gu;

/**
 * Normalizes fullwidth CJK punctuation marks into standard Latin/Vietnamese punctuation.
 */
function normalizeCjkPunctuation(text: string): string {
  return text
    .replace(/：/g, ": ")
    .replace(/，/g, ", ")
    .replace(/？/g, "? ")
    .replace(/！/g, "! ")
    .replace(/；/g, "; ")
    .replace(/（/g, " (")
    .replace(/）/g, ") ")
    .replace(/[【〔《「『]/g, "[")
    .replace(/[】〕》」』]/g, "]")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/、/g, ", ")
    .replace(/。/g, ". ");
}

function isCjkLesson(language?: string | null): boolean {
  const code = (language ?? "").trim().toLowerCase();
  return code === "zh-cn" || code === "zh" || code === "ja" || code === "ko";
}

function isVietnameseLesson(language?: string | null): boolean {
  const code = (language ?? "").trim().toLowerCase();
  return !code || code === "vi" || code.startsWith("vi-");
}

/**
 * Cleans generic quiz text: translates common Chinese markers, purges all CJK characters,
 * normalizes whitespace, and preserves standard Vietnamese and English technical terms
 * (e.g. overflow, carry, register, signed, unsigned, bit).
 */
export function cleanQuizText(
  text: string | undefined | null,
  fallback = "",
  language?: string | null,
): string {
  if (!text || typeof text !== "string") return fallback;
  if (isCjkLesson(language)) return text.trim() || fallback;
  let str = normalizeCjkPunctuation(text.trim());
  if (!CJK_CHAR_REGEX.test(str)) {
    return str.replace(/\s{2,}/g, " ").trim() || fallback;
  }

  // Strip all CJK runs
  str = str.replace(CJK_RUN_GLOBAL, " ");
  str = str
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([.,!?:;])/g, "$1")
    .trim();

  return str || fallback;
}

/**
 * Sanitizes a quiz question:
 * - Translates common Chinese question patterns into Vietnamese (for vi lessons) or English (for non-vi lessons).
 * - Strips any Han / CJK characters completely (unless the lesson itself is in Chinese/Japanese/Korean).
 * - Preserves English computer science terms (e.g. overflow, carry, register, signed, unsigned, bit).
 * - Falls back to a clean question in the lesson's language if stripped text is too short.
 */
export function cleanQuizQuestion(
  question: string | undefined | null,
  index?: number,
  language?: string | null,
): string {
  const isVi = isVietnameseLesson(language);
  const fallback = isVi
    ? `Câu hỏi kiểm tra kiến thức${index ? ` ${index}` : ""}:`
    : `Knowledge check question${index ? ` ${index}` : ""}:`;
  if (!question || typeof question !== "string") return fallback;
  if (isCjkLesson(language)) return question.trim() || fallback;

  let text = normalizeCjkPunctuation(question.trim());

  if (CJK_CHAR_REGEX.test(text)) {
    const questionReplacements: [RegExp, string][] = isVi
      ? [
          [/^(?:问题|题目|题|选择题|单选题|多选题)[0-9:：.\s]*/u, ""],
          [/^(?:关于|有关)\s*/gu, "Về "],
          [/下列说法中?(?:正确| đúng)的是[?？:：\s]*/gu, "Nhận định nào sau đây là chính xác? "],
          [/下列说法中?(?:错误| sai)的是[?？:：\s]*/gu, "Nhận định nào sau đây là không chính xác? "],
          [/下列(?:哪个|哪项|哪一个|哪一项)\s*/gu, "Phương án nào sau đây "],
          [/下列\s*/gu, "Các "],
          [/什么是\s*/gu, "Khái niệm nào là "],
          [/正确的是[?？\s]*/gu, "là chính xác? "],
          [/错误的是[?？\s]*/gu, "là không chính xác? "],
          [/选项\s*([A-Da-d])/gu, "phương án $1"],
        ]
      : [
          [/^(?:问题|题目|题|选择题|单选题|多选题)[0-9:：.\s]*/u, ""],
          [/^(?:关于|有关)\s*/gu, "Regarding "],
          [/下列说法中?正确的是[?？:：\s]*/gu, "Which of the following statements is correct? "],
          [/下列说法中?错误的是[?？:：\s]*/gu, "Which of the following statements is incorrect? "],
          [/下列(?:哪个|哪项|哪一个|哪一项)\s*/gu, "Which of the following "],
          [/下列\s*/gu, "Which "],
          [/什么是\s*/gu, "What is "],
          [/正确的是[?？\s]*/gu, "is correct? "],
          [/错误的是[?？\s]*/gu, "is incorrect? "],
          [/选项\s*([A-Da-d])/gu, "option $1"],
        ];

    for (const [regex, repl] of questionReplacements) {
      text = text.replace(regex, repl);
    }

    // Strip remaining CJK characters
    text = text.replace(CJK_RUN_GLOBAL, " ");
    text = text
      .replace(/\s{2,}/g, " ")
      .replace(/\s+([.,!?:;])/g, "$1")
      .trim();
  }

  if (text.length < 5) {
    return fallback;
  }

  return text;
}

/**
 * Sanitizes an option text (A, B, C, D):
 * - Removes leading redundant labels like "A.", "选项A:", "A、".
 * - Translates common Chinese option phrases into Vietnamese (for vi) or English (for non-vi).
 * - Strips all CJK characters (unless the lesson itself is in CJK).
 * - Preserves English technical terms (overflow, carry, register, signed, unsigned, bit).
 * - Falls back to "Phương án X" / "Option X" if the result is blank.
 */
export function cleanQuizOptionText(
  text: string | undefined | null,
  optionIndex?: number,
  language?: string | null,
): string {
  const letter = String.fromCharCode(65 + (optionIndex ?? 0));
  const isVi = isVietnameseLesson(language);
  const fallback = isVi ? `Phương án ${letter}` : `Option ${letter}`;
  if (!text || typeof text !== "string") return fallback;
  if (isCjkLesson(language)) return text.trim() || fallback;

  let str = normalizeCjkPunctuation(text.trim());

  // Remove redundant leading option letters / labels
  str = str.replace(/^(?:选项|Option)\s*[A-Da-d][\s:：.、-]*/i, "");
  str = str.replace(/^[A-Da-d][\s:：.、-]+/, "");

  if (CJK_CHAR_REGEX.test(str)) {
    const optionReplacements: [RegExp, string][] = isVi
      ? [
          [/^正确[。!.]*$/u, "Chính xác"],
          [/^错误[。!.]*$/u, "Sai"],
          [/^是的[。!.]*$/u, "Đúng"],
          [/^不是[。!.]*$/u, "Không đúng"],
          [/^以上都对[。!.]*$|^以上皆是[。!.]*$|^以上说法都正确[。!.]*$/u, "Tất cả các phương án trên đều đúng"],
          [/^以上都错[。!.]*$|^以上皆非[。!.]*$|^以上说法都错误[。!.]*$/u, "Tất cả các phương án trên đều sai"],
          [/^A和B都对[。!.]*$/u, "Cả A và B đều đúng"],
          [/^无法确定[。!.]*$/u, "Không thể xác định"],
          [/正确/gu, "Đúng"],
          [/错误/gu, "Sai"],
        ]
      : [
          [/^正确[。!.]*$/u, "True"],
          [/^错误[。!.]*$/u, "False"],
          [/^是的[。!.]*$/u, "Yes"],
          [/^不是[。!.]*$/u, "No"],
          [/^以上都对[。!.]*$|^以上皆是[。!.]*$|^以上说法都正确[。!.]*$/u, "All of the above"],
          [/^以上都错[。!.]*$|^以上皆非[。!.]*$|^以上说法都错误[。!.]*$/u, "None of the above"],
          [/^A和B都对[。!.]*$/u, "Both A and B"],
          [/^无法确定[。!.]*$/u, "Cannot be determined"],
          [/正确/gu, "Correct"],
          [/错误/gu, "Incorrect"],
        ];

    for (const [regex, repl] of optionReplacements) {
      str = str.replace(regex, repl);
    }

    str = str.replace(CJK_RUN_GLOBAL, " ");
    str = str
      .replace(/\s{2,}/g, " ")
      .replace(/\s+([.,!?:;])/g, "$1")
      .trim();
  }

  if (str.length < 1) {
    return fallback;
  }

  return str;
}

/**
 * Detects and purges Chinese / Han / CJK characters that leak into quiz explanations
 * from multilingual LLMs (such as Qwen, DeepSeek, GLM, etc.).
 *
 * Ensures explanations always match the lesson's target language (pure Vietnamese for "vi",
 * pure English for "en"/non-vi) and contain zero leaked CJK characters.
 */
export function cleanQuizExplanation(
  explanation: string | undefined | null,
  isCorrect?: boolean,
  optionText?: string,
  language?: string | null,
): string {
  const isVi = isVietnameseLesson(language);
  const cleanOpt = cleanQuizOptionText(optionText, 0, language);

  if (!explanation || typeof explanation !== "string") {
    if (optionText) {
      if (isVi) {
        return isCorrect
          ? `Chính xác! "${cleanOpt}" là phương án đúng.`
          : `Chưa chính xác. Đáp án đúng là: "${cleanOpt}".`;
      }
      return isCorrect
        ? `Correct! "${cleanOpt}" is the right answer.`
        : `Not quite right. The correct answer is: "${cleanOpt}".`;
    }
    if (isVi) {
      return isCorrect
        ? "Chính xác! Bạn đã chọn đúng phương án."
        : "Chưa chính xác. Hãy xem lại kiến thức ở các slide trước nhé!";
    }
    return isCorrect
      ? "Correct! You chose the right answer."
      : "Not quite right. Please review the concepts from the previous slides.";
  }

  if (isCjkLesson(language)) {
    return explanation.trim();
  }

  let text = normalizeCjkPunctuation(explanation.trim());

  if (!CJK_CHAR_REGEX.test(text)) {
    return text.replace(/\s{2,}/g, " ").trim();
  }

  // 1. Convert common Chinese quiz explanation markers to the target language
  const replacements: [RegExp, string][] = isVi
    ? [
        [/^(?:正确|回答正确|正确答案|正确选项)[.。:：,，\s]*/u, "Chính xác. "],
        [/^(?:错误|回答错误|错误答案|错误选项)[.。:：,，\s]*/u, "Chưa chính xác. "],
        [/^(?:解析|解释|原因)[.。:：,，\s]*/u, "Lời giải: "],
        [/^(?:注意|提示)[.。:：,，\s]*/u, "Lưu ý: "],
        [/(?<=\s|^)因为\s*/gu, "Bởi vì "],
        [/(?<=\s|^)所以\s*/gu, "Do đó "],
        [/(?<=\s|^)答案是\s*/gu, "Đáp án là "],
        [/(?<=\s|^)这是因为\s*/gu, "Đây là vì "],
        [/(?<=\s|^)不对[.。,!，\s]*/gu, "Không đúng. "],
        [/(?<=\s|^)是的[.。,!，\s]*/gu, "Đúng vậy. "],
        [/选项\s*([A-Da-d])/gu, "phương án $1"],
        [/([A-Da-d])\s*选项/gu, "phương án $1"],
      ]
    : [
        [/^(?:正确|回答正确|正确答案|正确选项)[.。:：,，\s]*/u, "Correct. "],
        [/^(?:错误|回答错误|错误答案|错误选项)[.。:：,，\s]*/u, "Not quite right. "],
        [/^(?:解析|解释|原因)[.。:：,，\s]*/u, "Explanation: "],
        [/^(?:注意|提示)[.。:：,，\s]*/u, "Note: "],
        [/(?<=\s|^)因为\s*/gu, "Because "],
        [/(?<=\s|^)所以\s*/gu, "Therefore "],
        [/(?<=\s|^)答案是\s*/gu, "The answer is "],
        [/(?<=\s|^)这是因为\s*/gu, "This is because "],
        [/(?<=\s|^)不对[.。,!，\s]*/gu, "Incorrect. "],
        [/(?<=\s|^)是的[.。,!，\s]*/gu, "Yes. "],
        [/选项\s*([A-Da-d])/gu, "option $1"],
        [/([A-Da-d])\s*选项/gu, "option $1"],
      ];

  for (const [regex, repl] of replacements) {
    text = text.replace(regex, repl);
  }

  // Count remaining CJK characters vs total non-whitespace length
  const cjkChars = (text.match(CJK_RUN_GLOBAL) || []).reduce((acc, match) => acc + match.length, 0);
  const nonSpaceLen = text.replace(/\s+/g, "").length;

  // 2. If the explanation was predominantly Chinese (> 20% CJK characters):
  // Stripping would leave incomprehensible fragments. Replace with a clean fallback!
  if (nonSpaceLen > 0 && cjkChars / nonSpaceLen > 0.2) {
    if (optionText) {
      if (isVi) {
        return isCorrect
          ? `Chính xác! "${cleanOpt}" là phương án hoàn toàn chính xác.`
          : `Chưa chính xác. Đáp án đúng của câu này là: "${cleanOpt}".`;
      }
      return isCorrect
        ? `Correct! "${cleanOpt}" is the right answer.`
        : `Not quite right. The correct answer is: "${cleanOpt}".`;
    }
    if (isVi) {
      return isCorrect
        ? "Chính xác! Bạn đã nắm rất vững kiến thức này."
        : "Chưa chính xác. Bạn hãy ôn lại phần lý thuyết ở các slide trước nhé.";
    }
    return isCorrect
      ? "Correct! You have a solid grasp of this concept."
      : "Not quite right. Review the previous slides to reinforce this concept.";
  }

  // 3. Otherwise, strip isolated remaining CJK characters and normalize whitespace
  text = text.replace(CJK_RUN_GLOBAL, " ");
  text = text.replace(/\s{2,}/g, " ").replace(/\s+([.,!?:;])/g, "$1").trim();

  // If text became too short after stripping
  if (text.length < 5) {
    if (optionText) {
      if (isVi) {
        return isCorrect
          ? `Chính xác! "${cleanOpt}" là phương án đúng.`
          : `Chưa đúng. Đáp án chính xác là: "${cleanOpt}".`;
      }
      return isCorrect
        ? `Correct! "${cleanOpt}" is the right answer.`
        : `Not quite right. The correct answer is: "${cleanOpt}".`;
    }
    if (isVi) {
      return isCorrect ? "Chính xác!" : "Chưa chính xác.";
    }
    return isCorrect ? "Correct!" : "Not quite right.";
  }

  return text;
}

/**
 * Sanitizes a full QuizQuestion object:
 * - Purges all CJK characters from question, options (texts and explanations) for non-CJK lessons.
 * - Guarantees clean output matching the lesson language (Vietnamese for "vi", English for "en").
 * - Preserves computer science English technical terms.
 */
export function sanitizeQuizQuestion<T extends { question: string; options: QuizOption[] }>(
  q: T,
  questionIndex?: number,
  language?: string | null,
): T {
  const cleanQ = cleanQuizQuestion(q.question, questionIndex, language);
  let seenCorrect = false;
  const rawOptions = Array.isArray(q.options) ? q.options : [];
  const cleanOptions = rawOptions.map((opt, optIdx) => {
    const isCorrect = Boolean(opt.isCorrect) && !seenCorrect;
    if (isCorrect) seenCorrect = true;
    const cleanText = cleanQuizOptionText(opt.text, optIdx, language);
    return {
      ...opt,
      text: cleanText,
      isCorrect,
      explanation: cleanQuizExplanation(opt.explanation, isCorrect, cleanText, language),
    };
  });

  // Ensure at least one correct option exists if options are provided
  if (cleanOptions.length > 0 && !seenCorrect) {
    cleanOptions[0].isCorrect = true;
    cleanOptions[0].explanation = cleanQuizExplanation(
      cleanOptions[0].explanation,
      true,
      cleanOptions[0].text,
      language,
    );
  }

  return {
    ...q,
    question: cleanQ,
    options: cleanOptions,
  };
}

/**
 * Sanitizes an array of QuizQuestions.
 */
export function sanitizeQuizQuestions(
  questions: QuizQuestion[],
  language?: string | null,
): QuizQuestion[] {
  return questions.map((q, idx) => sanitizeQuizQuestion(q, idx + 1, language));
}


