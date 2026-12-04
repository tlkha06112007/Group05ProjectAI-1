// Regression checks for teacher pointer accuracy and reading-order monotonicity.
//
// Run with: node --experimental-strip-types --no-warnings scripts/check-pointer.mjs
import {
  mapSliceToSentenceIndex,
  scoreCandidates,
  splitGrammaticalSentences,
} from "../src/lib/pointer-match.ts";
import { splitSentences } from "../src/lib/karaoke.ts";

let failures = 0;
const check = (label, ok, detail = "") => {
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};

const candidates = [
  { key: "title", text: "Bốn nhóm chức định danh hợp chất hữu cơ", rank: 0 },
  { key: "subtitle", text: "Tổng quan phản ứng hóa học hữu cơ", rank: 1 },
  { key: "bullet-0", text: "Nhóm -OH (ancol) định danh tính chất khử", rank: 2 },
  { key: "bullet-1", text: "Nhóm -COOH (axit) và -CHO (anđehit)", rank: 2 },
  { key: "bullet-2", text: "Nhóm -CO- (xeton) và -COO- (este)", rank: 2 },
];

// 1. Outdated cue pointing backward must NOT drag pointer back from bullet-1 to bullet-0
{
  const picked = scoreCandidates(
    candidates,
    "Chúng ta tiếp tục quan sát đặc điểm tiếp theo của phân tử.",
    { cueTarget: "bullet-0", previousTarget: "bullet-1" },
  );
  check(
    "ignores backward AI cue once past bullet-0",
    picked !== "bullet-0" && picked !== "title" && picked !== "subtitle",
    `got ${picked}`,
  );
}

// 2. Closing sentence / cue to subtitle must NOT yank pointer back to top header after body content
{
  const picked = scoreCandidates(
    candidates,
    "Hãy ôn lại tổng quan phản ứng hóa học hữu cơ để chuẩn bị bước sau.",
    { cueTarget: "subtitle", previousTarget: "bullet-2" },
  );
  check(
    "never jumps back to subtitle after reading bullets",
    picked !== "subtitle" && picked !== "title",
    `got ${picked}`,
  );
}

// 3. Sub-clause `sliceText` prioritizes the part currently spoken inside a multi-part sentence
{
  const fullSentence =
    "Chúng ta tập trung vào hai phần chính: nhóm ancol và nhóm xeton este.";
  const pickedFirst = scoreCandidates(candidates, fullSentence, {
    previousTarget: "title",
    sliceText: "nhóm ancol",
  });
  const pickedSecond = scoreCandidates(candidates, fullSentence, {
    previousTarget: "bullet-0",
    sliceText: "và nhóm xeton este.",
  });
  check(
    "clause-level sliceText tracks bullet-0 then bullet-2 in order",
    pickedFirst === "bullet-0" && pickedSecond === "bullet-2",
    `first=${pickedFirst}, second=${pickedSecond}`,
  );
}

// 4. Sentence mapping stays monotonic across punctuation & math formulas
{
  const narration =
    "Mở đầu về công thức $E = mc^2$. " +
    "Khi khối lượng tăng, năng lượng tăng tỉ lệ thuận, rất đáng chú ý. " +
    "Kết luận lại, công thức này gắn kết khối lượng và năng lượng.";
  const full = splitGrammaticalSentences(narration);
  const slices = splitSentences(narration);
  const mapped = slices.map((_, idx) =>
    mapSliceToSentenceIndex(slices, full, narration, idx),
  );
  const monotonic = mapped.every((v, i) => i === 0 || v >= mapped[i - 1]);
  check(
    "math blocks keep grammatical sentence boundaries monotonic",
    full.length === 3 && monotonic,
    `full=${full.length}, mapped=${JSON.stringify(mapped)}`,
  );
}

// 5. After holding bullet-0 for 2+ clauses, closing clause advances onto unvisited bullet-1
{
  const scene1Candidates = [
    { key: "title", text: "Hợp chất hữu cơ là những phân tử chứa carbon", rank: 0 },
    { key: "subtitle", text: "Khám phá thế giới carbon", rank: 1 },
    { key: "bullet-0", text: "Cấu trúc C-C và C-H tạo nền tảng đa dạng", rank: 2 },
    { key: "bullet-1", text: "Ứng dụng từ nhiên liệu tới dược phẩm", rank: 2 },
  ];
  const picked = scoreCandidates(
    scene1Candidates,
    "Nhờ liên kết C-C và C-H, chúng tạo thành vô vàn cấu trúc từ metan đơn giản tới protein phức tạp, mở ra nền tảng của sinh học và công nghiệp.",
    {
      cueTarget: "bullet-0",
      previousTarget: "bullet-0",
      sliceText: "mở ra nền tảng của sinh học và công nghiệp.",
      progress: { ratio: 1, heldSlices: 2 },
    },
  );
  check(
    "advances to unvisited bullet-1 on closing clause instead of locking on bullet-0",
    picked === "bullet-1",
    `got ${picked}`,
  );
}

console.log(failures === 0 ? "\nAll pointer checks passed." : `\n${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
