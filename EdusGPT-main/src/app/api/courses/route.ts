import { NextResponse, type NextRequest } from "next/server";
import { isLocalRequest, publicAiStatus } from "@/lib/ai/config";
import {
  deleteAllCourses,
  deleteCourse,
  deleteDraft,
  isValidCourseId,
  listCourses,
  listDrafts,
  readCourse,
  readCourseLog,
  renameCourse,
  saveCourse,
  softDeleteCourse,
  trimCourseContent,
  updateCourseMeta,
} from "@/lib/server/course-store";
import { cancelGenerationRun, isGenerationCancelled } from "@/lib/server/generation-cancel";
import { coerceLesson } from "@/lib/lesson/validate";
import { sanitizeRunLog } from "@/lib/lesson/run-log";
import { newLessonId } from "@/lib/lesson/types";
import {
  courseMatchesTagFilters,
  normalizeCourseTags,
  normalizeVietnameseSearch,
  type TagFilterSpec,
} from "@/lib/format";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The library is local-only, same rule as the key store. */
function guard(request: NextRequest): NextResponse | null {
  return isLocalRequest(request.headers.get("host"))
    ? null
    : NextResponse.json(
        { error: "Thư viện chỉ truy cập được qua localhost." },
        { status: 403 },
      );
}

export async function GET(request: NextRequest) {
  const denied = guard(request);
  if (denied) return denied;

  const searchParams = new URL(request.url).searchParams;
  const id = searchParams.get("id");
  if (id) {
    if (!isValidCourseId(id)) {
      return NextResponse.json({ error: "Id không hợp lệ." }, { status: 400 });
    }
    const lesson = await readCourse(id);
    if (!lesson) {
      return NextResponse.json({ error: "Không tìm thấy bài." }, { status: 404 });
    }
    return NextResponse.json({ ok: true, lesson, log: await readCourseLog(id) });
  }

  const allCourses = await listCourses();
  const qParam = searchParams.get("q") || searchParams.get("search");
  const tagFiltersParam = searchParams.get("tagFilters");
  const knownTermsParam = searchParams.get("knownTerms");
  let filteredCourses = allCourses;

  if (qParam && qParam.trim()) {
    const term = normalizeVietnameseSearch(qParam);
    filteredCourses = filteredCourses.filter((course) => {
      const matchTitle = normalizeVietnameseSearch(course.title).includes(term);
      const matchSubject = normalizeVietnameseSearch(course.subject || "").includes(term);
      const matchTags = (course.tags || []).some((tag) =>
        normalizeVietnameseSearch(tag).includes(term),
      );
      const matchGrade = normalizeVietnameseSearch(course.grade || "").includes(term);
      return matchTitle || matchSubject || matchTags || matchGrade;
    });
  }

  if (tagFiltersParam) {
    try {
      const parsed = JSON.parse(tagFiltersParam) as unknown;
      const knownTerms = knownTermsParam
        ? (JSON.parse(knownTermsParam) as unknown)
        : [];
      if (Array.isArray(parsed) && parsed.length > 0) {
        const filters: TagFilterSpec[] = parsed
          .filter(
            (entry): entry is TagFilterSpec =>
              Boolean(entry && typeof entry === "object" && Array.isArray((entry as TagFilterSpec).terms)),
          )
          .map((entry) => ({
            id: String(entry.id || ""),
            terms: entry.terms.filter((t): t is string => typeof t === "string"),
            isCustom: Boolean(entry.isCustom),
          }));
        const allKnown = Array.isArray(knownTerms)
          ? knownTerms.filter((t): t is string => typeof t === "string")
          : [];
        if (filters.length > 0) {
          filteredCourses = filteredCourses.filter((course) =>
            courseMatchesTagFilters(
              normalizeCourseTags(course.tags, course.subject),
              filters,
              allKnown,
            ),
          );
        }
      }
    } catch {
      // Ignore malformed tagFilters param
    }
  }

  const totalCourses = filteredCourses.length;
  const pageParam = searchParams.get("page");
  const limitParam = searchParams.get("limit");
  const allParam = searchParams.get("all");

  // If "all=true" is explicitly requested, return courses unpaginated
  if (allParam === "true" && !pageParam) {
    return NextResponse.json(
      {
        ok: true,
        courses: filteredCourses,
        total: totalCourses,
        page: 1,
        limit: totalCourses,
        totalPages: 1,
        drafts: await listDrafts(),
      },
      { headers: { "cache-control": "no-store" } },
    );
  }

  const limit = Math.max(1, parseInt(limitParam || "9", 10) || 9);
  const totalPages = Math.max(1, Math.ceil(totalCourses / limit));
  const page = Math.min(totalPages, Math.max(1, parseInt(pageParam || "1", 10) || 1));
  const startIdx = (page - 1) * limit;
  const pagedCourses = filteredCourses.slice(startIdx, startIdx + limit);

  return NextResponse.json(
    {
      ok: true,
      courses: pagedCourses,
      total: totalCourses,
      page,
      limit,
      totalPages,
      drafts: await listDrafts(),
    },
    { headers: { "cache-control": "no-store" } },
  );
}

