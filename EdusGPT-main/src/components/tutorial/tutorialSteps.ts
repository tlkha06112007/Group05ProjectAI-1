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
      vi: "Chào mừng bạn đến với NarraEdu! 👋",
      en: "Welcome to NarraEdu! 👋",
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
    id: "library",
    route: "/library",
    targetSelector: '[data-tour="library-filter"]',
    pointerPlacement: "bottom",
    badge: {
      vi: "Hệ thống thư viện",
      en: "Course Library",
    },
    title: {
      vi: "Hệ thống Thư viện & Bộ lọc môn học 📚",
      en: "Lesson Library & Subject Filters 📚",
    },
    description: {
      vi: "Mọi bài giảng sau khi tạo xong sẽ được mã hóa và lưu gọn tại đây. Bạn có thể tìm kiếm nhanh, gắn & lọc nhiều thẻ môn học (Toán, Lý, Hóa, Sinh, Sử, Anh...), mở Quiz/Flashcards cho từng bài hoặc học tiếp các bài còn dang dở.",
      en: "Every generated lesson is encrypted and stored safely here. Quickly search, tag and filter across multiple subjects (Math, Physics, Chemistry, Biology...), launch per-lesson Quizzes/Flashcards, or resume unfinished lessons.",
    },
    highlightHint: {
      vi: "Tìm kiếm & lọc bài giảng theo môn học",
      en: "Search & filter lessons by subject tags",
    },
  },
  {
    id: "library-folders",
    route: "/library",
    targetSelector: '[data-tour="library-folders"]',
    pointerPlacement: "bottom",
    badge: {
      vi: "Hệ thống thư mục",
      en: "Study Folders",
    },
    title: {
      vi: "Gom bài vào Thư mục & Ôn thi tổng hợp 📁",
      en: "Study Folders & Combined Practice 📁",
    },
    description: {
      vi: "Tạo Thư mục ôn tập và kéo-thả (hoặc bấm +) để gom tối đa 5 bài học cùng chủ đề vào một chỗ. Từ một thư mục, AI có thể sinh bộ Quiz tổng hợp (tới 50 câu) và Flashcards tổng hợp phủ đều mọi bài học theo đúng thứ tự.",
      en: "Create a Study Folder and drag-and-drop (or click +) to group up to 5 lessons together. From one folder, AI can generate combined Quizzes (up to 50 questions) and Flashcards covering every lesson in order.",
    },
    highlightHint: {
      vi: "Tạo Folder hoặc kéo thẻ bài học thả vào đây để ôn tổng hợp",
      en: "Create a Folder or drop lesson cards here for combined review",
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
      vi: "Xem bài giảng mượt mà với thanh điều khiển nổi trên khung slide: kéo thanh timeline phân cảnh để tua từng giây, chuyển cảnh hoặc tua ±5s, bật/tắt phụ đề (CC), lặp đoạn A→B, chỉnh tốc độ 0.5×–2× và toàn màn hình. Bây giờ bạn đã nắm trọn cách sử dụng NarraEdu — hãy bắt đầu tạo bài giảng hoặc luyện tập ngay trong Thư viện nhé!",
      en: "Watch lessons smoothly with floating overlay controls: scrub the segmented timeline second by second, jump scenes or seek ±5s, toggle captions (CC), loop A→B sections, adjust speed 0.5×–2×, and enter fullscreen. You now know all the key features of NarraEdu — start creating or learning from your Library!",
    },
    previewImage: {
      dark: "/tutorial/player-controls-dark.png",
      light: "/tutorial/player-controls-light.png",
      alt: {
        vi: "Giao diện thanh timeline phân cảnh và các cụm nút điều khiển nổi của trình phát",
        en: "Lesson player segmented timeline and floating pill transport controls",
      },
      legend: {
        vi: [
          "Thanh timeline phân cảnh: Chạm hoặc kéo để tua chính xác từng giây theo từng slide",
          "Cụm trái: Chuyển cảnh trước/sau, tua ±5s, Phát/Tạm dừng, âm lượng, đồng hồ & tên cảnh",
          "Cụm phải: Lặp A→B, bật/tắt phụ đề (CC), tốc độ 1×, phím tắt (?) và toàn màn hình",
        ],
        en: [
          "Segmented timeline: Click or drag to scrub second by second across scenes",
          "Left pills: Prev/Next scene, ±5s seek, Play/Pause, volume, clock & scene title",
          "Right pill: A→B loop, Subtitles (CC), 1× speed, shortcuts (?) & fullscreen",
        ],
      },
    },
    highlightHint: {
      vi: "Mẹo: Khi mở bài học, bấm Space để phát/tạm dừng hoặc phím ? để xem phím tắt",
      en: "Tip: Inside any lesson, press Space to play/pause or ? for keyboard shortcuts",
    },
  },
];
