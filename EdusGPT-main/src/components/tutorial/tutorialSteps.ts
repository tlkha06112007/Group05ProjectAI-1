export interface TutorialPreviewImage {
  dark: string;
  light: string;
  alt: {
    vi: string;
    en: string;
  };
  legend?: {
    vi: string[];
    en: string[];
  };
}

export interface TutorialStep {
  id: string;
  route: string;
  targetSelector?: string;
  pointerPlacement?: "top" | "bottom" | "left" | "right" | "center";
  previewImage?: TutorialPreviewImage;
  title: {
    vi: string;
    en: string;
  };
  description: {
    vi: string;
    en: string;
  };
  highlightHint?: {
    vi: string;
    en: string;
  };
  badge?: {
    vi: string;
    en: string;
  };
}

export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    id: "welcome",
    route: "/library",
    targetSelector: '[data-tour="logo"]',
    pointerPlacement: "bottom",
    badge: {
      vi: "Chào mừng",
      en: "Welcome",
    },
    title: {
      vi: "Chào mừng bạn đến với EdusGPT! 👋",
      en: "Welcome to EdusGPT! 👋",
    },
    description: {
      vi: "Nền tảng bài giảng AI tương tác thông minh, tua được từng giây và chạy hoàn toàn trên máy bạn. Hãy cùng dạo một vòng hướng dẫn nhanh trong 1 phút nhé!",
      en: "An interactive AI lesson platform you can scrub second by second, running completely on your device. Let's take a quick 1-minute walkthrough!",
    },
    highlightHint: {
      vi: "Nhấp logo để về Thư viện bất kỳ lúc nào",
      en: "Click logo to return to Library anytime",
    },
  },
  {
    id: "library",
    route: "/library",
    targetSelector: '[data-tour="library-filter"]',
    pointerPlacement: "bottom",
    badge: {
      vi: "Thư viện bài học",
      en: "Course Library",
    },
    title: {
      vi: "Quản lý bài giảng & Bộ lọc môn học 📚",
      en: "Manage Lessons & Filter by Subject 📚",
    },
    description: {
      vi: "Tất cả bài giảng bạn tạo hoặc có sẵn được lưu tại đây. Bạn có thể lọc nhanh theo môn học (Toán, Lý, Hóa, Sinh, Sử, Anh...), tìm kiếm và tiếp tục học ngay các bài đang dang dở.",
      en: "All lessons created or available are stored here. Filter quickly by subject (Math, Physics, Chemistry, Biology, History...), search, and resume where you left off.",
    },
    highlightHint: {
      vi: "Lọc nhanh bài giảng theo môn học",
      en: "Quick filter lessons by subject",
    },
  },
  {
    id: "studio-core",
    route: "/studio",
    targetSelector: '[data-tour="studio-topic"]',
    pointerPlacement: "bottom",
    badge: {
      vi: "Tạo bài giảng",
      en: "Create Lesson",
    },
    title: {
      vi: "Soạn bài giảng AI siêu tốc ✨",
      en: "Instant AI Lesson Creator ✨",
    },
    description: {
      vi: "Chỉ cần viết chủ đề bạn muốn dạy, chọn phong cách (Chữ to, Ảnh minh họa, Slide lớp học, Phim ảnh), chọn độ dài (1-2p, 6-10p, 45-60p) và thả tài liệu PDF/Word vào nếu có.",
      en: "Simply type the topic you want to teach, select a presentation style (Minimalist, Visual Story, Classroom, Cinematic), choose duration, and drop your PDF/Word docs if available.",
    },
    highlightHint: {
      vi: "Nhập chủ đề kiến thức bạn muốn dạy",
      en: "Type the lesson topic you want to teach",
    },
  },
  {
    id: "setup",
    route: "/setup",
    targetSelector: '[data-tour="setup-key"]',
    pointerPlacement: "bottom",
    badge: {
      vi: "Cài đặt AI",
      en: "Setup & API Keys",
    },
    title: {
      vi: "Cài đặt API Key & Nguồn AI 🔑",
      en: "API Key & AI Providers 🔑",
    },
    description: {
      vi: "Sử dụng nguồn AI Stealth miễn phí tích hợp sẵn (tự động luân chuyển 5 chìa khóa không lo giới hạn) hoặc tự cấu hình các nguồn AI khác (Groq, OpenAI, Gemini...). Tất cả dữ liệu đều được bảo mật an toàn trên máy bạn.",
      en: "Use the built-in free Stealth AI provider (with auto-rotating 5 API keys so you never hit limits) or configure your own providers (Groq, OpenAI, Gemini...). All data is safely stored on your device.",
    },
    highlightHint: {
      vi: "Quản lý khóa AI và mô hình đang dùng",
      en: "Manage AI keys and active models",
    },
  },
  {
    id: "studio-advanced",
    route: "/studio",
    targetSelector: '[data-tour="advanced-settings"]',
    pointerPlacement: "top",
    badge: {
      vi: "Cài đặt nâng cao",
      en: "Advanced Settings",
    },
    title: {
      vi: "Tùy chọn nâng cao & Thuật toán Quiz ⚙️",
      en: "Advanced Settings & Quiz Algorithm ⚙️",
    },
    description: {
      vi: "Mở rộng tùy chọn nâng cao để cấu hình: Thuật toán Quiz (đặt số câu tối thiểu/tối đa, chia chặng), 42 bảng màu nền slide, họa tiết trang trí, hiệu ứng trồi lên/mờ dần và con trỏ laser dẫn đọc.",
      en: "Expand advanced settings to configure: Quiz algorithm (set min/max questions, checkpoint sizes), 42 slide themes, patterns, entrance animations, and presentation pointer.",
    },
    highlightHint: {
      vi: "Nhấp để mở rộng và tùy biến sâu câu hỏi Quiz",
      en: "Click to expand and customize Quiz questions",
    },
  },
  {
    id: "studio-submit",
    route: "/studio",
    targetSelector: '[data-tour="studio-submit"]',
    pointerPlacement: "top",
    badge: {
      vi: "Bắt đầu tạo bài",
      en: "Generate Lesson",
    },
    title: {
      vi: "Bấm nút Tạo bài giảng ngay 🚀",
      en: "Click Create Lesson 🚀",
    },
    description: {
      vi: "Sau khi đã chọn chủ đề, cài đặt AI và các tùy chọn nâng cao, hãy nhấn nút Tạo bài giảng để hệ thống tự động dựng từng slide kèm lời giảng cho bạn.",
      en: "Once your topic, AI provider, and advanced options are ready, click Create Lesson and the system will automatically build each slide with narration for you.",
    },
    highlightHint: {
      vi: "Nhấn nút này để bắt đầu tạo bài giảng",
      en: "Click here anytime to create a new lesson",
    },
  },
  {
    id: "lesson-player",
    route: "/library",
    pointerPlacement: "center",
    badge: {
      vi: "Hoàn tất · Coi bài giảng",
      en: "Ready to Learn · Watch Lesson",
    },
    title: {
      vi: "Trình phát bài giảng & Thanh điều khiển ⏱️",
      en: "Interactive Player & Video Controls ⏱️",
    },
    description: {
      vi: "Xem bài giảng mượt mà như YouTube: kéo thanh timeline đa chương (xanh–vàng) để tua từng giây, dùng các nút chuyển cảnh / tua ±10s, lặp đoạn khó A→B, chỉnh tốc độ 0.5×–2× và bật toàn màn hình. Bây giờ bạn đã nắm trọn cách sử dụng EdusGPT — hãy bắt đầu tạo bài giảng đầu tiên hoặc luyện tập với các bài giảng có sẵn trong Thư viện nhé!",
      en: "Watch lessons YouTube-style: scrub second by second across the multi-chapter timeline, jump scenes or seek ±10s, loop difficult parts A→B, adjust speed 0.5×–2×, and toggle fullscreen. You now know all the key features of EdusGPT — start by generating your first lesson or practice with the sample lessons in the Library!",
    },
    previewImage: {
      dark: "/tutorial/player-controls-dark.png",
      light: "/tutorial/player-controls-light.png",
      alt: {
        vi: "Giao diện thanh timeline đa chương và các nút điều khiển trình phát bài giảng",
        en: "Lesson player multi-chapter timeline and transport controls",
      },
      legend: {
        vi: [
          "Timeline phân chương: Chạm hoặc kéo để tua chính xác từng giây",
          "Điều hướng & Âm thanh: Phát/Dừng, chuyển cảnh, tua ±10s, âm lượng",
          "Tiện ích nâng cao: Lặp A→B, tốc độ 1×, phím tắt (?) và toàn màn hình",
        ],
        en: [
          "Chapter timeline: Click or drag to scrub second by second",
          "Transport & Audio: Play/Pause, prev/next scene, ±10s seek, volume",
          "Extra tools: A→B loop, 1× speed, keyboard shortcuts (?) & fullscreen",
        ],
      },
    },
    highlightHint: {
      vi: "Mẹo: Khi mở bài học, bấm Space để phát/tạm dừng hoặc phím ? để xem phím tắt",
      en: "Tip: Inside any lesson, press Space to play/pause or ? for keyboard shortcuts",
    },
  },
];