/** Create or overwrite a course. */
export async function POST(request: NextRequest) {
  const denied = guard(request);
  if (denied) return denied;

  let body: {
    lesson?: unknown;
    title?: string;
    log?: unknown;
    action?: string;
    id?: string;
    keepQuiz?: boolean;
    keepFlashcards?: boolean;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Body phải là JSON." }, { status: 400 });
  }

  // Handle trim action via POST
  if (body.action === "trim" && body.id) {
    if (!isValidCourseId(body.id)) {
      return NextResponse.json({ error: "Id không hợp lệ." }, { status: 400 });
    }
    const trimmed = await trimCourseContent(body.id, {
      keepQuiz: body.keepQuiz !== false,
      keepFlashcards: body.keepFlashcards !== false,
    });
    if (!trimmed) {
      return NextResponse.json({ error: "Không tìm thấy bài để tối ưu." }, { status: 404 });
    }
    return NextResponse.json({ ok: true, action: "trim", lesson: trimmed });
  }

  const lesson = coerceLesson(body.lesson);
  if (!lesson) {
    return NextResponse.json(
      { error: "Dữ liệu bài giảng không hợp lệ." },
      { status: 400 },
    );
  }

  if (!isValidCourseId(lesson.id)) lesson.id = newLessonId();
  if (isGenerationCancelled(lesson.id)) {
    await deleteDraft(lesson.id).catch(() => false);
    return NextResponse.json({ ok: true, cancelled: true, id: lesson.id });
  }
  if (body.title?.trim()) lesson.title = body.title.trim().slice(0, 200);

  await saveCourse(lesson, sanitizeRunLog(body.log) ?? undefined);
  return NextResponse.json({ ok: true, id: lesson.id, lesson });
}

/** Rename, update tags/subject, or trim course without resending the whole lesson. */
export async function PATCH(request: NextRequest) {
  const denied = guard(request);
  if (denied) return denied;

  let body: {
    id?: string;
    title?: string;
    subject?: string;
    tags?: string[];
    grade?: string;
    action?: string;
    keepQuiz?: boolean;
    keepFlashcards?: boolean;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Body phải là JSON." }, { status: 400 });
  }

  if (!body.id) {
    return NextResponse.json({ error: "Thiếu id." }, { status: 400 });
  }

  if (body.action === "trim") {
    const trimmed = await trimCourseContent(body.id, {
      keepQuiz: body.keepQuiz !== false,
      keepFlashcards: body.keepFlashcards !== false,
    });
    if (!trimmed) {
      return NextResponse.json({ error: "Không tìm thấy bài để tối ưu." }, { status: 404 });
    }
    return NextResponse.json({ ok: true, action: "trim", lesson: trimmed });
  }

  if (
    body.tags !== undefined ||
    body.subject !== undefined ||
    body.grade !== undefined ||
    body.title !== undefined
  ) {
    const lesson = await updateCourseMeta(body.id, {
      title: body.title,
      subject: body.subject,
      tags: Array.isArray(body.tags) ? body.tags : undefined,
      grade: body.grade,
    });
    if (!lesson) {
      return NextResponse.json({ error: "Không tìm thấy bài." }, { status: 404 });
    }
    return NextResponse.json({ ok: true, lesson });
  }

  return NextResponse.json({ error: "Không có thay đổi nào được gửi." }, { status: 400 });
}

export async function DELETE(request: NextRequest) {
  const denied = guard(request);
  if (denied) return denied;

  const params = new URL(request.url).searchParams;
  if (params.get("all") === "true") {
    const removed = await deleteAllCourses();
    return NextResponse.json({ ok: true, removed, ai: await publicAiStatus() });
  }

  const id = params.get("id") ?? undefined;
  if (!id) {
    return NextResponse.json({ error: "Thiếu id." }, { status: 400 });
  }
  if (!isValidCourseId(id)) {
    return NextResponse.json({ error: "Id không hợp lệ." }, { status: 400 });
  }

  // Always abort any active generation stream for this id before removing files
  // so background workers stop immediately instead of recreating the draft.
  const cancelledActive = cancelGenerationRun(id);
  const mode = params.get("mode") || "trash";

  if (mode === "permanent") {
    const courseRemoved = await deleteCourse(id);
    const draftRemoved = await deleteDraft(id);
    if (!courseRemoved && !draftRemoved && !cancelledActive) {
      return NextResponse.json({ error: "Không tìm thấy bài." }, { status: 404 });
    }
    return NextResponse.json({
      ok: true,
      mode: cancelledActive && !courseRemoved ? "cancelled" : "permanent",
      ai: await publicAiStatus(),
    });
  }

  // Default mode: soft delete to data/temp_delete/
  const softResult = await softDeleteCourse(id);
  if (softResult.ok) {
    await deleteDraft(id);
    return NextResponse.json({
      ok: true,
      mode: "trash",
      trashPath: softResult.path,
      ai: await publicAiStatus(),
    });
  }

  // Fallback to deleteDraft if it was just a draft (or active run before first draft write)
  const draftRemoved = await deleteDraft(id);
  if (draftRemoved || cancelledActive) {
    return NextResponse.json({
      ok: true,
      mode: cancelledActive ? "cancelled" : "draft",
      ai: await publicAiStatus(),
    });
  }

  return NextResponse.json({ error: "Không tìm thấy bài." }, { status: 404 });
}
