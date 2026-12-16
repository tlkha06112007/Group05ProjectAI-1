"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import katex from "katex";
import "katex/dist/katex.min.css";
import { cleanLatex } from "@/lib/lesson/inline";
import { notesRequestNoImages } from "@/lib/format";
import {
  TriangleAlert,
  CircleCheck,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  KeyRound,
  LoaderCircle,
  Pause,
  Palette,
  Play,
  Save,
  SlidersHorizontal,
  Sparkles,
  TextCursorInput,
  Timer,
  Trash2,
  Volume2,
  WandSparkles,
  AudioLines,
  FolderOpen,
  Image as ImageIcon,
  MousePointerClick,
  Presentation,
  Check,
  CircleX,
  Search,
  Globe,
  HelpCircle,
  Layers,
  RotateCcw,
} from "lucide-react";
import type { PublicAiStatus } from "@/lib/ai/config";
import {
  sceneKindLabel,
  type Lesson,
  type SlideTheme,
} from "@/lib/lesson/types";
import {
  DEFAULT_SLIDE_THEME,
  SLIDE_PATTERNS,
  DEFAULT_SLIDE_PATTERN,
  SLIDE_PRESETS,
  resolveSlideTheme,
  slideThemeLabel,
  type SlideThemePreset,
} from "@/lib/lesson/themes";
import { DEFAULT_SLIDE_MOTION, SLIDE_MOTIONS } from "@/lib/lesson/motion";
import {
  DEFAULT_LESSON_LENGTH,
  DEFAULT_PRESENTATION_STYLE,
  LESSON_LENGTHS,
  PRESENTATION_STYLES,
  resolveLessonLength,
  type LessonLengthId,
  type PresentationStyle,
} from "@/lib/lesson/presentation-styles";
import {
  deleteStoredLesson,
  loadStoredLessons,
  saveStoredLesson,
  setActiveLessonId,
} from "@/lib/lesson/storage";
import { useGenerationStream, GenerationTimeline, RunLog } from "./GenerationTimeline";
import { LanguagePicker } from "./LanguagePicker";
import { isLessonLanguage } from "@/lib/lesson/lesson-languages";
import { voiceForLanguage, voiceMatchesLanguage, voicesForLanguage } from "@/lib/lesson/voices";
import { PremierePlayer } from "./Premiere";
import { CancelCreationModal } from "./CancelCreationModal";
import { useTutorial } from "@/components/tutorial/TutorialContext";
import { formatClock, slugify } from "@/lib/format";
import { useCopy, useLang } from "@/i18n/provider";

const COPY = {
  en: {
    createLesson: "Create lesson",
    studioLessonLanguage: "Lesson language",
    languageRequiredHint: "Select the lesson language first to unlock matching voices.",
    languageRequiredError: "Please choose the lesson language before creating a lesson.",
    introLead:
      "Write what you want to teach and drop in any documents. The lesson is built scene by scene with narration, then opens in the",
    introPlayer: "player",
    setupCli: "Install agent CLI",
    setupKey: "Install AI key",
    warnCliLead: "Building a lesson needs the agent CLI running on your machine. Click",
    warnCliTail:
      "in the top corner — sign in once after installing, no API key needed. You can still watch the sample lesson in the player.",
    warnKeyLead: "Creating a lesson needs an AI API key. Click",
    warnKeyTail:
      "in the top corner — it takes about a minute. You can still watch the sample lesson in the player.",
    topicLabel: "What do you want to teach?",
    topicPlaceholder: "Enter what you want to learn",
    notesLabel: "Focus & extra instructions",
    notesOptional: "(optional)",
    notesPlaceholder:
      "e.g. Focus on formula intuition, straightforward tone, real-world rollercoaster examples…",
    chipStraightforward: "Straightforward",
    chipFormulas: "Focus on formulas",
    chipRealWorld: "Real-world examples",
    chipBeginner: "Beginner-friendly",
    chipVisuals: "Visual illustrations",
    contextLabel: "Context:",
    contextDrop: "drop documents here, or",
    contextPick: "choose files",
    contextReading: "Reading…",
    contextChars: "characters",
    creating: "Writing…",
    cancelCreation: "Cancel creation",
    createHint: "Press Enter to generate. The outline appears first, then each scene.",
    draftBefore: "The draft is being saved in the",
    draftLibrary: "Library",
    draftAfter: "— where you can still see it being created.",
    noticeCancelled: "Lesson generation cancelled.",
    noticeLocal: "Could not save to the server. The lesson still opens in this session.",
    noticeSaved: "Saved to the on-device library (data/courses).",
    noticeSaveFailed: "Could not save to the server. The lesson is still in this browser.",
    noticeServerDown: "Could not reach the server. The lesson is still in this browser.",
    clipboardBlocked: "The browser blocked the clipboard. Download the JSON file instead.",
    extractFailed: "Could not read the documents",
    extractTruncated: "only the first part was read because the file is too long",
    extractOldFont: "PDF uses an old font, so Vietnamese diacritics may be wrong",
    extractExamplePrefix: "e.g.:",
    extractRecheck: "Check this passage.",
    extractServerDown: "Could not reach the server to read the documents.",
    exportFailed: "Could not export the JSON.",
    sceneUnit: "scenes",
    saving: "Saving…",
    saved: "Saved",
    saveToLibrary: "Save to library",
    openInPlayer: "Open in the player",
    copied: "Copied",
    downloadJson: "Download JSON",
    discardResult: "Discard this result",
    settingsAutoSaved: "Preferences remembered",
    resetSettings: "Reset to default",
    quizSettingsTitle: "Quiz & Checkpoint questions",
    quizSettingsButton: "Configure Quiz",
    advancedSettingsTitle: "Advanced Settings",
    advancedSettingsSubtitle:
      "Quiz questions, slide themes & patterns, entrance animations, and presentation pointer",
    advancedSettingsCollapse: "Hide advanced",
    advancedSettingsExpand: "Show advanced",
    advancedSectionQuiz: "Quiz & Checkpoints",
    advancedSectionAppearance: "Slide theme & pattern",
    advancedSectionMotion: "Entrance animation",
    advancedSectionAids: "Illustrations & pointer",
    advancedSettingsQuizAuto: "Auto",
    advancedSettingsQuizOff: "Off",
    libraryTitle: "On-device library",
    libraryStorage: "saved in this browser",
    libraryEmpty: "No AI lessons yet. Two sample lessons are ready in the player.",
    open: "Open",
    deleteItem: "Delete",
    voiceLabel: "Narration voice",
    voiceLoading: "Loading voices…",
    voiceLoadFailed: "Could not load the list of voices.",
    voicePreviewFailed:
      "Could not preview this voice. You can still use it when the lesson plays.",
    voicePreview: "Preview voice",
    voicePreviewText: "Hello, this is the narration voice for the lesson.",
    voiceSelectLanguageFirst: "Select lesson language first",
    voiceLocalTempo:
      "Reading from this machine: the names below are tempos, not different people — one installed voice, sped or slowed to suit the slide.",
    voiceLocalMissing:
      "No voice is installed on this machine yet, so this falls back to the online voice.",
    voiceShowMore: "Show {count} more voices",
    voiceShowLess: "Show fewer voices",
    voiceLocalSetup: "Install the machine voice",
    voiceSearch: "Search voices (name, gender, engine)…",
    voiceNoMatches: "No voices match that search.",
    voiceGroupLocal: "VieNeu-TTS (On-device AI)",
    voiceGroupCloud: "Microsoft Edge (Cloud Neural)",
    voiceGroupPiper: "Piper TTS (Offline)",
    voiceSelect: "Choose narration voice",
    imageLegend: "Illustrations",
    imageOn: "AI draws an illustration for each slide",
    imageOff: "Text only, no images",
    imageOnHint:
      "Best for biology, geography, and history slides that benefit from visuals.",
    imageOffHint:
      "Text, formulas, tables, and charts only — ideal for math and coding.",
    pointerLegend: "Presenter pointer",
    pointerOn: "Show the pointer dot along with the narration",
    pointerOff: "No pointer",
    pointerOnHint:
      "Highlights each spoken sentence with a moving dot on the slide.",
    pointerOffHint:
      "Narration and captions stay active without the pointer dot.",
    pointerColor: "Pointer colour",
    colorAmber: "Amber",
    colorRed: "Red",
    colorGreen: "Green",
    colorBlue: "Blue",
    colorOrange: "Orange",
    colorPink: "Pink",
    lengthLabel: "Lesson length",
    slideUnit: "slides",
    wordsPerSlide: "words/slide",
    lengthLongNote:
      "A long deck (60–95 slides) builds a full session, so generation takes longer and uses more AI turns.",
    styleLegend: "Presentation style",
    styleWithImages: "with images",
    styleTextOnly: "text only",
    paperDark: "dark background",
    paperLight: "light background",
    themeLegend: "Slide background",
    groupLight: "Light",
    groupDark: "Dark",
    groupTint: "Tinted",
    sampleKicker: "Scene",
    sampleTitle: "Title",
    sampleSub: "Supporting line",
    sampleGridKicker: "Sample scene",
    sampleGridTitle: "Slide title",
    sampleBody: "Body text · 01",
    presetUnit: "presets",
    themeExpanding: "expanding",
    themeTap: "tap to view",
    patternLabel: "Background pattern",
    patternNone: "Plain",
    patternDots: "Dots",
    patternGrid: "Grid",
    patternBands: "Bands",
    patternRings: "Rings",
    patternWaves: "Waves",
    motionLabel: "Entrance motion",
    motionMore: "Show {count} more effects",
    motionLess: "Show fewer effects",
    motionNone: "Still",
    motionRise: "Rise",
    motionFade: "Fade",
    motionPop: "Pop",
    motionZoom: "Zoom",
    motionSlideLeft: "Slide left",
    motionSlideRight: "Slide right",
    motionBounce: "Bounce",
    motionFlip: "Flip",
    motionBlur: "Blur",
    presetTopics: "Conservation of energy;Derivative by definition;For loops in Python;Present perfect tense;Chemical equilibrium;Overfitting in machine learning",
  },
  vi: {
    createLesson: "Tạo bài giảng",
    studioLessonLanguage: "Ngôn ngữ bài giảng",
    languageRequiredHint: "Hãy chọn ngôn ngữ bài giảng trước để mở giọng đọc tương ứng.",
    languageRequiredError: "Vui lòng chọn ngôn ngữ bài giảng trước khi tạo bài.",
    introLead:
      "Viết ý bạn muốn dạy, thả tài liệu vào nếu có. Bài giảng được dựng thành từng cảnh kèm lời giảng, rồi mở ngay trong",
    introPlayer: "trình phát",
    setupCli: "Cài agent CLI",
    setupKey: "Cài key AI",
    warnCliLead: "Cần agent CLI chạy trên máy bạn để dựng bài. Bấm",
    warnCliTail:
      "ở góc trên — cài xong đăng nhập một lần, không cần API key. Bạn vẫn xem được bài mẫu ở trang trình phát.",
    warnKeyLead: "Cần một API key AI để tạo bài. Bấm",
    warnKeyTail:
      "ở góc trên, mất khoảng một phút. Bạn vẫn xem được bài mẫu ở trang trình phát.",
    topicLabel: "Bạn muốn dạy bài gì?",
    topicPlaceholder: "Nhập nội dung bạn muốn học",
    notesLabel: "Trọng tâm & yêu cầu thêm",
    notesOptional: "(tùy chọn)",
    notesPlaceholder:
      "Ví dụ: Tập trung vào bản chất công thức, trình bày súc tích, nhiều ví dụ thực tế…",
    chipStraightforward: "Súc tích, trực diện",
    chipFormulas: "Nhấn mạnh công thức",
    chipRealWorld: "Ví dụ thực tế",
    chipBeginner: "Dễ hiểu cho người mới",
    chipVisuals: "Minh hoạ trực quan",
    contextLabel: "Ngữ cảnh:",
    contextDrop: "thả tài liệu vào đây, hoặc",
    contextPick: "chọn tệp",
    contextReading: "Đang đọc…",
    contextChars: "ký tự",
    creating: "Đang viết…",
    cancelCreation: "Hủy tạo bài",
    createHint: "Enter để tạo nhanh. Dàn ý hiện trước, rồi viết từng cảnh.",
    draftBefore: "Bài đang được lưu nháp trong",
    draftLibrary: "Thư viện",
    draftAfter: "— qua đó vẫn thấy trạng thái đang tạo.",
    noticeCancelled: "Đã hủy tạo bài giảng.",
    noticeLocal: "Chưa lưu được lên máy chủ. Bài vẫn mở được trong phiên này.",
    noticeSaved: "Đã lưu vào thư viện trên máy (data/courses).",
    noticeSaveFailed: "Không lưu được lên máy chủ. Bài vẫn nằm trong trình duyệt.",
    noticeServerDown: "Không gọi được máy chủ. Bài vẫn nằm trong trình duyệt.",
    clipboardBlocked: "Trình duyệt chặn clipboard. Tải file JSON thay thế.",
    extractFailed: "Tải tài liệu thất bại",
    extractTruncated: "đã lấy phần đầu do tệp quá dài",
    extractOldFont: "PDF dùng font cũ nên dấu tiếng Việt có thể sai",
    extractExamplePrefix: "ví dụ:",
    extractRecheck: "Kiểm tra lại đoạn này.",
    extractServerDown: "Không gọi được máy chủ để đọc tài liệu.",
    exportFailed: "Không xuất được JSON.",
    sceneUnit: "cảnh",
    saving: "Đang lưu…",
    saved: "Đã lưu",
    saveToLibrary: "Lưu vào thư viện",
    openInPlayer: "Mở trong trình phát",
    copied: "Đã copy",
    downloadJson: "Tải JSON",
    discardResult: "Bỏ kết quả này",
    settingsAutoSaved: "Đã nhớ các thiết lập của bạn",
    resetSettings: "Khôi phục mặc định",
    quizSettingsTitle: "Trắc nghiệm & Câu hỏi kiểm tra",
    quizSettingsButton: "Cài đặt Quiz",
    advancedSettingsTitle: "Tùy chọn nâng cao",
    advancedSettingsSubtitle:
      "Cài đặt câu hỏi Quiz, hình nền & họa tiết slide, hiệu ứng chuyển động và con trỏ giảng",
    advancedSettingsCollapse: "Thu gọn",
    advancedSettingsExpand: "Mở rộng",
    advancedSectionQuiz: "Trắc nghiệm & Kiểm tra",
    advancedSectionAppearance: "Giao diện & Nền slide",
    advancedSectionMotion: "Hiệu ứng chuyển động",
    advancedSectionAids: "Ảnh minh hoạ & Con trỏ",
    advancedSettingsQuizAuto: "Tự động",
    advancedSettingsQuizOff: "Tắt",
    libraryTitle: "Thư viện trên máy",
    libraryStorage: "lưu trên trình duyệt này",
    libraryEmpty: "Chưa có bài giảng nào do AI tạo. Hai bài mẫu đã có sẵn trong trang trình phát.",
    open: "Mở",
    deleteItem: "Xoá",
    voiceLabel: "Giọng đọc",
    voiceLoading: "Đang tải giọng đọc…",
    voiceLoadFailed: "Không tải được danh sách giọng đọc.",
    voicePreviewFailed: "Không nghe thử được giọng này. Bạn vẫn có thể dùng nó khi phát bài.",
    voicePreview: "Nghe thử giọng",
    voicePreviewText: "Xin chào, đây là giọng đọc của bài giảng.",
    voiceSelectLanguageFirst: "Chọn ngôn ngữ bài giảng trước",
    voiceLocalTempo:
      "Đang đọc bằng giọng trên máy: các tên bên dưới là tốc độ, không phải người khác nhau — một giọng đã cài, nhanh hoặc chậm theo từng slide.",
    voiceLocalMissing:
      "Máy này chưa cài giọng nào, nên đang dùng giọng trên mạng thay thế.",
    voiceShowMore: "Xem thêm {count} giọng",
    voiceShowLess: "Thu gọn danh sách",
    voiceLocalSetup: "Cài giọng cho máy",
    voiceSearch: "Tìm giọng đọc (tên, vùng miền, nam/nữ)…",
    voiceNoMatches: "Không tìm thấy giọng đọc nào khớp.",
    voiceGroupLocal: "VieNeu-TTS (AI đọc trên máy)",
    voiceGroupCloud: "Microsoft Edge (Giọng Neural trực tuyến)",
    voiceGroupPiper: "Piper TTS (Offline)",
    voiceSelect: "Chọn giọng đọc",
    imageLegend: "Ảnh minh hoạ",
    imageOn: "AI vẽ ảnh minh hoạ cho mỗi slide",
    imageOff: "Chỉ chữ, không dùng ảnh",
    imageOnHint:
      "Hợp cho môn sinh học, địa lí, lịch sử hoặc bài cần hình trực quan.",
    imageOffHint:
      "Chỉ dùng chữ, công thức, bảng và biểu đồ — gọn nhất cho toán và lập trình.",
    pointerLegend: "Con trỏ giảng",
    pointerOn: "Hiện chấm con trỏ theo lời giảng",
    pointerOff: "Tắt con trỏ",
    pointerOnHint: "Chấm sáng tự động di chuyển theo từng câu đang đọc trên slide.",
    pointerOffHint: "Vẫn đọc lời giảng và chạy chữ, chỉ ẩn chấm tròn.",
    pointerColor: "Con trỏ màu",
    colorAmber: "Vàng",
    colorRed: "Đỏ",
    colorGreen: "Xanh lá",
    colorBlue: "Xanh dương",
    colorOrange: "Cam",
    colorPink: "Hồng",
    lengthLabel: "Độ dài bài giảng",
    slideUnit: "slide",
    wordsPerSlide: "từ/slide",
    lengthLongNote:
      "Bản dài (60–95 slide) dựng cả một buổi giảng nên thời gian chờ sẽ lâu hơn và tiêu tốn nhiều lượt AI hơn.",
    styleLegend: "Kiểu thuyết trình",
    styleWithImages: "có ảnh thật",
    styleTextOnly: "chỉ chữ",
    paperDark: "nền tối",
    paperLight: "nền sáng",
    themeLegend: "Nền slide",
    groupLight: "Nền sáng",
    groupDark: "Nền tối",
    groupTint: "Nền màu",
    sampleKicker: "Cảnh",
    sampleTitle: "Tiêu đề",
    sampleSub: "Dòng phụ đệm",
    sampleGridKicker: "Cảnh mẫu",
    sampleGridTitle: "Tiêu đề slide",
    sampleBody: "Chữ chân dung · 01",
    presetUnit: "mẫu",
    themeExpanding: "đang mở",
    themeTap: "chạm để xem",
    patternLabel: "Họa tiết nền",
    patternNone: "Trơn",
    patternDots: "Chấm",
    patternGrid: "Lưới",
    patternBands: "Dải chéo",
    patternRings: "Vòng",
    patternWaves: "Sóng",
    motionLabel: "Hiệu ứng vào",
    motionMore: "Xem thêm {count} hiệu ứng",
    motionLess: "Thu gọn hiệu ứng",
    motionNone: "Tĩnh",
    motionRise: "Trồi lên",
    motionFade: "Mờ dần",
    motionPop: "Bật ra",
    motionZoom: "Thu phóng",
    motionSlideLeft: "Trượt trái",
    motionSlideRight: "Trượt phải",
    motionBounce: "Nảy nhẹ",
    motionFlip: "Lật",
    motionBlur: "Nhòe",
    presetTopics: "Định luật bảo toàn năng lượng;Đạo hàm theo định nghĩa;Vòng lặp for trong Python;Thì hiện tại hoàn thành;Cân bằng phương trình hoá học;Overfitting trong học máy",
  },
};

