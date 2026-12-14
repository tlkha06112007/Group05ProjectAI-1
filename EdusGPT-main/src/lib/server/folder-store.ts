import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {
  FOLDER_COLORS,
  isFolderColor,
  MAX_FOLDER_LESSONS,
  type FolderColor,
  type LessonFolder,
} from "../lesson/folder-types.ts";
import { SAMPLE_LESSONS } from "../lesson/sample-lesson.ts";
import {
  LESSON_FLASHCARD_CATEGORIES,
  type Lesson,
  type LessonFlashcard,
  type LessonFlashcardCategory,
  type QuizOption,
  type QuizQuestion,
  type QuizSet,
  type QuizSetTranslation,
} from "../lesson/types.ts";
import { isValidCourseId, readCourse } from "./course-store.ts";
import { decryptText, encryptText, isEncryptedPayload } from "./crypto-vault.ts";

export const FOLDERS_FILE = path.join(process.cwd(), "data", "folders.json");

const FOLDER_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,80}$/i;

export function isValidFolderId(id: string): boolean {
  return FOLDER_ID_PATTERN.test(id) && !id.includes("..");
}

let mutationQueue: Promise<void> = Promise.resolve();

function runSerialized<T>(fn: () => Promise<T>): Promise<T> {
  const result = mutationQueue.then(fn, fn);
  mutationQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value.trim() : fallback;
}

function coerceQuestionList(rawQuestions: unknown): QuizQuestion[] {
  if (!Array.isArray(rawQuestions)) return [];
  const questions: QuizQuestion[] = [];
  for (const rq of rawQuestions) {
    if (!rq || typeof rq !== "object") continue;
    const qObj = rq as Record<string, unknown>;
    const qText = asString(qObj.question).slice(0, 400);
    const rawOpts = Array.isArray(qObj.options) ? qObj.options : [];
    const options: QuizOption[] = [];
    for (let oi = 0; oi < rawOpts.length && options.length < 4; oi += 1) {
      const ro = rawOpts[oi];
      if (!ro || typeof ro !== "object") continue;
      const oObj = ro as Record<string, unknown>;
      const text = asString(oObj.text).slice(0, 260);
      if (!text) continue;
      options.push({
        id: asString(oObj.id) || `opt-${oi + 1}`,
        text,
        isCorrect: Boolean(oObj.isCorrect),
        explanation: asString(oObj.explanation).slice(0, 400) || undefined,
      });
    }
    if (qText && options.length >= 2 && options.some((o) => o.isCorrect)) {
      questions.push({ question: qText, options });
    }
    if (questions.length >= 50) break;
  }
  return questions;
}

