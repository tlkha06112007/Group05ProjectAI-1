/**
 * Shared server-side registry of active and explicitly cancelled lesson
 * generation runs.
 *
 * Stored on `globalThis` so separate Next.js route bundles (`/api/gemini/lesson`
 * and `/api/courses`) always read and write the exact same map within the Node
 * process, including under Turbopack dev mode.
 */

interface GenerationCancelStore {
  active: Map<string, AbortController>;
  cancelled: Map<string, number>;
}

const GLOBAL_KEY = "__edusgptGenerationCancelStore";
const CANCEL_TTL_MS = 30 * 60_000;

function store(): GenerationCancelStore {
  const host = globalThis as Record<string, unknown>;
  let existing = host[GLOBAL_KEY] as GenerationCancelStore | undefined;
  if (!existing) {
    existing = {
      active: new Map<string, AbortController>(),
      cancelled: new Map<string, number>(),
    };
    host[GLOBAL_KEY] = existing;
  }
  return existing;
}

function pruneCancelled(s: GenerationCancelStore): void {
  const cutoff = Date.now() - CANCEL_TTL_MS;
  for (const [id, at] of s.cancelled) {
    if (at < cutoff) s.cancelled.delete(id);
  }
}

export function registerGenerationRun(lessonId: string): AbortController {
  const s = store();
  pruneCancelled(s);
  const controller = new AbortController();
  if (s.cancelled.has(lessonId)) {
    controller.abort();
  }
  s.active.set(lessonId, controller);
  return controller;
}

/**
 * Marks a generation run as explicitly cancelled and aborts its live
 * `AbortController` immediately. Returns true if an active run was aborted.
 */
export function cancelGenerationRun(lessonId: string): boolean {
  if (!lessonId) return false;
  const s = store();
  pruneCancelled(s);
  s.cancelled.set(lessonId, Date.now());
  const active = s.active.get(lessonId);
  if (active) {
    active.abort();
    s.active.delete(lessonId);
    return true;
  }
  return false;
}

export function isGenerationCancelled(lessonId: string): boolean {
  if (!lessonId) return false;
  return store().cancelled.has(lessonId);
}

export function unregisterGenerationRun(lessonId: string): void {
  if (!lessonId) return;
  store().active.delete(lessonId);
}