type CopyKey = keyof typeof COPY.en;

/** Topic → Gemini → editable timeline. The generated lesson opens in /lesson. */
function PreviewFormula({ formula }: { formula: string }) {
  // Same render options as the player's SceneFormula; a rejected formula falls
  // back to raw text so the preview never disagrees with the player.
  const html = useMemo(() => {
    try {
      return katex.renderToString(cleanLatex(formula), {
        displayMode: true,
        throwOnError: false,
        strict: false,
        trust: false,
        output: "htmlAndMathml",
      });
    } catch {
      return null;
    }
  }, [formula]);
  if (html === null) {
    return (
      <p className="mt-2 w-fit rounded-lg border border-gold-500/40 bg-gold-500/10 px-3 py-1.5 font-mono text-sm text-gold-200">
        {formula}
      </p>
    );
  }
  return (
    <div
      className="mt-2 w-fit max-w-full overflow-x-auto rounded-lg border border-gold-500/40 bg-gold-500/10 px-3 py-1.5 text-gold-200 [&_.katex]:!text-inherit"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}


/**
 * The picker's live miniature for one pattern: the same gradients the slide
 * paints, drawn with the current paper's own accent and sized in px for a
 * 36px-tall swatch. Higher alphas than the slide itself — at this size the
 * real 10% washes read as plain paper.
 */
function patternSwatch(
  id: string,
  palette: { bg: string; accent: string; accentSoft: string; rule: string },
): CSSProperties {
  const base = { backgroundColor: palette.bg };
  switch (id) {
    case "dots":
      return {
        ...base,
        backgroundImage: `radial-gradient(color-mix(in srgb, ${palette.accentSoft} 65%, transparent) 1.2px, transparent 1.3px)`,
        backgroundSize: "7px 7px",
      };
    case "grid":
      return {
        ...base,
        backgroundImage:
          `linear-gradient(color-mix(in srgb, ${palette.rule} 80%, transparent) 1px, transparent 1px),` +
          `linear-gradient(90deg, color-mix(in srgb, ${palette.rule} 80%, transparent) 1px, transparent 1px)`,
        backgroundSize: "100% 8px, 8px 100%",
      };
    case "bands":
      return {
        ...base,
        backgroundImage: `linear-gradient(135deg, transparent 52%, color-mix(in srgb, ${palette.accent} 45%, transparent) 52%, color-mix(in srgb, ${palette.accent} 45%, transparent) 72%, color-mix(in srgb, ${palette.accentSoft} 60%, transparent) 72%)`,
      };
    case "rings":
      return {
        ...base,
        backgroundImage: `repeating-radial-gradient(circle at 82% 22%, transparent 0, transparent 7px, color-mix(in srgb, ${palette.accentSoft} 55%, transparent) 7px, color-mix(in srgb, ${palette.accentSoft} 55%, transparent) 8px)`,
      };
    case "waves":
      return {
        ...base,
        backgroundImage:
          `radial-gradient(70% 90% at 12% 100%, color-mix(in srgb, ${palette.accent} 40%, transparent) 0%, transparent 70%),` +
          `radial-gradient(60% 80% at 90% 0%, color-mix(in srgb, ${palette.accentSoft} 45%, transparent) 0%, transparent 70%)`,
      };
    default:
      return base;
  }
}

const TOP_MOTIONS = 4;

/**
 * Entrance motion picker: four illustrated presets up front, the rest behind
 * the same expand toggle the voice picker uses. Each miniature loops its own
 * move on a dot, so the choice is seen rather than imagined.
 */
function motionLabel(id: string, t: (typeof COPY)["en"]): string {
  const names: Record<string, string> = {
    none: t.motionNone,
    rise: t.motionRise,
    fade: t.motionFade,
    pop: t.motionPop,
    zoom: t.motionZoom,
    "slide-left": t.motionSlideLeft,
    "slide-right": t.motionSlideRight,
    bounce: t.motionBounce,
    flip: t.motionFlip,
    blur: t.motionBlur,
  };
  return names[id] ?? id;
}

function MotionPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (id: string) => void;
}) {
  const t = useCopy(COPY);
  const [expanded, setExpanded] = useState(false);
  const visible = expanded
    ? [...SLIDE_MOTIONS]
    : [
      ...SLIDE_MOTIONS.slice(0, TOP_MOTIONS),
      ...SLIDE_MOTIONS.slice(TOP_MOTIONS).filter((id) => id === value),
    ];
  const hidden = Math.max(0, SLIDE_MOTIONS.length - TOP_MOTIONS);
  return (
    <div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {visible.map((id) => {
          const selected = value === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onChange(id)}
              aria-pressed={selected}
              className={`flex items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-colors ${selected
                ? "border-brand-500 bg-brand-500/15 text-brand-100"
                : "border-ink-700/80 bg-ink-950/35 hover:border-brand-700 hover:text-mist-100"
                }`}
            >
              <span className="mq-stage h-7 w-7 shrink-0" aria-hidden="true">
                <span className={`mq-dot mq-${id}`} />
              </span>
              <span className="min-w-0 truncate text-xs font-medium">
                {motionLabel(id, t)}
              </span>
            </button>
          );
        })}
      </div>
      {hidden > 0 || expanded ? (
        <button
          type="button"
          onClick={() => setExpanded((open) => !open)}
          aria-expanded={expanded}
          className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-brand-300 hover:text-brand-200"
        >
          {expanded ? t.motionLess : t.motionMore.replace("{count}", String(hidden))}
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      ) : null}
    </div>
  );
}