function coerceQuizSetTranslations(
  raw: unknown,
): Partial<Record<"en" | "vi", QuizSetTranslation>> | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  const out: Partial<Record<"en" | "vi", QuizSetTranslation>> = {};
  for (const lang of ["en", "vi"] as const) {
    const entry = obj[lang];
    if (!entry || typeof entry !== "object") continue;
    const rec = entry as Record<string, unknown>;
    const questions = coerceQuestionList(rec.questions);
    if (questions.length === 0) continue;
    const title = asString(rec.title).slice(0, 120);
    out[lang] = {
      ...(title ? { title } : {}),
      questions,
    };
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function coerceFlashcardTranslations(
  raw: unknown,
): Partial<Record<"en" | "vi", LessonFlashcard[]>> | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  const out: Partial<Record<"en" | "vi", LessonFlashcard[]>> = {};
  for (const lang of ["en", "vi"] as const) {
    const cards = coerceFlashcards(obj[lang]);
    if (cards.length > 0) {
      out[lang] = cards;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function coerceQuizSets(raw: unknown): QuizSet[] {
  if (!Array.isArray(raw)) return [];
  const sets: QuizSet[] = [];
  for (let i = 0; i < raw.length && sets.length < 30; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const id = asString(obj.id) || `fqset-${i + 1}`;
    const title = asString(obj.title).slice(0, 120);
    const createdAt = asString(obj.createdAt) || new Date().toISOString();
    const rawSetLang = asString(obj.language);
    const language: "en" | "vi" | undefined =
      rawSetLang === "en" || rawSetLang === "vi" ? rawSetLang : undefined;
    const questions = coerceQuestionList(obj.questions);
    const translations = coerceQuizSetTranslations(obj.translations);
    if (questions.length > 0) {
      sets.push({
        id,
        title: title || `Quiz #${sets.length + 1}`,
        createdAt,
        ...(language ? { language } : {}),
        questions,
        ...(translations ? { translations } : {}),
      });
    }
  }
  return sets;
}

function coerceFlashcards(raw: unknown): LessonFlashcard[] {
  if (!Array.isArray(raw)) return [];
  const cards: LessonFlashcard[] = [];
  for (let i = 0; i < raw.length && cards.length < 40; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const keyword = asString(obj.keyword).slice(0, 160);
    if (!keyword) continue;
    const rawCat = asString(obj.category, "concept");
    const category: LessonFlashcardCategory = (
      LESSON_FLASHCARD_CATEGORIES as readonly string[]
    ).includes(rawCat)
      ? (rawCat as LessonFlashcardCategory)
      : "concept";
    const definition = asString(obj.definition).slice(0, 400) || undefined;
    const bullets = Array.isArray(obj.bullets)
      ? obj.bullets
          .map((b) => asString(b).slice(0, 240))
          .filter(Boolean)
          .slice(0, 5)
      : [];
    const formula = asString(obj.formula).slice(0, 500) || undefined;
    const explanation = asString(obj.explanation).slice(0, 500) || undefined;
    cards.push({
      id: asString(obj.id) || `ffc-${i + 1}`,
      category,
      keyword,
      definition,
      bullets: bullets.length > 0 ? bullets : definition ? [definition] : [],
      formula,
      explanation,
    });
  }
  return cards;
}

export function coerceFolder(raw: unknown): LessonFolder | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const id = asString(obj.id);
  const name = asString(obj.name).slice(0, 100);
  if (!id || !isValidFolderId(id) || !name) return null;

  const rawCourseIds = Array.isArray(obj.courseIds) ? obj.courseIds : [];
  const seen = new Set<string>();
  const courseIds: string[] = [];
  for (const rawCid of rawCourseIds) {
    const cid = asString(rawCid);
    if (!cid || !isValidCourseId(cid) || seen.has(cid)) continue;
    seen.add(cid);
    courseIds.push(cid);
    if (courseIds.length >= MAX_FOLDER_LESSONS) break;
  }

  const color: FolderColor = isFolderColor(obj.color) ? obj.color : FOLDER_COLORS[0];
  const rawLang = asString(obj.language);
  const language: "en" | "vi" | undefined =
    rawLang === "en" || rawLang === "vi" ? rawLang : undefined;

  const flashcardTranslations = coerceFlashcardTranslations(obj.flashcardTranslations);
  const now = new Date().toISOString();
  return {
    id,
    name,
    description: asString(obj.description).slice(0, 240) || undefined,
    color,
    language,
    courseIds,
    quizSets: coerceQuizSets(obj.quizSets),
    flashcards: coerceFlashcards(obj.flashcards),
    ...(flashcardTranslations ? { flashcardTranslations } : {}),
    createdAt: asString(obj.createdAt) || now,
    updatedAt: asString(obj.updatedAt) || now,
  };
}

function parseFoldersJson(plainJson: string): LessonFolder[] {
  const parsed = JSON.parse(plainJson) as unknown;
  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as { folders?: unknown[] }).folders)
      ? (parsed as { folders: unknown[] }).folders
      : [];
  return list
    .map(coerceFolder)
    .filter((folder): folder is LessonFolder => folder !== null);
}

