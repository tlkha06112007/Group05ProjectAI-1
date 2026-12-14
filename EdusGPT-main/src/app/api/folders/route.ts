import { NextResponse, type NextRequest } from "next/server";
import {
  isFolderColor,
  MAX_FOLDER_LESSONS,
} from "@/lib/lesson/folder-types";
import type { Lesson } from "@/lib/lesson/types";
import { isValidCourseId } from "@/lib/server/course-store";
import {
  createFolder,
  deleteFolder,
  isValidFolderId,
  listFolders,
  readFolder,
  resolveLessonForFolder,
  saveFolder,
} from "@/lib/server/folder-store";
import { clientKey, rateLimit, rejectRemote } from "@/lib/server/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function resolveFolderLessons(courseIds: string[]): Promise<Lesson[]> {
  const resolved = await Promise.all(
    courseIds.slice(0, MAX_FOLDER_LESSONS).map((cid) => resolveLessonForFolder(cid)),
  );
  return resolved.filter((item): item is Lesson => item !== null);
}

export async function GET(request: NextRequest) {
  const remote = rejectRemote(request);
  if (remote) return remote;

  const id = new URL(request.url).searchParams.get("id")?.trim();
  if (id) {
    if (!isValidFolderId(id)) {
      return NextResponse.json({ error: "Id thư mục không hợp lệ." }, { status: 400 });
    }
    const folder = await readFolder(id);
    if (!folder) {
      return NextResponse.json({ error: "Không tìm thấy thư mục." }, { status: 404 });
    }
    const lessons = await resolveFolderLessons(folder.courseIds);
    return NextResponse.json({ folder, lessons });
  }

  const folders = await listFolders();
  return NextResponse.json({ folders, maxLessons: MAX_FOLDER_LESSONS });
}

export async function POST(request: NextRequest) {
  const remote = rejectRemote(request);
  if (remote) return remote;

  const limit = rateLimit(clientKey(request, "folders-write"), 60, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Quá nhiều yêu cầu. Vui lòng thử lại sau ${limit.retryAfterSeconds}s.` },
      { status: 429, headers: { "retry-after": String(limit.retryAfterSeconds) } },
    );
  }

  let body: {
    name?: string;
    description?: string;
    color?: string;
    courseIds?: string[];
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Dữ liệu yêu cầu không hợp lệ." }, { status: 400 });
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name) {
    return NextResponse.json({ error: "Vui lòng nhập tên thư mục." }, { status: 400 });
  }

  const rawCourseIds = Array.isArray(body.courseIds)
    ? body.courseIds.filter((c): c is string => typeof c === "string" && isValidCourseId(c))
    : [];
  const uniqueCourseIds = Array.from(new Set(rawCourseIds));
  if (uniqueCourseIds.length > MAX_FOLDER_LESSONS) {
    return NextResponse.json(
      { error: `Mỗi thư mục chỉ chứa tối đa ${MAX_FOLDER_LESSONS} bài học.` },
      { status: 400 },
    );
  }

  const folder = await createFolder({
    name,
    description: typeof body.description === "string" ? body.description.trim() : undefined,
    color: isFolderColor(body.color) ? body.color : undefined,
    courseIds: uniqueCourseIds,
  });
  return NextResponse.json({ folder }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const remote = rejectRemote(request);
  if (remote) return remote;

  const limit = rateLimit(clientKey(request, "folders-write"), 90, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Quá nhiều yêu cầu. Vui lòng thử lại sau ${limit.retryAfterSeconds}s.` },
      { status: 429, headers: { "retry-after": String(limit.retryAfterSeconds) } },
    );
  }

  let body: {
    id?: string;
    name?: string;
    description?: string;
    color?: string;
    courseIds?: string[];
    action?: "add" | "remove";
    courseId?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Dữ liệu yêu cầu không hợp lệ." }, { status: 400 });
  }

  const id = typeof body.id === "string" ? body.id.trim() : "";
  if (!id || !isValidFolderId(id)) {
    return NextResponse.json({ error: "Id thư mục không hợp lệ." }, { status: 400 });
  }

  const existing = await readFolder(id);
  if (!existing) {
    return NextResponse.json({ error: "Không tìm thấy thư mục." }, { status: 404 });
  }

  let nextCourseIds = [...existing.courseIds];

  if (body.action === "add") {
    const cid = typeof body.courseId === "string" ? body.courseId.trim() : "";
    if (!cid || !isValidCourseId(cid)) {
      return NextResponse.json({ error: "Id bài học không hợp lệ." }, { status: 400 });
    }
    if (!nextCourseIds.includes(cid)) {
      if (nextCourseIds.length >= MAX_FOLDER_LESSONS) {
        return NextResponse.json(
          { error: `Thư mục đã đạt giới hạn tối đa ${MAX_FOLDER_LESSONS} bài học.` },
          { status: 400 },
        );
      }
      nextCourseIds.push(cid);
    }
  } else if (body.action === "remove") {
    const cid = typeof body.courseId === "string" ? body.courseId.trim() : "";
    nextCourseIds = nextCourseIds.filter((item) => item !== cid);
  } else if (Array.isArray(body.courseIds)) {
    const unique = Array.from(
      new Set(
        body.courseIds
          .map((c) => (typeof c === "string" ? c.trim() : ""))
          .filter((c) => c && isValidCourseId(c)),
      ),
    );
    if (unique.length > MAX_FOLDER_LESSONS) {
      return NextResponse.json(
        { error: `Mỗi thư mục chỉ chứa tối đa ${MAX_FOLDER_LESSONS} bài học.` },
        { status: 400 },
      );
    }
    nextCourseIds = unique;
  }

  const nextName =
    typeof body.name === "string" && body.name.trim()
      ? body.name.trim().slice(0, 100)
      : existing.name;

  const saved = await saveFolder({
    ...existing,
    name: nextName,
    description:
      typeof body.description === "string"
        ? body.description.trim().slice(0, 240) || undefined
        : existing.description,
    color: isFolderColor(body.color) ? body.color : existing.color,
    courseIds: nextCourseIds,
  });

  return NextResponse.json({ folder: saved });
}

export async function DELETE(request: NextRequest) {
  const remote = rejectRemote(request);
  if (remote) return remote;

  const id = new URL(request.url).searchParams.get("id")?.trim();
  if (!id || !isValidFolderId(id)) {
    return NextResponse.json({ error: "Id thư mục không hợp lệ." }, { status: 400 });
  }

  const removed = await deleteFolder(id);
  if (!removed) {
    return NextResponse.json({ error: "Không tìm thấy thư mục." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