export function StudioPanel() {
  const t = useCopy(COPY);
  const lang = useLang();
  const { isTourActive, currentStep } = useTutorial();
  const tourHighlightSubmit = isTourActive && currentStep.id === "studio-submit";
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);
  const presets = useMemo(() => t.presetTopics.split(";"), [t.presetTopics]);
  const [status, setStatus] = useState<PublicAiStatus | null>(null);
  const [topic, setTopic] = useState("");
  const [notes, setNotes] = useState("");

  const appendNote = useCallback((text: string) => {
    setNotes((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return text;
      if (trimmed.includes(text)) return prev;
      return `${trimmed}; ${text}`;
    });
  }, []);

  // How long the lesson should run. Kept beside the style rather than folded into
  // it, because the two are independent: a long minimalist lecture and a short
  // visual story are both reasonable, and a preset that hard-coded both would
  // force one to be given up to get the other.
  const [lessonLength, setLessonLength] = useState<LessonLengthId>(DEFAULT_LESSON_LENGTH);
  // Derived from the length preset rather than fixed. These used to be hardcoded
  // to 14 scenes over 8 minutes, which is the "medium" answer wearing a constant's
  // clothes: the server clamped them into whatever preset was chosen, so picking
  // "long" sent 14 and 8 anyway. Deriving them here keeps the request honest and
  // means the progress estimate a teacher watches matches what arrives.
  const lengthPreset = resolveLessonLength(lessonLength);
  const sceneCount = lengthPreset.scenes[1];
  const minutes = lengthPreset.minutes[1];
  const [referenceText, setReferenceText] = useState("");
  // The paper the slides are drawn on. This is a presentation decision, so it is
  // made before generation and carried on the lesson — a teacher who wants a
  // dark deck should not have to restyle twenty-four slides afterwards.
  const [theme, setTheme] = useState<SlideTheme>(DEFAULT_SLIDE_THEME);
  /** Pattern id; the slide resolves it through the registry, like the theme. */
  const [pattern, setPattern] = useState<string>(DEFAULT_SLIDE_PATTERN);
  /** Entrance motion id; the players resolve it through motionFor. */
  const [motion, setMotion] = useState<string>(DEFAULT_SLIDE_MOTION);
  /** Whether the theme grid is showing; the dropdown is the collapsed state. */
  const [themeOpen, setThemeOpen] = useState(false);
  // The voice is chosen here rather than in the player, because picking a voice
  // by name is a guess and picking one by ear is not. See VoiceChooser.
  const [voice, setVoice] = useState("");
  // Illustrations default to off; users can enable them in Advanced Options.
  const [useImages, setUseImages] = useState(false);
  // Explicit language must be picked before choosing a narration voice so a
  // lesson never mismatches text language and speech voice.
  const [language, setLanguage] = useState("");
  const [languageMissing, setLanguageMissing] = useState(false);
  // The teacher's pointer: on unless switched off. Carried on the lesson so
  // the player honours it without asking again.
  const [showPointer, setShowPointer] = useState(true);
  // Pointer colour. Amber is what the pointer has always been, so it stays
  // the default; the swatches below only offer colours that stay legible on
  // both paper and midnight slides.
  const [pointerColor, setPointerColor] = useState("#f59e0b");
  const [showAdvanced, setShowAdvanced] = useState(false);
  // Which kind of deck this is. First because it decides the two settings
  // below it: a deck that is minimal, heavily illustrated and textbook-dense at
  // once is not a deck, it is three people arguing.
  const [styleId, setStyleId] = useState(DEFAULT_PRESENTATION_STYLE);

  /**
   * Picks a style and drags the dependent settings along with it.
   *
   * Deliberately overwrites the theme and the image switch rather than layering
   * on top of them. A teacher who switches from "Visual Story" to "Minimalist"
   * means it — leaving a gallery of stock photos on a deck they just described as
   * type-only would be the kind of surprise that makes people stop trusting the
   * settings at all.
   */
  const chooseStyle = useCallback((style: PresentationStyle) => {
    setStyleId(style.id);
    setTheme(style.theme);
  }, []);

  const defaultImages = false;

  const settingsLoadedRef = useRef(false);

  // Restore settings from localStorage on initial client mount
  useEffect(() => {
    try {
      const raw = localStorage.getItem("edusgpt.studio-settings.v1");
      if (raw) {
        const parsed = JSON.parse(raw) as {
          version?: number;
          styleId?: string;
          lessonLength?: LessonLengthId;
          theme?: SlideTheme;
          pattern?: string;
          motion?: string;
          voice?: string;
          useImages?: boolean;
          language?: string;
          showPointer?: boolean;
          pointerColor?: string;
        };
        if (parsed.styleId && PRESENTATION_STYLES.some((s) => s.id === parsed.styleId)) {
          setStyleId(parsed.styleId);
        }
        if (
          parsed.lessonLength === "short" ||
          parsed.lessonLength === "medium" ||
          parsed.lessonLength === "long"
        ) {
          setLessonLength(parsed.lessonLength);
        }
        if (parsed.theme && typeof parsed.theme === "string") {
          setTheme(parsed.theme);
        }
        if (parsed.pattern && typeof parsed.pattern === "string") {
          setPattern(parsed.pattern);
        }
        if (parsed.motion && typeof parsed.motion === "string") {
          setMotion(parsed.motion);
        }
        if ((parsed.version ?? 1) >= 2 && typeof parsed.useImages === "boolean") {
          setUseImages(parsed.useImages);
        }
        if (isLessonLanguage(parsed.language)) {
          setLanguage(parsed.language);
          if (parsed.voice && voiceMatchesLanguage(parsed.voice, parsed.language)) {
            setVoice(parsed.voice);
          } else {
            setVoice(voiceForLanguage(parsed.language));
          }
        }
        if (typeof parsed.showPointer === "boolean") {
          setShowPointer(parsed.showPointer);
        }
        if (parsed.pointerColor && typeof parsed.pointerColor === "string") {
          setPointerColor(parsed.pointerColor);
        }
      } else {
        // No saved explicit language yet: leave language empty so user picks one first.
      }
    } catch {
      /* ignore storage or parse error */
    } finally {
      settingsLoadedRef.current = true;
    }
  }, []);

  // Save settings to localStorage whenever any setting changes (after initial mount)
  useEffect(() => {
    if (!settingsLoadedRef.current) return;
    try {
      const payload = {
        version: 2,
        styleId,
        lessonLength,
        theme,
        pattern,
        motion,
        voice,
        useImages,
        language,
        showPointer,
        pointerColor,
      };
      localStorage.setItem("edusgpt.studio-settings.v1", JSON.stringify(payload));
      if (voice) {
        localStorage.setItem("edusgpt.classroom-voice.v1", voice);
      }
    } catch {
      /* ignore quota or privacy errors */
    }
  }, [
    styleId,
    lessonLength,
    theme,
    pattern,
    motion,
    voice,
    useImages,
    language,
    showPointer,
    pointerColor,
  ]);

  const hasCustomSettings =
    Boolean(notes.trim()) ||
    styleId !== DEFAULT_PRESENTATION_STYLE ||
    lessonLength !== DEFAULT_LESSON_LENGTH ||
    theme !== DEFAULT_SLIDE_THEME ||
    pattern !== DEFAULT_SLIDE_PATTERN ||
    motion !== DEFAULT_SLIDE_MOTION ||
    useImages !== defaultImages ||
    Boolean(language) ||
    !showPointer ||
    pointerColor !== "#f59e0b" ||
    Boolean(voice);

  const resetToDefaults = useCallback(() => {
    setNotes("");
    setStyleId(DEFAULT_PRESENTATION_STYLE);
    setLessonLength(DEFAULT_LESSON_LENGTH);
    setTheme(DEFAULT_SLIDE_THEME);
    setPattern(DEFAULT_SLIDE_PATTERN);
    setMotion(DEFAULT_SLIDE_MOTION);
    setUseImages(defaultImages);
    setLanguage("");
    setVoice("");
    setLanguageMissing(false);
    setShowPointer(true);
    setPointerColor("#f59e0b");
    try {
      localStorage.removeItem("edusgpt.studio-settings.v1");
    } catch {
      /* ignore */
    }
  }, [defaultImages]);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [stored, setStored] = useState<Lesson[]>([]);
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [generatingQuiz, setGeneratingQuiz] = useState(false);
  const [generatingCards, setGeneratingCards] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [severeDocs, setSevereDocs] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const stream = useGenerationStream();
  const busy = stream.running;
  useEffect(() => {
    if (!busy) setCancelConfirmOpen(false);
  }, [busy]);
  const router = useRouter();
  // The classroom session owns the run's screen from the first event on: as
  // soon as the server hands over the deck id, route there (SPA navigation —
  // the singleton stream keeps flowing across it) exactly once per run.
  const navigatedRef = useRef<string | null>(null);
  const runLessonId = stream.progress.lessonId ?? null;
  const runDone = stream.progress.done;
  const streamError = stream.progress.error;
  useEffect(() => {
    // Only while an active run is still writing scenes with no error: after
    // `done`, cancellation, or an error the teacher must stay on the form
    // instead of being trapped in a redirect loop back to /classroom.
    if (!busy || !runLessonId || runDone || streamError || navigatedRef.current === runLessonId) return;
    navigatedRef.current = runLessonId;
    try {
      localStorage.setItem("edusgpt.classroom-voice.v1", voice);
    } catch {
      /* the classroom falls back to the default voice */
    }
    const voiceParam = voice ? `&voice=${encodeURIComponent(voice)}` : "";
    router.push(`/classroom?id=${encodeURIComponent(runLessonId)}${voiceParam}`);
  }, [busy, runLessonId, runDone, streamError, router, voice]);
  // The final lesson arrives on the stream's `done` event; mirror it into the
  // panel so the preview/save/open buttons light up.
  const finishedLesson = stream.progress.lesson;
  const savedFinishedIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!finishedLesson) return;
    setLesson(finishedLesson);
    if (savedFinishedIdRef.current === finishedLesson.id) return;
    savedFinishedIdRef.current = finishedLesson.id;

    // Wait briefly so GenerationTimeline's single-flight saveRunToLibrary completes first
    // if active, or verify/persist cleanly so opening the player never misses.
    void (async () => {
      try {
        const checkRes = await fetch(`/api/courses?id=${encodeURIComponent(finishedLesson.id)}`, {
          cache: "no-store",
        });
        if (checkRes.ok) {
          setStored(loadStoredLessons());
          setSavedId(finishedLesson.id);
          return;
        }
        const response = await fetch("/api/courses", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ lesson: finishedLesson, log: stream.progress.log }),
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const payload = (await response.json()) as { id?: string };
        setStored(loadStoredLessons());
        setSavedId(payload.id ?? finishedLesson.id);
      } catch {
        // Kept in the browser all the same; the player can still open it.
        setNotice(t.noticeLocal);
      }
    })();
  }, [finishedLesson, stream.progress.log, t]);

  useEffect(() => {
    void fetch("/api/health", { cache: "no-store" })
      .then((response) => response.json())
      .then((payload: { ai: PublicAiStatus }) => setStatus(payload.ai))
      .catch(() => setStatus(null));
    setStored(loadStoredLessons());
  }, []);

  const chooseLanguage = useCallback((next: string) => {
    setLanguage(next);
    setLanguageMissing(false);
    setError(null);
    if (isLessonLanguage(next)) {
      setVoice((prev) =>
        prev && voiceMatchesLanguage(prev, next) ? prev : voiceForLanguage(next),
      );
    }
  }, []);

  const generate = useCallback(async () => {
    if (!topic.trim()) return;
    if (!isLessonLanguage(language)) {
      setLanguageMissing(true);
      setError(t.languageRequiredError);
      return;
    }
    setError(null);
    setSavedId(null);
    savedFinishedIdRef.current = null;
    navigatedRef.current = null;

    // Streamed: the outline shows up in seconds, then each scene lands in turn.
    // Subject and level are deliberately left out — the model reads them off the
    // prompt ("cho học sinh lớp 10"), which beats a default that silently
    // labelled every lesson "Vật lí".
    await stream.start({
      topic,
      subject: "",
      grade: "",
      sceneCount,
      minutes,
      notes: notes.trim(),
      referenceMaterial: referenceText,
      language,
      theme,
      pattern,
      motion,
      voice,
      useImages: notesRequestNoImages(notes) ? false : useImages,
      showPointer,
      pointerColor,
      style: styleId,
      lessonLength,
      quizSettings: {
        enabled: false,
        mode: "auto",
        minQuestions: 5,
        maxQuestions: 25,
        checkpointSize: 3,
      },
    });
  }, [language, lessonLength, minutes, motion, notes, pattern, pointerColor, referenceText, sceneCount, showPointer, stream, styleId, t.languageRequiredError, theme, topic, useImages, voice]);

  const cancel = useCallback(() => {
    const runId = stream.progress.lessonId;
    navigatedRef.current = null;
    stream.reset();
    setError(null);
    setLesson(null);
    setNotice(t.noticeCancelled);
    if (runId) {
      void fetch(`/api/courses?id=${encodeURIComponent(runId)}&mode=permanent`, {
        method: "DELETE",
        keepalive: true,
      }).catch(() => { });
    }
  }, [stream, t]);

  /** Saves to the server library (survives a browser wipe) and mirrors to local. */
  const save = useCallback(async () => {
    if (!lesson) return;
    setSaving(true);
    try {
      const response = await fetch("/api/courses", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ lesson }),
      });
      if (response.ok) {
        const payload = (await response.json()) as { id?: string };
        if (payload.id) {
          setLesson((current) => (current ? { ...current, id: payload.id as string } : current));
        }
        setNotice(t.noticeSaved);
      } else {
        setNotice(t.noticeSaveFailed);
      }
    } catch {
      setNotice(t.noticeServerDown);
    } finally {
      const merged = loadStoredLessons();
      setStored(merged);
      setSavedId(lesson.id);
      setActiveLessonId(lesson.id);
      setSaving(false);
    }
  }, [lesson, t]);

  const openInPlayer = useCallback((target: Lesson) => {
    setActiveLessonId(target.id);
    window.location.href = `/lesson?c=${encodeURIComponent(target.id)}`;
  }, []);

  const ensureCourseOnServer = useCallback(async (target: Lesson): Promise<string> => {
    const res = await fetch(`/api/courses?id=${encodeURIComponent(target.id)}`);
    if (res.ok) return target.id;
    const saveRes = await fetch("/api/courses", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ lesson: target }),
    });
    if (!saveRes.ok) {
      throw new Error(lang === "vi" ? "Không thể lưu bài giảng lên máy chủ." : "Failed to save lesson to server.");
    }
    const savedPayload = (await saveRes.json()) as { id?: string };
    return savedPayload.id || target.id;
  }, [lang]);

  const generatePostStudy = useCallback(
    async (kind: "quiz" | "flashcards") => {
      if (!lesson) return;
      const setBusyFlag = kind === "quiz" ? setGeneratingQuiz : setGeneratingCards;
      setBusyFlag(true);
      setError(null);
      try {
        const courseId = await ensureCourseOnServer(lesson);
        const endpoint = kind === "quiz" ? "/api/courses/quiz" : "/api/courses/flashcards";
        const body =
          kind === "quiz"
            ? { courseId, questionCount: 10 }
            : { courseId, cardCount: 12 };
        const response = await fetch(endpoint, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        });
        const payload = (await response.json()) as {
          error?: string;
          lesson?: Lesson;
          quizSet?: { title?: string; questions?: unknown[] };
          flashcards?: unknown[];
        };
        if (!response.ok || !payload.lesson) {
          throw new Error(
            payload.error ||
            (kind === "quiz"
              ? lang === "vi"
                ? "Không thể tạo bộ Quiz."
                : "Failed to generate Quiz."
              : lang === "vi"
                ? "Không thể tạo bộ Flashcards."
                : "Failed to generate Flashcards."),
          );
        }
        setLesson(payload.lesson);
        saveStoredLesson(payload.lesson);
        setStored(loadStoredLessons());
        setSavedId(payload.lesson.id);
        setActiveLessonId(payload.lesson.id);
        if (kind === "quiz") {
          setNotice(
            lang === "vi"
              ? `Đã tạo "${payload.quizSet?.title || "Bộ Quiz mới"}" (${payload.quizSet?.questions?.length ?? 0} câu).`
              : `Created "${payload.quizSet?.title || "New Quiz"}" (${payload.quizSet?.questions?.length ?? 0} questions).`,
          );
        } else {
          setNotice(
            lang === "vi"
              ? `Đã tạo ${payload.flashcards?.length ?? 0} Flashcards ôn tập cho bài học.`
              : `Generated ${payload.flashcards?.length ?? 0} study flashcards.`,
          );
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusyFlag(false);
      }
    },
    [ensureCourseOnServer, lang, lesson],
  );

  const remove = useCallback((id: string) => {
    setStored(deleteStoredLesson(id));
  }, []);

  const copyJson = useCallback(async () => {
    if (!lesson) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(lesson, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError(t.clipboardBlocked);
    }
  }, [lesson, t]);

  /**
   * Real files go through /api/extract, which understands PDF, DOCX and XLSX
   * and reports honestly when a PDF is a scan or uses a legacy font. Reading
   * the bytes here in the browser produced nothing but mojibake for those.
   */
  const uploadFiles = useCallback(async (files: File[]) => {
    if (files.length === 0) return;

    setExtracting(true);
    setExtractError(null);
    const notes: string[] = [];
    const severeNotes: string[] = [];

    try {
      const form = new FormData();
      files.forEach((f) => form.append("files", f));
      const response = await fetch("/api/extract", { method: "POST", body: form });
      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        text?: string;
        docs?: {
          name: string;
          chars: number;
          pages?: number;
          note?: string;
          truncated?: boolean;
          vietnamese: { fixed: number; suspect: boolean; severe: boolean; examples: string[] };
        }[];
      };

      if (!response.ok) {
        setExtractError(`${t.extractFailed} (${response.status}).`);
        return;
      }

      for (const doc of payload.docs ?? []) {
        if (doc.note) notes.push(`${doc.name}: ${doc.note}`);
        if (doc.truncated) notes.push(`${doc.name}: ${t.extractTruncated}.`);
        if (doc.vietnamese.suspect) {
          notes.push(
            `${doc.name}: ${t.extractOldFont}` +
            (doc.vietnamese.examples.length
              ? ` (${t.extractExamplePrefix} ${doc.vietnamese.examples.join(", ")})`
              : "") +
            `. ${t.extractRecheck}`,
          );
          if (doc.vietnamese.severe) severeNotes.push(doc.name);
        }
      }

      if (payload.text) setReferenceText(payload.text);
      setExtractError(notes.length ? notes.join(" ") : null);
      setSevereDocs(severeNotes);
    } catch {
      setExtractError(t.extractServerDown);
    } finally {
      setExtracting(false);
    }
  }, [t]);

  const handleFilePick = (event: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(event.target.files ?? []);
    event.target.value = "";
    void uploadFiles(picked);
  };

  const downloadJson = useCallback(async () => {
    if (!lesson) return;
    const response = await fetch("/api/export/json", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ lesson }),
    });
    if (!response.ok) {
      setError(t.exportFailed);
      return;
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${slugify(lesson.title) || "bai-giang"}.lesson.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }, [lesson]);

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="flex items-center gap-3 text-3xl font-bold tracking-tight text-mist-50 sm:text-4xl">
            <WandSparkles className="h-7 w-7 shrink-0 text-brand-300 sm:h-8 sm:w-8" />
            {t.createLesson}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-mist-300 sm:text-base">
            {t.introLead}{" "}
            <Link href="/lesson" className="text-brand-200 underline">
              {t.introPlayer}
            </Link>
            .
          </p>
        </div>
        <div className="shrink-0">
          {status?.configured ? (
            <span className="chip border-brand-600/60 bg-brand-500/10 text-brand-200">
              <CircleCheck className="h-3.5 w-3.5" />{" "}
              {status.providerKind === "cli"
                ? // No key exists for a CLI provider, so a masked hint would render
                // as a dangling "· " at the end of the chip.
                `${status.providerLabel} · ${status.model}`
                : `${status.model} · ${status.keyHint}`}
            </span>
          ) : (
            <Link href="/setup" className="btn-gold">
              <KeyRound className="h-4 w-4" />{" "}
              {status?.providerKind === "cli" ? t.setupCli : t.setupKey}
            </Link>
          )}
        </div>
      </header>

      {!status?.configured ? (
        <p className="flex items-start gap-2 rounded-xl border border-gold-500/40 bg-gold-500/[0.08] px-3.5 py-3 text-sm text-mist-200">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-gold-300" />
          {status?.providerKind === "cli" ? (
            <>
              {t.warnCliLead}{" "}
              <strong className="mx-1">{t.setupCli}</strong> {t.warnCliTail}
            </>
          ) : (
            <>
              {t.warnKeyLead}{" "}
              <strong className="mx-1">{t.setupKey}</strong> {t.warnKeyTail}
            </>
          )}
        </p>
      ) : null}

      {/*
        The form is one question — "what are you teaching?" — plus a context box
        and one big button. Subject, level, scene count and length are folded
        away: a newcomer facing seven controls before typing a word never gets
        to their first lesson.
      */}
      <section data-tour="studio-topic" className="panel space-y-5 p-5 sm:p-6">
        <div>
          <label className="label flex items-center gap-2 text-sm font-bold text-mist-200" htmlFor="topic">
            <TextCursorInput className="h-4 w-4 text-brand-300" />
            {t.topicLabel}
          </label>
          <textarea
            id="topic"
            value={topic}
            onChange={(event) => setTopic(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void generate();
              }
            }}
            rows={2}
            className="field resize-y font-sans text-base sm:text-lg"
            placeholder={t.topicPlaceholder}
          />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="label flex items-center gap-1.5 text-xs font-semibold text-mist-300" htmlFor="notes">
              <Sparkles className="h-3.5 w-3.5 text-brand-300" />
              <span>{t.notesLabel}</span>
              <span className="text-[11px] font-normal text-mist-400">{t.notesOptional}</span>
            </label>
            {notes ? (
              <button
                type="button"
                onClick={() => setNotes("")}
                className="text-[11px] text-mist-400 hover:text-mist-200 transition-colors underline underline-offset-2"
              >
                {lang === "vi" ? "Xoá ghi chú" : "Clear"}
              </button>
            ) : null}
          </div>
          <textarea
            id="notes"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            rows={1}
            className="field min-h-[2.65rem] resize-y font-sans text-xs sm:text-sm"
            placeholder={t.notesPlaceholder}
          />
          {/* Quick chips */}
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-mist-400">{lang === "vi" ? "Gợi ý nhanh:" : "Quick add:"}</span>
            {[
              {
                label: t.chipStraightforward,
                text: lang === "vi" ? "Giải thích súc tích, trực diện (straightforward), ngắn gọn" : "Explain straightforwardly and concisely",
              },
              {
                label: t.chipFormulas,
                text: lang === "vi" ? "Tập trung giải thích bản chất công thức và bài tập áp dụng" : "Focus on formula intuition and practice problems",
              },
              {
                label: t.chipRealWorld,
                text: lang === "vi" ? "Đưa vào nhiều ví dụ đời sống thực tế sinh động" : "Include vivid real-world and everyday examples",
              },
              {
                label: t.chipBeginner,
                text: lang === "vi" ? "Dễ hiểu cho người mới bắt đầu, giải thích từng bước" : "Beginner-friendly, step-by-step intuition",
              },
              {
                label: t.chipVisuals,
                text: lang === "vi" ? "Thêm ảnh minh họa trực quan sinh động cho các khái niệm và hiện tượng" : "Add vivid visual illustrations for concepts and phenomena",
              },
            ].map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => appendNote(chip.text)}
                className="inline-flex items-center gap-1 rounded-lg border border-ink-700/80 bg-ink-900/60 px-2.5 py-1 text-[11px] font-medium text-mist-300 transition-colors hover:border-brand-500/50 hover:bg-brand-500/10 hover:text-mist-100 active:scale-[0.98]"
              >
                <span className="text-brand-400">+</span>
                <span>{chip.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <StylePicker value={styleId} onChange={chooseStyle} />
        </div>

        <div>
          <LengthPicker value={lessonLength} onChange={setLessonLength} />
        </div>

        <div className="space-y-1.5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label mb-1 flex items-center gap-1.5">
                <Globe className="h-3.5 w-3.5 text-mist-400" />
                {t.studioLessonLanguage}
              </label>
              <LanguagePicker
                value={language}
                onChange={chooseLanguage}
                missing={languageMissing}
              />
            </div>
            <div>
              <VoiceChooser
                value={voice}
                onChange={setVoice}
                topic={topic}
                language={language}
              />
            </div>
          </div>
          {!isLessonLanguage(language) ? (
            <p
              className={`text-xs ${languageMissing ? "font-medium text-amber-600 dark:text-amber-300" : "text-mist-400"
                }`}
            >
              {t.languageRequiredHint}
            </p>
          ) : null}
        </div>

        {/* Context: the part a teacher actually reaches for. */}
        <div
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            void uploadFiles(Array.from(event.dataTransfer.files));
          }}
          className={`rounded-xl border-2 border-dashed p-3 transition-colors ${dragging ? "border-brand-400 bg-brand-500/10" : "border-ink-700/80 bg-ink-950/40"
            }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-mist-300">
              <span className="font-medium text-mist-100">{t.contextLabel}</span>{" "}
              {t.contextDrop}{" "}
              <label
                htmlFor="material"
                className="cursor-pointer text-brand-200 underline underline-offset-2"
              >
                {t.contextPick}
              </label>
            </p>
            <span className="text-xs text-mist-400">
              {extracting ? (
                <span className="inline-flex items-center gap-1.5 text-brand-300">
                  <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> {t.contextReading}
                </span>
              ) : referenceText ? (
                <span className="font-mono text-brand-300">
                  {referenceText.length.toLocaleString(lang === "vi" ? "vi-VN" : "en-US")}{" "}
                  {t.contextChars}
                </span>
              ) : (
                "PDF · Word · Excel · TXT"
              )}
            </span>
          </div>
          <input
            type="file"
            id="material"
            accept=".pdf,.docx,.xlsx,.xls,.txt,.md,.markdown,.csv,.json"
            multiple
            onChange={handleFilePick}
            disabled={extracting}
            className="sr-only"
          />
          {extractError && (
            <p
              className={`mt-2.5 rounded-lg border px-3 py-2 text-xs leading-relaxed ${severeDocs.length
                ? "border-ember-500/50 bg-ember-500/10 text-mist-100"
                : "border-gold-500/40 bg-gold-500/[0.08] text-mist-100"
                }`}
            >
              {extractError}
            </p>
          )}
        </div>

        {/* Advanced Settings (Cài đặt nâng cao) */}
        <div data-tour="advanced-settings" className="rounded-2xl border border-ink-700/80 bg-ink-900/50 backdrop-blur-sm overflow-hidden transition-all">
          <button
            type="button"
            onClick={() => setShowAdvanced((prev) => !prev)}
            className="w-full flex items-center justify-between p-4 text-left hover:bg-ink-800/40 transition-colors"
            aria-expanded={showAdvanced}
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-500/10 text-brand-400 border border-brand-500/20">
                <SlidersHorizontal className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-mist-100">
                    {t.advancedSettingsTitle}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-md border border-ink-700/80 bg-ink-800/60 px-2 py-0.5 text-[11px] font-medium text-mist-300">
                      <Palette className="h-3 w-3 text-amber-400" />
                      {slideThemeLabel(resolveSlideTheme(theme), lang)}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md border border-ink-700/80 bg-ink-800/60 px-2 py-0.5 text-[11px] font-medium text-mist-300">
                      <Sparkles className="h-3 w-3 text-emerald-400" />
                      {motionLabel(motion, t)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-brand-300 shrink-0 ml-3">
              <span>{showAdvanced ? t.advancedSettingsCollapse : t.advancedSettingsExpand}</span>
              {showAdvanced ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </div>
          </button>

          {showAdvanced && (
            <div className="p-4 sm:p-5 pt-4 space-y-4 border-t border-ink-800/80">
              {/* 1. Theme & Pattern */}
              <div>
                <p className="label mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-mist-300">
                  <Palette className="h-3.5 w-3.5 text-amber-400" />
                  {t.advancedSectionAppearance}
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <ThemePicker value={theme} onChange={setTheme} open={themeOpen} setOpen={setThemeOpen} />
                  </div>
                  <div>
                    <p className="label flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 text-mist-400" />
                      {t.patternLabel}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {SLIDE_PATTERNS.map((id) => {
                        const labels: Record<string, string> = {
                          none: t.patternNone,
                          dots: t.patternDots,
                          grid: t.patternGrid,
                          bands: t.patternBands,
                          rings: t.patternRings,
                          waves: t.patternWaves,
                        };
                        const active = pattern === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setPattern(id)}
                            aria-pressed={active}
                            className={`min-w-[4rem] flex-1 rounded-xl border p-1.5 transition-colors ${active
                              ? "border-brand-500 bg-brand-500/15 text-brand-100"
                              : "border-ink-700 hover:border-brand-700 hover:text-mist-100"
                              }`}
                          >
                            <span
                              aria-hidden="true"
                              className="block h-8 w-full rounded-lg border border-ink-700/60"
                              style={patternSwatch(id, resolveSlideTheme(theme).palette)}
                            />
                            <span className="mt-1 block text-center text-[10px] font-medium">
                              {labels[id] ?? id}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* 3. Entrance Motion */}
              <div>
                <p className="label mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-mist-300">
                  <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
                  {t.advancedSectionMotion}
                </p>
                <MotionPicker value={motion} onChange={setMotion} />
              </div>

              {/* 4. Presentation & Teaching Aids */}
              <div>
                <p className="label mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-mist-300">
                  <MousePointerClick className="h-3.5 w-3.5 text-brand-400" />
                  {t.advancedSectionAids}
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <ImageModeToggle value={useImages} onChange={setUseImages} />
                  <PointerModeToggle
                    visible={showPointer}
                    onToggle={setShowPointer}
                    color={pointerColor}
                    onColor={setPointerColor}
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              data-tour="studio-submit"
              onClick={() => {
                if (!tourHighlightSubmit) void generate();
              }}
              className={`inline-flex select-none items-center justify-center gap-2.5 rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-ember-500 hover:from-amber-400 hover:to-orange-400 text-white font-bold px-7 py-3 text-base shadow-xl shadow-orange-500/25 active:scale-95 transition-all duration-150 ${tourHighlightSubmit
                ? "opacity-100"
                : "disabled:cursor-not-allowed disabled:opacity-45"
                }`}
              style={tourHighlightSubmit ? { opacity: 1 } : undefined}
              disabled={
                !tourHighlightSubmit &&
                (busy || !status?.configured || !topic.trim() || !isLessonLanguage(language))
              }
            >
              {busy ? (
                <LoaderCircle className="h-5 w-5 animate-spin" />
              ) : (
                <WandSparkles className="h-5 w-5" />
              )}
              {busy ? t.creating : t.createLesson}
            </button>
            {busy ? (
              <button
                type="button"
                onClick={() => setCancelConfirmOpen(true)}
                className="inline-flex select-none items-center justify-center gap-2 rounded-xl border border-ember-500/40 bg-ember-500/10 hover:bg-ember-500/20 text-ember-300 hover:text-ember-200 font-semibold px-5 py-3 text-sm transition-all duration-150 active:scale-95 cursor-pointer shadow-sm"
              >
                <CircleX className="h-4 w-4 text-ember-400" />
                {t.cancelCreation}
              </button>
            ) : null}
            <span className="text-xs sm:text-sm font-medium text-mist-400">{t.createHint}</span>
          </div>

          <div className="flex items-center gap-3 text-xs text-mist-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              {t.settingsAutoSaved}
            </span>
            {hasCustomSettings ? (
              <button
                type="button"
                onClick={resetToDefaults}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/45 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-700 shadow-xs transition-all hover:border-amber-400/70 hover:bg-amber-500/25 active:scale-95 dark:text-amber-300"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                {t.resetSettings}
              </button>
            ) : null}
          </div>
        </div>

        {busy || stream.progress.steps.length > 0 || streamError ? (
          <GenerationTimeline
            progress={stream.progress}
            onCancel={() => setCancelConfirmOpen(true)}
          />
        ) : null}
        <CancelCreationModal
          isOpen={cancelConfirmOpen && busy}
          onClose={() => setCancelConfirmOpen(false)}
          onConfirm={() => {
            setCancelConfirmOpen(false);
            cancel();
          }}
        />
        {busy ? (
          <p className="mt-3 text-xs text-mist-400">
            {t.draftBefore}{" "}
            <Link href="/library" className="text-brand-200 underline underline-offset-2">
              {t.draftLibrary}
            </Link>{" "}
            {t.draftAfter}
          </p>
        ) : null}
        {!lesson && stream.progress.liveScenes.length > 0 ? (
          <PremierePlayer
            scenes={stream.progress.liveScenes}
            language={stream.progress.language ?? language}
            running={busy}
            done={stream.progress.done}
            progress={stream.progress.percent}
            lessonId={stream.progress.lessonId ?? ""}
          />
        ) : null}
        {!lesson && stream.progress.log.length > 0 ? (
          <RunLog log={stream.progress.log} />
        ) : null}

        {error || streamError ? (
          <p className="flex items-start gap-2 rounded-xl border border-ember-500/50 bg-ember-500/10 px-3.5 py-2.5 text-sm text-mist-100">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-ember-400" />
            <span className="min-w-0 break-words">{error ?? streamError}</span>
          </p>
        ) : null}
      </section>

      {lesson ? (
        <section className="panel p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-mist-50">{lesson.title}</h2>
              <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-mist-500">
                <span className="chip">{lesson.subject}</span>
                {lesson.grade ? <span className="chip">{lesson.grade}</span> : null}
                <span className="chip">
                  {formatClock(lesson.duration, false)} · {lesson.scenes.length}{" "}
                  {t.sceneUnit}
                </span>
                {lesson.model ? <span className="chip">{lesson.model}</span> : null}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void save()}
                disabled={saving}
                className="btn-primary"
              >
                {saving ? (
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                ) : savedId === lesson.id ? (
                  <CircleCheck className="h-4 w-4" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                {saving
                  ? t.saving
                  : savedId === lesson.id
                    ? t.saved
                    : t.saveToLibrary}
              </button>
              <button
                type="button"
                onClick={() => openInPlayer(lesson)}
                className="btn-gold"
              >
                <Play className="h-4 w-4" /> {t.openInPlayer}
              </button>
              <button
                type="button"
                onClick={() => void generatePostStudy("quiz")}
                disabled={generatingQuiz || generatingCards}
                className="btn-ghost border border-brand-500/40 bg-brand-500/10 text-brand-200 hover:bg-brand-500/20"
              >
                {generatingQuiz ? (
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                ) : (
                  <HelpCircle className="h-4 w-4" />
                )}
                {generatingQuiz
                  ? lang === "vi"
                    ? "Đang tạo Quiz…"
                    : "Creating Quiz…"
                  : lang === "vi"
                    ? "Tạo Quiz"
                    : "Generate Quiz"}
              </button>
              <button
                type="button"
                onClick={() => void generatePostStudy("flashcards")}
                disabled={generatingQuiz || generatingCards}
                className="btn-ghost border border-emerald-500/40 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20"
              >
                {generatingCards ? (
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                ) : (
                  <Layers className="h-4 w-4" />
                )}
                {generatingCards
                  ? lang === "vi"
                    ? "Đang tạo Flashcards…"
                    : "Creating Flashcards…"
                  : lang === "vi"
                    ? "Tạo Flashcards"
                    : "Generate Flashcards"}
              </button>
              {(lesson.quizSets?.length ?? 0) > 0 ? (
                <Link
                  href={`/quiz?c=${encodeURIComponent(lesson.id)}`}
                  className="btn-ghost border border-ink-700 text-mist-100 hover:border-brand-500"
                >
                  {lang === "vi"
                    ? `Làm Quiz (${lesson.quizSets?.length}) →`
                    : `Open Quiz (${lesson.quizSets?.length}) →`}
                </Link>
              ) : null}
              {(lesson.flashcards?.length ?? 0) > 0 ? (
                <Link
                  href={`/flashcard?c=${encodeURIComponent(lesson.id)}`}
                  className="btn-ghost border border-ink-700 text-mist-100 hover:border-emerald-500"
                >
                  {lang === "vi"
                    ? `Xem Flashcards (${lesson.flashcards?.length}) →`
                    : `Open Flashcards (${lesson.flashcards?.length}) →`}
                </Link>
              ) : null}
            </div>
          </div>

          <ol className="mt-4 space-y-2">
            {lesson.scenes.map((scene) => (
              <li
                key={scene.id}
                className="rounded-xl border border-ink-700/70 bg-ink-950/50 p-3.5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="chip border-brand-700/60 bg-brand-500/10 text-brand-200">
                    {sceneKindLabel(scene.kind, lang)}
                  </span>
                  <span className="font-mono text-[11px] text-mist-500">
                    {formatClock(scene.start, false)} →{" "}
                    {formatClock(scene.start + scene.duration, false)}
                  </span>
                  <span className="ml-auto font-mono text-[11px] text-mist-500">
                    {scene.duration.toFixed(0)}s
                  </span>
                </div>
                <p className="mt-2 font-semibold text-mist-100">{scene.title}</p>
                {scene.subtitle ? (
                  <p className="mt-0.5 text-sm text-mist-400">{scene.subtitle}</p>
                ) : null}
                <ul className="mt-2 space-y-1">
                  {scene.bullets.map((bullet) => (
                    <li key={bullet} className="flex gap-2 text-sm text-mist-300">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-400" />
                      {bullet}
                    </li>
                  ))}
                </ul>
                {scene.formula ? <PreviewFormula formula={scene.formula} /> : null}
                {scene.narration ? (
                  <p className="mt-2 border-l-2 border-brand-600/70 pl-3 text-xs italic text-mist-400">
                    {scene.narration}
                  </p>
                ) : null}
              </li>
            ))}
          </ol>

          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={() => void copyJson()} className="btn-ghost">
              <Copy className="h-4 w-4" /> {copied ? t.copied : "Copy JSON"}
            </button>
            <button
              type="button"
              onClick={() => void downloadJson()}
              className="btn-ghost"
            >
              <Download className="h-4 w-4" /> {t.downloadJson}
            </button>
            <button
              type="button"
              onClick={() => setLesson(null)}
              className="btn-ghost ml-auto text-mist-400"
            >
              {t.discardResult}
            </button>
          </div>

          <RunLog log={stream.progress.log} />
        </section>
      ) : null}

      <section className="panel p-4 sm:px-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-mist-100">
            <FolderOpen className="h-4 w-4 text-brand-300" />
            {t.libraryTitle} ({stored.length})
          </h2>
          <span className="text-xs text-mist-500">{t.libraryStorage}</span>
        </div>

        {stored.length === 0 ? (
          <p className="mt-1.5 text-xs text-mist-400">{t.libraryEmpty}</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {stored.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center gap-2 rounded-xl border border-ink-700/70 bg-ink-950/50 px-3.5 py-2.5"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-mist-100">
                    {item.title}
                  </span>
                  <span className="mt-0.5 block font-mono text-[11px] text-mist-500">
                    {item.subject} · {formatClock(item.duration, false)} ·{" "}
                    {item.scenes.length} {t.sceneUnit}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => openInPlayer(item)}
                  className="btn-ghost px-3 py-1.5 text-xs"
                >
                  <Play className="h-3.5 w-3.5" /> {t.open}
                </button>
                <button
                  type="button"
                  onClick={() => remove(item.id)}
                  className="btn-icon h-8 w-8"
                  aria-label={`${t.deleteItem} ${item.title}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/**
 * The narration voice, chosen by ear.
 *
 * The alternative is a `<select>` of names in the player, which asks a teacher to
 * pick "Hoài My" or "Nam Minh" on the strength of a Vietnamese-language label and
 * then find out. So the choice is made here, before generation, and every option
 * can be played.
 *
 * The sample is the actual lesson topic rather than a stock line, because the
 * thing a teacher is judging is whether *this* sentence sounds right in this
 * voice — and a generic demo sentence hides exactly the accents and pacing that
 * make one voice suit a lesson and another not.
 */
/** How many voices stay on screen before the list opens. */
const TOP_VOICES = 10;

function VoiceChooser({
  value,
  onChange,
  topic,
  language,
}: {
  value: string;
  onChange: (id: string) => void;
  topic: string;
  language: string;
}) {
  const t = useCopy(COPY);
  const [voices, setVoices] = useState<{ id: string; label: string; language?: string; provider?: string; note?: string }[]>([]);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [playing, setPlaying] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [engine, setEngine] = useState<{ engine: string; localReady: boolean } | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const hasLanguage = isLessonLanguage(language);

  useEffect(() => {
    if (!hasLanguage) setOpen(false);
  }, [hasLanguage]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/tts")
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (cancelled || !Array.isArray(data?.voices)) return;
        setVoices(data.voices);
        setEngine({
          engine: typeof data.engine === "string" ? data.engine : "cloud",
          localReady: Boolean(data.local?.ready),
        });
      })
      .catch(() => setError(t.voiceLoadFailed));
    return () => {
      cancelled = true;
      audioRef.current?.pause();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Click outside to close dropdown
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // One sample at a time.
  const preview = async (id: string) => {
    if (!hasLanguage) return;
    audioRef.current?.pause();
    setError(null);
    if (playing === id) {
      setPlaying(null);
      return;
    }
    setPlaying(id);
    const defaultPreview =
      language === "vi"
        ? "Xin chào, đây là giọng đọc của bài giảng."
        : "Hello, this is the narration voice for the lesson.";
    try {
      const response = await fetch("/api/tts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          text: topic.trim().slice(0, 240) || defaultPreview,
          voice: id,
          language,
        }),
      });
      if (!response.ok) throw new Error("tts");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => {
        setPlaying(null);
        URL.revokeObjectURL(url);
      };
      await audio.play();
    } catch {
      setPlaying(null);
      setError(t.voicePreviewFailed);
    }
  };

  // Strict per-language pool: never mix Vietnamese and English voices in the picker.
  const languageVoices = useMemo(() => {
    if (!hasLanguage) return [];
    const pool: Array<{ id: string; label: string; language?: string; provider?: string; note?: string }> =
      voices.length > 0 ? voices : [...voicesForLanguage(language)];
    return pool.filter((v) => voiceMatchesLanguage(v.id, language));
  }, [hasLanguage, language, voices]);

  const selectedVoice = languageVoices.find((v) => v.id === value);
  const isPlayingCurrent = playing === value;

  // Filter voices by search query
  const needle = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!needle) return languageVoices;
    return languageVoices.filter(
      (v) =>
        v.label.toLowerCase().includes(needle) ||
        v.id.toLowerCase().includes(needle) ||
        (v.provider && v.provider.toLowerCase().includes(needle)) ||
        (v.note && v.note.toLowerCase().includes(needle)),
    );
  }, [languageVoices, needle]);

  // Group filtered voices by provider/category
  const groups = useMemo(() => {
    const localAi = filtered.filter((v) => v.provider === "vieneu");
    const cloud = filtered.filter((v) => !v.provider || v.provider === "edge");
    const piper = filtered.filter(
      (v) => v.provider === "piper" || (v.provider && v.provider !== "vieneu" && v.provider !== "edge"),
    );

    return [
      { id: "vieneu", label: t.voiceGroupLocal, items: localAi },
      { id: "cloud", label: t.voiceGroupCloud, items: cloud },
      { id: "piper", label: t.voiceGroupPiper, items: piper },
    ].filter((g) => g.items.length > 0);
  }, [filtered, t]);

  return (
    <div ref={rootRef} className="relative">
      <div className="flex items-center justify-between pb-1">
        <label className="label mb-0 flex items-center gap-1.5" htmlFor="voice-select">
          <AudioLines className="h-3.5 w-3.5 text-mist-400" />
          {t.voiceLabel}
        </label>
        {hasLanguage && selectedVoice ? (
          <button
            type="button"
            onClick={() => void preview(selectedVoice.id)}
            title={`${t.voicePreview} ${selectedVoice.label}`}
            className="inline-flex items-center gap-1 text-xs text-brand-300 transition-colors hover:text-brand-200"
          >
            {isPlayingCurrent ? (
              <Pause className="h-3.5 w-3.5 animate-pulse text-amber-400" />
            ) : (
              <Volume2 className="h-3.5 w-3.5" />
            )}
            <span>{isPlayingCurrent ? `${t.voicePreview}…` : t.voicePreview}</span>
          </button>
        ) : null}
      </div>

      <div className="relative">
        <button
          id="voice-select"
          type="button"
          disabled={!hasLanguage}
          onClick={() => {
            if (!hasLanguage) return;
            setOpen((prev) => !prev);
            setTimeout(() => searchInputRef.current?.focus(), 50);
          }}
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-label={t.voiceSelect}
          className="flex w-full items-center justify-between gap-2 rounded-xl border border-ink-700 bg-ink-900/60 px-3 py-2.5 text-left text-sm text-mist-100 transition-all hover:border-brand-500 hover:bg-ink-850 focus:outline-none focus:ring-1 focus:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-55 disabled:hover:border-ink-700 disabled:hover:bg-ink-900/60"
        >
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Volume2 className="h-4 w-4 shrink-0 text-mist-400" />
            <span className={`truncate font-medium ${hasLanguage ? "text-mist-100" : "text-mist-400"}`}>
              {!hasLanguage
                ? t.voiceSelectLanguageFirst
                : selectedVoice
                  ? selectedVoice.label
                  : voices.length === 0
                    ? t.voiceLoading
                    : value || t.voiceSelect}
            </span>
            {selectedVoice?.provider === "vieneu" ? (
              <span className="shrink-0 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                AI Local
              </span>
            ) : null}
            {selectedVoice && !selectedVoice.provider ? (
              <span className="shrink-0 rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold text-sky-300">
                Cloud
              </span>
            ) : null}
            {selectedVoice?.provider === "piper" ? (
              <span className="shrink-0 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                Offline
              </span>
            ) : null}
          </div>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-mist-400 transition-transform ${open ? "rotate-180" : ""}`}
          />
        </button>

        {open ? (
          <div className="absolute left-0 z-40 mt-1.5 w-full min-w-[280px] overflow-hidden rounded-xl border border-ink-700 bg-ink-900 shadow-2xl backdrop-blur-md">
            <div className="flex items-center gap-2 border-b border-ink-800 bg-ink-950/80 px-3 py-2">
              <Search className="h-4 w-4 shrink-0 text-mist-500" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.voiceSearch}
                aria-label={t.voiceSearch}
                className="min-w-0 flex-1 bg-transparent text-sm text-mist-100 placeholder:text-mist-500 focus:outline-none"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="text-xs text-mist-400 hover:text-mist-200"
                >
                  ✕
                </button>
              ) : null}
            </div>

            <ul role="listbox" className="max-h-64 overflow-y-auto py-1">
              {groups.length === 0 ? (
                <li className="px-3 py-4 text-center text-xs text-mist-500">
                  {t.voiceNoMatches}
                </li>
              ) : (
                groups.map((group) => (
                  <li key={group.id} className="py-1">
                    <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-mist-500">
                      {group.label} ({group.items.length})
                    </div>
                    {group.items.map((option) => {
                      const isSelected = value === option.id;
                      const isOptionPlaying = playing === option.id;
                      return (
                        <div
                          key={option.id}
                          onClick={() => {
                            onChange(option.id);
                            setOpen(false);
                          }}
                          className={`group flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-xs transition-colors ${isSelected
                            ? "bg-brand-500/15 font-medium text-mist-50"
                            : "text-mist-300 hover:bg-ink-800/80 hover:text-mist-100"
                            }`}
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-2">
                            <Check
                              className={`h-3.5 w-3.5 shrink-0 ${isSelected ? "text-brand-400" : "text-transparent"
                                }`}
                            />
                            <span className="truncate">{option.label}</span>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void preview(option.id);
                            }}
                            title={`${t.voicePreview} ${option.label}`}
                            aria-label={`${t.voicePreview} ${option.label}`}
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg transition-colors ${isOptionPlaying
                              ? "bg-brand-500/30 text-brand-300"
                              : "text-mist-400 hover:bg-ink-700 hover:text-mist-100"
                              }`}
                          >
                            {isOptionPlaying ? (
                              <Pause className="h-3 w-3 animate-pulse text-amber-400" />
                            ) : (
                              <Volume2 className="h-3 w-3" />
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </li>
                ))
              )}
            </ul>
          </div>
        ) : null}
      </div>

      {engine?.engine === "local" ? (
        <p className="mt-1.5 text-[11px] leading-relaxed text-mist-500">
          {engine.localReady ? t.voiceLocalTempo : t.voiceLocalMissing}{" "}
          <Link href="/setup" className="text-brand-300 underline underline-offset-2">
            {t.voiceLocalSetup}
          </Link>
        </p>
      ) : null}
      {error ? <p className="mt-1 text-xs text-ember-300">{error}</p> : null}
    </div>
  );
}