async function readRawWithStatus(): Promise<{ folders: LessonFolder[]; needsEncryption: boolean }> {
  try {
    const raw = await fs.readFile(FOLDERS_FILE, "utf8");
    const encrypted = isEncryptedPayload(raw);
    const plain = decryptText(raw);
    return {
      folders: parseFoldersJson(plain),
      needsEncryption: !encrypted,
    };
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === "ENOENT") return { folders: [], needsEncryption: false };
    throw err;
  }
}

async function readAllUnsafe(): Promise<LessonFolder[]> {
  const { folders } = await readRawWithStatus();
  return folders;
}

async function readAllAndMigrate(): Promise<LessonFolder[]> {
  const { folders, needsEncryption } = await readRawWithStatus();
  if (!needsEncryption) return folders;
  return runSerialized(async () => {
    const current = await readRawWithStatus();
    if (current.needsEncryption) {
      await writeAllUnsafe(current.folders);
    }
    return current.folders;
  });
}

async function writeAllUnsafe(folders: LessonFolder[]): Promise<void> {
  await fs.mkdir(path.dirname(FOLDERS_FILE), { recursive: true });
  const tmp = `${FOLDERS_FILE}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  const plainJson = JSON.stringify({ folders }, null, 2);
  const encryptedPayload = encryptText(plainJson);
  await fs.writeFile(tmp, `${encryptedPayload}\n`, "utf8");
  await fs.rename(tmp, FOLDERS_FILE);
}

/** Resolves a course id from saved server courses OR bundled sample lessons. */
export async function resolveLessonForFolder(courseId: string): Promise<Lesson | null> {
  if (!isValidCourseId(courseId)) return null;
  const stored = await readCourse(courseId);
  if (stored) return stored;
  const sample = SAMPLE_LESSONS.find((item) => item.id === courseId);
  return sample ?? null;
}

export async function listFolders(): Promise<LessonFolder[]> {
  return readAllAndMigrate();
}

export async function readFolder(id: string): Promise<LessonFolder | null> {
  if (!isValidFolderId(id)) return null;
  const all = await readAllAndMigrate();
  return all.find((folder) => folder.id === id) ?? null;
}

export function newFolderId(): string {
  return `fld-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`;
}

export async function createFolder(input: {
  name: string;
  description?: string;
  color?: FolderColor;
  courseIds?: string[];
}): Promise<LessonFolder> {
  return runSerialized(async () => {
    const folders = await readAllUnsafe();
    const now = new Date().toISOString();
    const folder = coerceFolder({
      id: newFolderId(),
      name: input.name,
      description: input.description,
      color: input.color ?? FOLDER_COLORS[folders.length % FOLDER_COLORS.length],
      courseIds: input.courseIds ?? [],
      quizSets: [],
      flashcards: [],
      createdAt: now,
      updatedAt: now,
    });
    if (!folder) {
      throw new Error("Tên thư mục không hợp lệ.");
    }
    const next = [folder, ...folders];
    await writeAllUnsafe(next);
    return folder;
  });
}

export async function saveFolder(updated: LessonFolder): Promise<LessonFolder> {
  return runSerialized(async () => {
    const coerced = coerceFolder({
      ...updated,
      updatedAt: new Date().toISOString(),
    });
    if (!coerced) {
      throw new Error("Dữ liệu thư mục không hợp lệ.");
    }
    const folders = await readAllUnsafe();
    const idx = folders.findIndex((f) => f.id === coerced.id);
    if (idx === -1) {
      folders.unshift(coerced);
    } else {
      folders[idx] = coerced;
    }
    await writeAllUnsafe(folders);
    return coerced;
  });
}

export async function deleteFolder(id: string): Promise<boolean> {
  if (!isValidFolderId(id)) return false;
  return runSerialized(async () => {
    const folders = await readAllUnsafe();
    const next = folders.filter((f) => f.id !== id);
    if (next.length === folders.length) return false;
    await writeAllUnsafe(next);
    return true;
  });
}
