import type { Lang } from "@/i18n/config";

/**
 * Localizes server-streamed generation status messages to match the active UI
 * language (`en` / `vi`), so switching interface language updates the popup,
 * live timeline, run log, and library draft cards immediately.
 */
export function localizeGenerationMessage(message: string, lang: Lang): string {
  const trimmed = message.trim();
  if (!trimmed) return "";

  if (lang === "vi") {
    if (/^Preparing[….]*$/i.test(trimmed)) return "Đang chuẩn bị…";
    if (/^Network error\.?$/i.test(trimmed)) return "Lỗi mạng.";
    return trimmed;
  }

  // English translations for every status pattern emitted by `/api/gemini/lesson`
  if (/^Đang chuẩn bị[….]*$/.test(trimmed)) {
    return "Preparing…";
  }
  if (/^Đang lên dàn ý bài học[….]*$/.test(trimmed)) {
    return "Building the lesson outline…";
  }
  if (/^Dàn ý vượt giới hạn token\s*—\s*đang rút gọn tài liệu và thử lại[….]*$/.test(trimmed)) {
    return "Outline exceeded token limit — trimming source material and retrying…";
  }
  {
    const m = trimmed.match(/^Dàn ý:\s*(\d+)\s*cảnh:\s*"([\s\S]*)"$/);
    if (m) return `Outline: ${m[1]} scenes: "${m[2]}"`;
  }
  {
    const m = trimmed.match(/^Dàn ý xong:\s*(\d+)\s*cảnh\.\s*Bắt đầu viết chi tiết[….]*$/);
    if (m) return `Outline ready: ${m[1]} scenes. Writing details…`;
  }
  {
    const m = trimmed.match(/^Đang viết cảnh\s*(\d+)\/(\d+)$/);
    if (m) return `Writing scene ${m[1]}/${m[2]}`;
  }
  {
    const m = trimmed.match(/^Xong cảnh\s*(\d+):\s*([\s\S]*)$/);
    if (m) return `Finished scene ${m[1]}: ${m[2]}`;
  }
  {
    const m = trimmed.match(/^Đã xong\s*(\d+)\/(\d+)\s*cảnh\.?$/);
    if (m) return `Completed ${m[1]}/${m[2]} scenes.`;
  }
  {
    const m = trimmed.match(/^Cảnh\s+"([\s\S]*)"\s+bị cắt giữa chừng,\s*thử lại lần nữa\.?$/);
    if (m) return `Scene "${m[1]}" was cut off mid-way, retrying.`;
  }
  {
    const m = trimmed.match(
      /^Cảnh\s+"([\s\S]*)"\s+vượt hạn mức của nhà cung cấp\s*—\s*viết lại gọn hơn\.?$/,
    );
    if (m) return `Scene "${m[1]}" exceeded provider limit — rewriting more concisely.`;
  }
  {
    const m = trimmed.match(
      /^Cảnh\s+"([\s\S]*)"\s+ghi lỗi\s*\(([\s\S]*)\),\s*tạm dùng nội dung tối giản\.?$/,
    );
    if (m) return `Scene "${m[1]}" hit an error (${m[2]}), using minimal fallback.`;
  }
  {
    const m = trimmed.match(/^Đang viết\s*(\d+)\s*câu hỏi kiểm tra và sơ đồ tóm tắt[….]*$/);
    if (m) return `Writing ${m[1]} quiz questions and summary mindmap…`;
  }
  {
    const m = trimmed.match(/^Đang thử lại sinh bộ\s*(\d+)\s*câu hỏi rút gọn[….]*$/);
    if (m) return `Retrying with a compact set of ${m[1]} quiz questions…`;
  }
  if (
    /^Không thể sinh đầy đủ ngân hàng câu hỏi\s*—\s*giữ lại câu hỏi dự phòng của từng cảnh\.?$/.test(
      trimmed,
    )
  ) {
    return "Could not generate the full question bank — keeping per-scene fallback questions.";
  }
  {
    const m = trimmed.match(/^(\d+)\s*cảnh,\s*(\d+)s\.?$/);
    if (m) return `${m[1]} scenes, ${m[2]}s.`;
  }
  if (/^Không sinh được bài giảng\.?$/.test(trimmed)) {
    return "Could not generate the lesson.";
  }
  {
    const m = trimmed.match(/^Hết hạn mức dùng của\s+([^.]+)\.\s*([\s\S]*)$/);
    if (m) return `${m[1]} quota exhausted. ${m[2]}`;
  }
  if (/^Lỗi mạng\.?$/.test(trimmed)) {
    return "Network error.";
  }
  if (/^Lỗi không xác định\.?$/.test(trimmed)) {
    return "Unknown error.";
  }

  return trimmed;
}