/**
 * Illustrations on or off for the generated deck.
 *
 * A switch rather than a checkbox because it is a mode, not a field to fill in,
 * and the label has to carry the consequence: the model writes an illustration
 * prompt for nearly every teaching scene, and the player renders it through the
 * AI picture service (pollinations.ai, no key), so this costs a handful of
 * generated pictures per deck and adds an "AI" credit line under each one.
 *
 * The server enforces it, not this component — see `useImages` in the generation
 * route. The switch only says which way to aim.
 */
/**
 * Track + sliding knob driven by React `checked` state so the nested knob moves
 * smoothly (CSS `peer-checked:` only targets siblings, not grandchildren), while
 * the hidden checkbox retains keyboard focus via `peer-focus-visible`.
 *
 * Uses a single `h-5 w-9` pill with `ring-1` (uniform 1px outer frame drawn on
 * the same rounded path) and an `absolute top-[3px] left-[3px]` knob so top,
 * bottom, and end clearances stay symmetric at 3px with no nested-box subpixel
 * clipping.
 */
function SwitchPill({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 rounded-full transition-colors duration-200 ease-out peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-400 ${checked
        ? "bg-brand-500 ring-1 ring-ink-500"
        : "bg-ink-800 ring-1 ring-ink-600"
        }`}
    >
      <span
        className={`absolute top-[3px] left-[3px] h-3.5 w-3.5 rounded-full transition-all duration-200 ease-out ${checked
          ? "translate-x-4 bg-white shadow-sm"
          : "translate-x-0 bg-mist-300"
          }`}
      />
    </span>
  );
}

function ImageModeToggle({
  value,
  onChange,
}: {
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  const t = useCopy(COPY);
  return (
    <div className="rounded-xl border border-ink-700/80 bg-ink-950/35 p-3">
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={value}
          onChange={(event) => onChange(event.target.checked)}
          className="peer sr-only"
        />
        <SwitchPill checked={value} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-mist-100">
            <ImageIcon className="h-3.5 w-3.5 shrink-0 text-mist-400" />
            <span>{value ? t.imageOn : t.imageOff}</span>
          </span>
          <span className="mt-1 block text-xs leading-relaxed text-mist-400">
            {value ? t.imageOnHint : t.imageOffHint}
          </span>
        </span>
      </label>
    </div>
  );
}

/**
 * Pointer dot on or off, plus its colour.
 *
 * On is the default: the dot walks the slide in step with the narration and
 * tells the eye where to look. Off is for teachers who present the deck
 * themselves — the narration text stays, only the dot goes. The colour
 * swatches appear only while the pointer is on, because picking a colour for
 * something switched off is a question nobody asked.
 */
const POINTER_COLORS: { id: string; hex: string; label: CopyKey }[] = [
  { id: "amber", hex: "#f59e0b", label: "colorAmber" },
  { id: "red", hex: "#ef4444", label: "colorRed" },
  { id: "green", hex: "#22c55e", label: "colorGreen" },
  { id: "blue", hex: "#3b82f6", label: "colorBlue" },
  { id: "orange", hex: "#f97316", label: "colorOrange" },
  { id: "pink", hex: "#ec4899", label: "colorPink" },
];

function PointerModeToggle({
  visible,
  onToggle,
  color,
  onColor,
}: {
  visible: boolean;
  onToggle: (value: boolean) => void;
  color: string;
  onColor: (hex: string) => void;
}) {
  const t = useCopy(COPY);
  return (
    <div className="rounded-xl border border-ink-700/80 bg-ink-950/35 p-3">
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={visible}
          onChange={(event) => onToggle(event.target.checked)}
          className="peer sr-only"
        />
        <SwitchPill checked={visible} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-mist-100">
            <MousePointerClick className="h-3.5 w-3.5 shrink-0 text-mist-400" />
            <span>{visible ? t.pointerOn : t.pointerOff}</span>
          </span>
          <span className="mt-1 block text-xs leading-relaxed text-mist-400">
            {visible ? t.pointerOnHint : t.pointerOffHint}
          </span>
        </span>
      </label>
      {visible ? (
        <span className="mt-2.5 flex flex-wrap items-center gap-2 pl-12">
          {POINTER_COLORS.map((option) => {
            const active = color.toLowerCase() === option.hex;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => onColor(option.hex)}
                title={t[option.label]}
                aria-label={`${t.pointerColor} ${t[option.label]}`}
                aria-pressed={active}
                style={{ backgroundColor: option.hex }}
                className={`h-5 w-5 rounded-full border-2 transition-transform ${active
                  ? "scale-110 border-mist-50"
                  : "border-transparent hover:scale-105"
                  }`}
              />
            );
          })}
        </span>
      ) : null}
    </div>
  );
}

/**
 * Which kind of deck to make.
 *
 * The first control in the panel, because it is the one question whose answer
 * changes everything else: the paper, whether slides carry pictures, how much
 * text fits on one, and the voice the narration is written in. The two pickers
 * below it are the escape hatch for when the bundled defaults are not right.
 *
 * Each option shows its own palette, so the choice is made on what the deck will
 * look like rather than on what it is called.
 */
/**
 * How long the lesson should be.
 *
 * The scale is labelled by duration and annotated with the slide count, because
 * those are the two numbers a teacher actually reasons about. A bare "1–2 phút" is
 * ambiguous — a two-minute deck is five slides or fifty — and the scene count is
 * what says whether the depth is right. It is also the number the generation
 * prompt is held to, so showing it shows the contract rather than a wish.
 *
 * The long option warns about its cost, on the card, where it is still useful to
 * someone. Sixty to ninety-five scenes is a real generation; a teacher who
 * reaches for it without being told will assume it is a button and then wait.
 */
function LengthPicker({
  value,
  onChange,
}: {
  value: LessonLengthId;
  onChange: (next: LessonLengthId) => void;
}) {
  const t = useCopy(COPY);
  const lang = useLang();
  return (
    <div>
      <p className="label mb-1.5 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-mist-300">
        <Timer className="h-3.5 w-3.5 text-brand-300" />
        {t.lengthLabel}
      </p>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {LESSON_LENGTHS.map((preset) => {
          const active = preset.id === value;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onChange(preset.id)}
              aria-pressed={active}
              className={`rounded-xl border px-3.5 py-3 text-left transition-all ${active
                ? "border-brand-500 bg-brand-500/18 shadow-sm ring-1 ring-brand-500/40"
                : "border-ink-700/80 bg-ink-950/35 hover:border-ink-500 hover:bg-ink-800/60"
                }`}
            >
              <span className="flex flex-wrap items-baseline gap-2">
                <span className={`text-sm sm:text-base font-bold ${active ? "text-brand-100" : "text-mist-100"}`}>
                  {lang === "vi" ? preset.label : preset.labelEn}
                </span>
                <span className="text-xs font-semibold text-mist-300">
                  {lang === "vi" ? preset.caption : preset.captionEn}
                </span>
              </span>
              <span className="mt-1 block text-xs text-mist-400">
                {preset.scenes[0]}–{preset.scenes[1]} {t.slideUnit} ·{" "}
                {preset.wordsPerScene[0]}–{preset.wordsPerScene[1]} {t.wordsPerSlide}
              </span>
            </button>
          );
        })}
      </div>
      {value === "long" ? (
        <p className="mt-2 flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/[0.07] px-3 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-300">
          <TriangleAlert className="h-3.5 w-3.5 shrink-0" />
          <span>{t.lengthLongNote}</span>
        </p>
      ) : null}
    </div>
  );
}

/**
 * What a style does to content, at a glance: a miniature slide in the style's
 * own paper, with the index markers the style actually uses. A swatch told
 * the palette but not the arrangement — and the arrangement is what the four
 * choices differ in.
 */
function StyleLayoutPreview({ styleId, palette }: {
  styleId: string;
  palette: { bg: string; bgSunk: string; ink: string; inkSoft: string; rule: string; accent: string; accentSoft: string };
}) {
  const bar = (width: string, color?: string, cls = "h-1") => (
    <span
      aria-hidden="true"
      className={`block rounded-full ${cls}`}
      style={{ width, background: color ?? palette.inkSoft, opacity: 0.8 }}
    />
  );
  const index = (n: string) => (
    <span
      aria-hidden="true"
      className="font-mono text-[9px] font-bold leading-none"
      style={{ color: palette.accent }}
    >
      {n}
    </span>
  );
  const kicker = (width = "22%") => (
    <span aria-hidden="true" className="flex items-center gap-1">
      <span className="block h-1 w-1 rounded-full" style={{ background: palette.accent }} />
      <span className="block h-1 rounded-full" style={{ width, background: palette.accent, opacity: 0.7 }} />
    </span>
  );
  const dots = (count: number) => (
    <span aria-hidden="true" className="flex gap-0.5">
      {Array.from({ length: count }).map((_, i) => (
        <span key={i} className="block h-1 w-1 rounded-full" style={{ background: palette.rule }} />
      ))}
    </span>
  );
  return (
    <span
      aria-hidden="true"
      className="block h-16 w-full space-y-1 overflow-hidden rounded-lg border border-ink-700/60 p-1.5"
      style={{ background: palette.bg }}
    >
      {styleId === "minimalist" ? (
        <>
          {kicker()}
          <span className="block h-2.5 w-11/12 rounded-full" style={{ background: palette.ink }} />
          {bar("60%")}
          <span className="block pt-1">{dots(5)}</span>
        </>
      ) : styleId === "visual-story" ? (
        <span className="flex h-full gap-1.5">
          <span className="flex w-2/5 flex-col justify-end rounded-md p-1" style={{ background: palette.accent, opacity: 0.5 }}>
            <span className="block h-1 w-3/4 rounded-full" style={{ background: palette.bg }} />
          </span>
          <span className="block flex-1 space-y-1 pt-0.5">
            {kicker("35%")}
            <span className="block h-2 w-11/12 rounded-full" style={{ background: palette.ink }} />
            {bar("85%")}
            {bar("70%")}
            <span className="block pt-0.5">{dots(4)}</span>
          </span>
        </span>
      ) : styleId === "classroom" ? (
        <>
          {kicker("18%")}
          <span className="block h-1.5 w-2/3 rounded-full" style={{ background: palette.ink }} />
          {[["01", "92%"], ["02", "84%"], ["03", "88%"]].map(([n, w]) => (
            <span key={n} className="flex items-center gap-1 rounded" style={{ background: palette.bgSunk, padding: "2px 4px" }}>
              {index(n)}
              {bar(w)}
            </span>
          ))}
        </>
      ) : (
        <span className="flex h-full flex-col items-center justify-center gap-1 text-center">
          {kicker("26%")}
          <span className="block h-2 w-4/5 rounded-full" style={{ background: palette.ink }} />
          {bar("55%")}
          <span className="block h-px w-1/4" style={{ background: palette.accent }} />
          {bar("30%")}
        </span>
      )}
    </span>
  );
}

function StylePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (style: PresentationStyle) => void;
}) {
  const t = useCopy(COPY);
  const lang = useLang();
  return (
    <div>
      <p className="label mb-1.5 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-mist-300">
        <Presentation className="h-3.5 w-3.5 text-brand-300" />
        {t.styleLegend}
      </p>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {PRESENTATION_STYLES.map((style) => {
          const selected = style.id === value;
          const preset = resolveSlideTheme(style.theme);
          return (
            <button
              key={style.id}
              type="button"
              onClick={() => onChange(style)}
              aria-pressed={selected}
              className={`flex flex-col rounded-xl border p-2.5 text-left transition-all ${selected
                ? "border-brand-500 bg-brand-500/18 shadow-sm ring-1 ring-brand-500/40"
                : "border-ink-700/80 bg-ink-950/35 hover:border-ink-500 hover:bg-ink-800/60"
                }`}
            >
              <StyleLayoutPreview styleId={style.id} palette={preset.palette} />
              <span className="mt-2 flex items-center justify-between gap-1.5">
                <span className={`truncate text-xs sm:text-sm font-bold ${selected ? "text-brand-100" : "text-mist-100"}`}>
                  {style.label}
                </span>
              </span>
              <span className="mt-1 line-clamp-2 text-[11px] leading-snug text-mist-300">
                {lang === "vi" ? style.hint : style.hintEn}
              </span>
              <span className="mt-auto pt-1.5 block text-[10px] font-medium text-mist-400">
                {style.images ? t.styleWithImages : t.styleTextOnly}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * The paper picker: a collapsed row showing the current choice, and a grid of
 * every palette behind a toggle.
 *
 * Thirty-six options cannot sit in a `<select>` — a menu renders one flat line of
 * text per option, and a list of names is exactly the thing that does not let
 * anyone judge a colour. So the closed state shows the actual paper and the
 * accent, and the open state is a swatch grid grouped into three buckets, with a
 * live preview of the real slide above it.
 *
 * Each swatch is painted from the same palette the player will use, which is the
 * only reason this is a preview rather than a promise.
 */
function ThemePicker({
  value,
  onChange,
  open,
  setOpen,
}: {
  value: string;
  onChange: (id: string) => void;
  open: boolean;
  setOpen: (next: boolean) => void;
}) {
  const t = useCopy(COPY);
  const lang = useLang();
  const current = resolveSlideTheme(value);
  const rootRef = useRef<HTMLDivElement | null>(null);

  // Click outside to close
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, setOpen]);

  const groups: { id: SlideThemePreset["group"]; label: string }[] = [
    { id: "paper", label: t.groupLight },
    { id: "ink", label: t.groupDark },
    { id: "tint", label: t.groupTint },
  ];

  return (
    <div ref={rootRef} className="relative">
      <label className="label mb-1 flex items-center gap-1.5">
        <Palette className="h-3.5 w-3.5 text-mist-400" />
        {t.themeLegend}
      </label>

      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center gap-2.5 rounded-xl border border-ink-700 bg-ink-900/60 px-3 py-2 text-left transition-colors hover:border-brand-500 hover:bg-ink-850"
      >
        <span
          aria-hidden="true"
          className="h-9 w-14 shrink-0 overflow-hidden rounded-md border px-1.5 py-1"
          style={{ background: current.palette.bg, borderColor: current.palette.rule }}
        >
          {/* The same miniature words as the grid, so the collapsed control
              answers the same question the grid does. */}
          <span
            className="block truncate text-[7px] font-bold uppercase tracking-[0.1em]"
            style={{ color: current.palette.accent }}
          >
            {t.sampleKicker}
          </span>
          <span
            className="block truncate text-[9px] font-semibold leading-tight"
            style={{ color: current.palette.ink }}
          >
            {t.sampleTitle}
          </span>
          <span
            className="block truncate text-[7px] leading-tight"
            style={{ color: current.palette.inkSoft }}
          >
            {t.sampleSub}
          </span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs font-semibold text-mist-100">
            {slideThemeLabel(current, lang)}
          </span>
          <span className="block text-[11px] text-mist-500">
            {SLIDE_PRESETS.length} {t.presetUnit} ·{" "}
            {open ? t.themeExpanding : t.themeTap}
          </span>
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-mist-400 transition-transform ${open ? "rotate-180" : ""
            }`}
        />
      </button>

      {open ? (
        <div className="absolute left-0 z-40 mt-1.5 w-full max-h-80 space-y-3 overflow-y-auto rounded-xl border border-ink-700 bg-ink-900 p-3 shadow-2xl backdrop-blur-md">
          {groups.map((group) => {
            const presets = SLIDE_PRESETS.filter((preset) => preset.group === group.id);
            if (presets.length === 0) return null;
            return (
              <div key={group.id}>
                <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-mist-500">
                  {group.label}
                </p>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {presets.map((preset) => {
                    const selected = value === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          onChange(preset.id);
                          setOpen(false);
                        }}
                        aria-pressed={selected}
                        title={slideThemeLabel(preset, lang)}
                        className={`overflow-hidden rounded-lg border text-left transition-transform hover:scale-[1.03] ${selected ? "ring-2 ring-brand-500" : ""
                          }`}
                        style={{ borderColor: preset.palette.rule, background: preset.palette.bg }}
                      >
                        <span className="block space-y-[3px] px-2 py-2">
                          <span
                            className="block truncate text-[9px] font-bold uppercase tracking-[0.12em]"
                            style={{ color: preset.palette.accent }}
                          >
                            {t.sampleGridKicker}
                          </span>
                          <span
                            className="block line-clamp-2 text-[11px] font-semibold leading-tight"
                            style={{ color: preset.palette.ink }}
                          >
                            {t.sampleGridTitle}
                          </span>
                          <span
                            className="block line-clamp-2 text-[9px] leading-tight"
                            style={{ color: preset.palette.inkSoft }}
                          >
                            {t.sampleSub}
                          </span>
                          <span
                            className="block h-px w-full"
                            style={{ background: preset.palette.rule }}
                          />
                          <span
                            className="block line-clamp-1 text-[9px]"
                            style={{ color: preset.palette.inkFaint }}
                          >
                            {t.sampleBody}
                          </span>
                        </span>
                        <span
                          className="block truncate px-2 py-1 text-[10px] font-medium"
                          style={{ background: preset.palette.bgSunk, color: preset.palette.inkSoft }}
                        >
                          {slideThemeLabel(preset, lang)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

