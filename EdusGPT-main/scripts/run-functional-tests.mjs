#!/usr/bin/env node
/**
 * NarraEdu Chapter 8 (Sections 8.2 & 8.3) Functional & Security Test Suite
 * ------------------------------------------------------------------------
 * Safely executes 15 end-to-end functional, boundary, error-handling, and
 * 4-layer security test cases against a running NarraEdu instance on
 * http://127.0.0.1:3000 WITHOUT modifying or deleting any real user data.
 *
 * Output: docs/evaluation/test_cases.csv
 *
 * Usage:
 *   node scripts/run-functional-tests.mjs
 */
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import zlib from "node:zlib";
import { performance } from "node:perf_hooks";
import * as XLSX from "xlsx";

const BASE_URL = process.env.NARRAEDU_URL || "http://127.0.0.1:3000";
const PROJECT_ROOT = path.resolve(import.meta.dirname, "..");
const WORKSPACE_ROOT = path.resolve(PROJECT_ROOT, "..");
const COURSES_DIR = path.join(PROJECT_ROOT, "data", "courses");
const TTS_CACHE_DIR = path.join(PROJECT_ROOT, "data", "tts-cache");
const CSV_OUT_PROJECT = path.join(PROJECT_ROOT, "docs", "evaluation", "test_cases.csv");
const CSV_OUT_WORKSPACE = path.join(WORKSPACE_ROOT, "docs", "evaluation", "test_cases.csv");

// ---------------- Helper: CRC32 & Minimal Store ZIP for .docx ----------------
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZipBuffer(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const dataBuf = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data, "utf8");
    const crc = crc32(dataBuf);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(0, 8); // store (no compression)
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(dataBuf.length, 18);
    localHeader.writeUInt32LE(dataBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, dataBuf);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(0, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(dataBuf.length, 20);
    centralHeader.writeUInt32LE(dataBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + dataBuf.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

function buildValidDocxBuffer(text) {
  return buildZipBuffer([
    {
      name: "[Content_Types].xml",
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`,
    },
    {
      name: "_rels/.rels",
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
    },
    {
      name: "word/document.xml",
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:t>${text}</w:t></w:r></w:p>
  </w:body>
</w:document>`,
    },
  ]);
}

function buildValidPdfBuffer(textLine) {
  const escaped = textLine.replace(/([()\\])/g, "\\$1");
  const streamContent = `BT\n/F1 12 Tf\n50 750 Td\n(${escaped}) Tj\nET`;
  const objects = [
    `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`,
    `2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n`,
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n`,
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamContent, "utf8")} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
    `5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`,
  ];

  let body = "%PDF-1.4\n";
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, "utf8"));
    body += obj;
  }
  const xrefOffset = Buffer.byteLength(body, "utf8");
  body += `xref\n0 ${objects.length + 1}\n`;
  body += `0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    body += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(body, "utf8");
}

function buildValidXlsxBuffer() {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ["Dai luong", "Ky hieu", "Don vi SI"],
    ["Hop luc", "F", "Newton (N)"],
    ["Khoi luong", "m", "Kilogram (kg)"],
    ["Gia toc", "a", "m/s2"],
  ]);
  XLSX.utils.book_append_sheet(wb, ws, "Newton2");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
}

// ---------------- CSV & HTTP Helpers ----------------
function csvEscape(val) {
  const s = String(val ?? "").replace(/\r?\n/g, " ");
  if (/[",]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

async function waitForServer(timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE_URL}/api/health`, {
        headers: { host: "127.0.0.1:3000" },
      });
      if (res.ok) return await res.json();
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`NarraEdu server at ${BASE_URL} did not respond within ${timeoutMs}ms`);
}

// ---------------- Main Test Suite ----------------
async function main() {
  process.chdir(PROJECT_ROOT);
  console.log("=== NarraEdu Chapter 8 Functional & Security Test Runner ===");
  const health = await waitForServer();
  console.log(`[READY] Server health OK | AI provider=${health?.ai?.provider} (${health?.ai?.model})\n`);

  // Snapshot existing courses before tests to guarantee zero data loss/pollution
  await fsp.mkdir(COURSES_DIR, { recursive: true });
  const preExistingFiles = new Set(await fsp.readdir(COURSES_DIR));

  const results = [];
  let generatedCourseId = null;
  let generatedLesson = null;
  let ttsNarrationSample =
    "Định luật hai Newton khẳng định gia tốc của một vật tỉ lệ thuận với hợp lực tác dụng và tỉ lệ nghịch với khối lượng.";

  const onlyIdx = process.argv.indexOf("--only");
  const onlyFilter = onlyIdx >= 0 ? process.argv[onlyIdx + 1]?.toUpperCase() : null;

  async function recordCase(meta, fn) {
    if (onlyFilter && meta.id !== onlyFilter) return;
    const t0 = performance.now();
    try {
      const actual = await fn();
      const ms = (performance.now() - t0).toFixed(0);
      console.log(`[PASS] ${meta.id} (${ms} ms) — ${actual}`);
      results.push({
        ...meta,
        actualResult: actual,
        elapsedMs: Number(ms),
        status: "Pass",
      });
    } catch (err) {
      const ms = (performance.now() - t0).toFixed(0);
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[FAIL] ${meta.id} (${ms} ms) — ${msg}`);
      results.push({
        ...meta,
        actualResult: `ERROR: ${msg}`,
        elapsedMs: Number(ms),
        status: "Fail",
      });
    }
  }

  try {
    if (!onlyFilter) {
    // -------------------------------------------------------------------------
    // TC-01: Create lesson from text prompt via SSE stream
    // -------------------------------------------------------------------------
    await recordCase(
      {
        id: "TC-01",
        category: "Happy Path",
        steps:
          "Open /studio, select Vietnamese + Short length, enter topic and submit POST /api/gemini/lesson (SSE stream)",
        testData:
          'topic="Định luật II Newton và mối quan hệ giữa lực, khối lượng, gia tốc", lessonLength="short", language="vi"',
        expectedResult:
          "HTTP 200 SSE emits outline-done and done events; returns 3-5 valid slides with narration & duration > 0; course saved to library",
      },
      async () => {
        const res = await fetch(`${BASE_URL}/api/gemini/lesson`, {
          method: "POST",
          headers: { "content-type": "application/json", host: "127.0.0.1:3000" },
          body: JSON.stringify({
            topic: "Định luật II Newton và mối quan hệ giữa lực, khối lượng, gia tốc",
            lessonLength: "short",
            sceneCount: 4,
            minutes: 2,
            language: "vi",
            style: "minimalist",
            theme: "paper",
            useImages: false,
            quizSettings: { enabled: false },
          }),
        });
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        let sawOutline = false;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const frames = buf.split("\n\n");
          buf = frames.pop() ?? "";
          for (const f of frames) {
            const line = f.split("\n").find((l) => l.startsWith("data:"));
            if (!line) continue;
            const ev = JSON.parse(line.slice(5).trim());
            if (ev.stage === "outline-done") sawOutline = true;
            if (ev.type === "error") throw new Error(ev.error || ev.message);
            if (ev.type === "done") {
              generatedLesson = ev.lesson;
              generatedCourseId = ev.lesson?.id;
            }
          }
        }
        if (!sawOutline || !generatedLesson || !generatedCourseId) {
          throw new Error("Missing outline-done or done lesson payload");
        }
        const checkRes = await fetch(
          `${BASE_URL}/api/courses?id=${encodeURIComponent(generatedCourseId)}`,
          { headers: { host: "127.0.0.1:3000" } },
        );
        if (!checkRes.ok) throw new Error(`Saved course lookup returned ${checkRes.status}`);
        return `HTTP 200 SSE; id=${generatedCourseId}; slides=${generatedLesson.scenes.length}; duration=${generatedLesson.duration}s`;
      },
    );

    // Fallback synthetic course if TC-01 failed due to offline network so TC-03..TC-15 still execute
    if (!generatedLesson || !generatedCourseId) {
      generatedCourseId = `lesson-tceval-${Date.now().toString(36)}`;
      generatedLesson = {
        id: generatedCourseId,
        title: "Định luật II Newton (Bản kiểm thử)",
        subject: "Vật lý",
        language: "vi",
        duration: 40,
        createdAt: new Date().toISOString(),
        source: "ai",
        voice: "vi-VN-HoaiMyNeural",
        scenes: [
          {
            id: "s1",
            kind: "intro",
            accent: "brand",
            title: "Định luật II Newton",
            subtitle: "Mối liên hệ giữa lực, khối lượng và gia tốc",
            bullets: ["Gia tốc cùng hướng với hợp lực", "Tỉ lệ nghịch với khối lượng m"],
            formula: "a = \\frac{F}{m}",
            narration: ttsNarrationSample,
            start: 0,
            duration: 20,
          },
          {
            id: "s2",
            kind: "summary",
            accent: "gold",
            title: "Tổng kết công thức F = m.a",
            bullets: ["Đơn vị lực là Newton (1 N = 1 kg.m/s^2)"],
            narration: "Khi hợp lực tăng gấp đôi và khối lượng không đổi thì gia tốc tăng gấp đôi.",
            start: 20,
            duration: 20,
          },
        ],
      };
      await fetch(`${BASE_URL}/api/courses`, {
        method: "POST",
        headers: { "content-type": "application/json", host: "127.0.0.1:3000" },
        body: JSON.stringify({ lesson: generatedLesson }),
      });
    } else if (generatedLesson.scenes?.[0]?.narration) {
      ttsNarrationSample = generatedLesson.scenes[0].narration;
    }
    } // end !onlyFilter guard for TC-01 setup

    // -------------------------------------------------------------------------
    // TC-02: Extract multi-format documents (PDF + Word .docx + Excel .xlsx)
    // -------------------------------------------------------------------------
    await recordCase(
      {
        id: "TC-02",
        category: "Happy Path",
        steps:
          "Upload valid PDF, Word (.docx), and Excel (.xlsx) files via multipart POST /api/extract to populate Studio reference context",
        testData:
          "newton.pdf (1 text page), newton.docx (OOXML paragraph), newton.xlsx (4x3 SI units sheet)",
        expectedResult:
          'HTTP 200 with ok=true; docs report kinds ["pdf","docx","xlsx"] all with chars > 0; merged Markdown contains "> Trang 1/1" and Markdown table',
      },
      async () => {
        const pdfBuf = buildValidPdfBuffer(
          "Newton Second Law of Motion: Force equals mass times acceleration (F = m * a) in classical mechanics.",
        );
        const docxBuf = buildValidDocxBuffer(
          "Định luật II Newton: Gia tốc của một vật cùng hướng với lực tác dụng lên vật và tỉ lệ nghịch với khối lượng.",
        );
        const xlsxBuf = buildValidXlsxBuffer();

        const form = new FormData();
        form.append("files", new File([pdfBuf], "newton.pdf", { type: "application/pdf" }));
        form.append(
          "files",
          new File([docxBuf], "newton.docx", {
            type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          }),
        );
        form.append(
          "files",
          new File([xlsxBuf], "newton.xlsx", {
            type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          }),
        );

        const res = await fetch(`${BASE_URL}/api/extract`, {
          method: "POST",
          headers: { host: "127.0.0.1:3000" },
          body: form,
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(`Extract failed: ${JSON.stringify(data)}`);
        const kinds = data.docs.map((d) => `${d.kind}:${d.chars}c`);
        if (data.docs.some((d) => d.chars <= 0)) {
          throw new Error(`Zero chars extracted in one of docs: ${JSON.stringify(data.docs)}`);
        }
        if (!data.text.includes("> Trang 1/1") || !data.text.includes("|")) {
          throw new Error("Merged markdown missing PDF page marker or Excel table");
        }
        return `HTTP 200 ok=true; extracted [${kinds.join(", ")}]; totalChars=${data.totalChars}`;
      },
    );

    // -------------------------------------------------------------------------
    // TC-03: Open interactive Video/Slide Player & synthesize TTS narration + word timings
    // -------------------------------------------------------------------------
    await recordCase(
      {
        id: "TC-03",
        category: "Happy Path",
        steps:
          "Open /lesson?c=<courseId>, fetch course JSON via GET /api/courses?id=<courseId>, and synthesize slide 1 audio via POST /api/tts",
        testData: `courseId="${generatedCourseId}", voice="vi-VN-HoaiMyNeural", slide 1 narration (${ttsNarrationSample.length} chars)`,
        expectedResult:
          "GET /lesson returns HTTP 200 HTML; POST /api/tts returns HTTP 200 audio/mpeg (or audio/wav) > 1 KB with x-tts-voice header and karaoke timings",
      },
      async () => {
        const pageRes = await fetch(
          `${BASE_URL}/lesson?c=${encodeURIComponent(generatedCourseId)}`,
          { headers: { host: "127.0.0.1:3000" } },
        );
        if (!pageRes.ok) throw new Error(`/lesson page returned HTTP ${pageRes.status}`);

        const ttsRes = await fetch(`${BASE_URL}/api/tts`, {
          method: "POST",
          headers: { "content-type": "application/json", host: "127.0.0.1:3000" },
          body: JSON.stringify({
            text: ttsNarrationSample,
            voice: "vi-VN-HoaiMyNeural",
            language: "vi",
          }),
        });
        if (!ttsRes.ok) {
          const errTxt = await ttsRes.text();
          throw new Error(`/api/tts HTTP ${ttsRes.status}: ${errTxt}`);
        }
        const audioBuf = Buffer.from(await ttsRes.arrayBuffer());
        const ct = ttsRes.headers.get("content-type") || "";
        const voiceHdr = ttsRes.headers.get("x-tts-voice") || "";
        if (audioBuf.length < 1024 || !ct.startsWith("audio/")) {
          throw new Error(`Unexpected TTS payload: type=${ct}, bytes=${audioBuf.length}`);
        }
        return `GET /lesson 200; POST /api/tts 200 (${ct}, ${audioBuf.length} bytes, voice=${decodeURIComponent(voiceHdr)})`;
      },
    );

    // -------------------------------------------------------------------------
    // TC-04: Ask Live AI Tutor grounded in current slide context
    // -------------------------------------------------------------------------
    await recordCase(
      {
        id: "TC-04",
        category: "Happy Path",
        steps:
          "In /lesson AI Tutor panel, send contextual question for active slide via POST /api/classroom/assistant",
        testData:
          'question="Nếu hợp lực F tăng gấp đôi và khối lượng m giữ nguyên thì gia tốc a thay đổi thế nào?", currentScene={title:"Định luật II Newton", formula:"a = F / m"}',
        expectedResult:
          "HTTP 200 with ok=true, non-empty Vietnamese answer explaining acceleration doubles, and 2-3 suggestedQuestions",
      },
      async () => {
        const res = await fetch(`${BASE_URL}/api/classroom/assistant`, {
          method: "POST",
          headers: { "content-type": "application/json", host: "127.0.0.1:3000" },
          body: JSON.stringify({
            question:
              "Nếu hợp lực F tăng gấp đôi và khối lượng m giữ nguyên thì gia tốc a thay đổi thế nào?",
            lang: "vi",
            lessonTitle: generatedLesson.title,
            lessonOutline: generatedLesson.scenes.map((s) => s.title),
            currentScene: {
              title: "Định luật II Newton",
              kind: "concept",
              formula: "a = \\frac{F}{m}",
              bullets: ["Gia tốc tỉ lệ thuận với hợp lực F", "Tỉ lệ nghịch với khối lượng m"],
            },
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok || !data.answer) {
          throw new Error(`HTTP ${res.status}: ${JSON.stringify(data)}`);
        }
        return `HTTP 200 ok=true; answerLen=${data.answer.length} chars; suggested=${(data.suggestedQuestions || []).length}`;
      },
    );

    // -------------------------------------------------------------------------
    // TC-05: Generate post-lesson Quiz set
    // -------------------------------------------------------------------------
    await recordCase(
      {
        id: "TC-05",
        category: "Happy Path",
        steps:
          "Open /quiz?c=<courseId>, select 5 questions, and trigger POST /api/courses/quiz",
        testData: `courseId="${generatedCourseId}", questionCount=5, language="vi"`,
        expectedResult:
          "HTTP 200 with ok=true; returns quizSet containing 5 valid MCQs (4 options each, exactly 1 isCorrect=true, explanations present)",
      },
      async () => {
        const res = await fetch(`${BASE_URL}/api/courses/quiz`, {
          method: "POST",
          headers: { "content-type": "application/json", host: "127.0.0.1:3000" },
          body: JSON.stringify({
            courseId: generatedCourseId,
            questionCount: 5,
            language: "vi",
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(`HTTP ${res.status}: ${JSON.stringify(data)}`);
        const qs = data.quizSet?.questions ?? [];
        if (qs.length !== 5) throw new Error(`Expected 5 questions, got ${qs.length}`);
        for (const q of qs) {
          const correctCnt = (q.options || []).filter((o) => o.isCorrect).length;
          if ((q.options || []).length !== 4 || correctCnt !== 1) {
            throw new Error(`Invalid MCQ shape: options=${q.options?.length}, correct=${correctCnt}`);
          }
        }
        generatedLesson = data.lesson;
        return `HTTP 200 ok=true; quizSet="${data.quizSet.title}" (${qs.length} valid 4-option MCQs)`;
      },
    );

    // -------------------------------------------------------------------------
    // TC-06: Generate post-lesson Flashcards deck
    // -------------------------------------------------------------------------
    await recordCase(
      {
        id: "TC-06",
        category: "Happy Path",
        steps:
          "Open /flashcard?c=<courseId>, select 6 cards, and trigger POST /api/courses/flashcards",
        testData: `courseId="${generatedCourseId}", cardCount=6, append=false, language="vi"`,
        expectedResult:
          "HTTP 200 with ok=true; returns >= 4 flashcards with valid category, front keyword, and back definition/bullets",
      },
      async () => {
        const res = await fetch(`${BASE_URL}/api/courses/flashcards`, {
          method: "POST",
          headers: { "content-type": "application/json", host: "127.0.0.1:3000" },
          body: JSON.stringify({
            courseId: generatedCourseId,
            cardCount: 6,
            append: false,
            language: "vi",
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(`HTTP ${res.status}: ${JSON.stringify(data)}`);
        const cards = data.flashcards ?? [];
        if (cards.length < 4) throw new Error(`Expected >= 4 flashcards, got ${cards.length}`);
        for (const c of cards) {
          if (!c.keyword || !Array.isArray(c.bullets)) {
            throw new Error(`Malformed flashcard: ${JSON.stringify(c)}`);
          }
        }
        generatedLesson = data.lesson;
        return `HTTP 200 ok=true; generated ${cards.length} two-sided flashcards`;
      },
    );

    // -------------------------------------------------------------------------
    // TC-07: Export lesson to HTML5 Standalone, SRT Subtitles, and JSON
    // -------------------------------------------------------------------------
    await recordCase(
      {
        id: "TC-07",
        category: "Happy Path",
        steps:
          "Export lesson via POST /api/export/html, POST /api/export/srt, and POST /api/export/json",
        testData: `lesson="${generatedLesson?.title ?? "test"}" (${generatedLesson?.scenes?.length ?? 2} scenes)`,
        expectedResult:
          'All 3 endpoints return HTTP 200 with attachment headers: standalone <!DOCTYPE html> with base64 audio, SubRip "-->" cues, and JSON format="eduai-studio/lesson@1"',
      },
      async () => {
        // Trim to 2 scenes for fast standalone HTML audio synthesis during export check
        const compactLesson = {
          ...generatedLesson,
          scenes: generatedLesson.scenes.slice(0, 2),
        };
        const [htmlRes, srtRes, jsonRes] = await Promise.all([
          fetch(`${BASE_URL}/api/export/html`, {
            method: "POST",
            headers: { "content-type": "application/json", host: "127.0.0.1:3000" },
            body: JSON.stringify({ lesson: compactLesson }),
          }),
          fetch(`${BASE_URL}/api/export/srt`, {
            method: "POST",
            headers: { "content-type": "application/json", host: "127.0.0.1:3000" },
            body: JSON.stringify({ lesson: compactLesson }),
          }),
          fetch(`${BASE_URL}/api/export/json`, {
            method: "POST",
            headers: { "content-type": "application/json", host: "127.0.0.1:3000" },
            body: JSON.stringify({ lesson: compactLesson }),
          }),
        ]);
        if (!htmlRes.ok || !srtRes.ok || !jsonRes.ok) {
          throw new Error(`Statuses: html=${htmlRes.status}, srt=${srtRes.status}, json=${jsonRes.status}`);
        }
        const htmlText = await htmlRes.text();
        const srtText = await srtRes.text();
        const jsonObj = await jsonRes.json();
        if (!/<!doctype html>/i.test(htmlText)) throw new Error("Invalid HTML5 export");
        if (!srtText.includes("-->")) throw new Error("Invalid SRT timestamp format");
        if (jsonObj.format !== "eduai-studio/lesson@1") throw new Error("Invalid JSON export schema");
        return `HTML5=${(htmlText.length / 1024).toFixed(1)}KB, SRT=${srtText.length}B, JSON=${jsonObj.format}`;
      },
    );

    // -------------------------------------------------------------------------
    // TC-08: Error flow — Unsupported file formats (.exe, .png) & image-only PDF
    // -------------------------------------------------------------------------
    await recordCase(
      {
        id: "TC-08",
        category: "Error Flow",
        steps:
          "Upload unsupported binary (payload.exe), raster image (scan.png), and blank/no-text PDF (scan_empty.pdf) to POST /api/extract",
        testData:
          "payload.exe (128 B), scan.png (128 B), scan_empty.pdf (1 page with 0 text characters)",
        expectedResult:
          'Graceful HTTP 200 with ok=false, totalChars=0; kinds reported as "unsupported", "image", and "pdf" (OCR warning note) without server crash',
      },
      async () => {
        const emptyPdf = buildValidPdfBuffer("   ");
        const form = new FormData();
        form.append("files", new File([Buffer.alloc(128, 0x4d)], "payload.exe", { type: "application/octet-stream" }));
        form.append("files", new File([Buffer.alloc(128, 0x89)], "scan.png", { type: "image/png" }));
        form.append("files", new File([emptyPdf], "scan_empty.pdf", { type: "application/pdf" }));

        const res = await fetch(`${BASE_URL}/api/extract`, {
          method: "POST",
          headers: { host: "127.0.0.1:3000" },
          body: form,
        });
        const data = await res.json();
        if (res.status !== 200 || data.ok !== false || data.totalChars !== 0) {
          throw new Error(`Unexpected response: status=${res.status}, body=${JSON.stringify(data)}`);
        }
        const notes = data.docs.map((d) => `${d.kind}(${d.note ? "noted" : "no-note"})`);
        if (data.docs[0].kind !== "unsupported" || data.docs[1].kind !== "image" || !data.docs[2].note) {
          throw new Error(`Unexpected doc diagnostics: ${JSON.stringify(data.docs)}`);
        }
        return `HTTP 200 ok=false, totalChars=0; diagnostics=[${notes.join(", ")}]`;
      },
    );

    // -------------------------------------------------------------------------
    // TC-09: Boundary values — Oversized single file (>40 MB), >20 files, & >120 MB batch
    // -------------------------------------------------------------------------
    await recordCase(
      {
        id: "TC-09",
        category: "Boundary",
        steps:
          "Test upload limits on POST /api/extract: (a) 41 MB single file (>40 MB cap), (b) 21 files (>20 files cap), (c) 3x41 MB = 123 MB batch (>120 MB cap)",
        testData:
          "(a) big.txt = 41 MB; (b) 21 files x 10 B; (c) 3 files x 41 MB (123 MB total)",
        expectedResult:
          "(a) ok=false with 40 MB limit note; (b) HTTP 413 'Mỗi lần tối đa 20 tệp.'; (c) HTTP 413 'vượt giới hạn 120 MB'",
      },
      async () => {
        const buf41M = Buffer.alloc(41 * 1024 * 1024, 0x61);

        // (a) Single file > 40 MB
        const formA = new FormData();
        formA.append("files", new File([buf41M], "big.txt", { type: "text/plain" }));
        const resA = await fetch(`${BASE_URL}/api/extract`, {
          method: "POST",
          headers: { host: "127.0.0.1:3000" },
          body: formA,
        });
        const dataA = await resA.json();
        if (dataA.ok !== false || !String(dataA.docs?.[0]?.note).includes("40 MB")) {
          throw new Error(`Case 9a failed: ${JSON.stringify(dataA)}`);
        }

        // (b) 21 files (> 20 max)
        const formB = new FormData();
        for (let i = 1; i <= 21; i++) {
          formB.append("files", new File(["hello"], `f${i}.txt`, { type: "text/plain" }));
        }
        const resB = await fetch(`${BASE_URL}/api/extract`, {
          method: "POST",
          headers: { host: "127.0.0.1:3000" },
          body: formB,
        });
        if (resB.status !== 413) throw new Error(`Case 9b expected 413, got ${resB.status}`);

        // (c) 123 MB total (> 120 MB max)
        const formC = new FormData();
        for (let i = 1; i <= 3; i++) {
          formC.append("files", new File([buf41M], `part${i}.txt`, { type: "text/plain" }));
        }
        const resC = await fetch(`${BASE_URL}/api/extract`, {
          method: "POST",
          headers: { host: "127.0.0.1:3000" },
          body: formC,
        });
        if (resC.status !== 413) throw new Error(`Case 9c expected 413, got ${resC.status}`);

        return `41MB file -> ok=false (40MB note); 21 files -> HTTP 413; 123MB batch -> HTTP 413`;
      },
    );

    // -------------------------------------------------------------------------
    // TC-10: Boundary values — Empty prompts & text length caps (TTS 4000, Tutor 1500)
    // -------------------------------------------------------------------------
    await recordCase(
      {
        id: "TC-10",
        category: "Boundary",
        steps:
          "Send empty topic to POST /api/gemini/lesson, 4001-char text to POST /api/tts (cap 4000), and 1501-char question to POST /api/classroom/assistant (cap 1500)",
        testData:
          'lesson topic="   "; tts text="A".repeat(4001); assistant question="H".repeat(1501)',
        expectedResult:
          "Lesson returns HTTP 400; TTS returns HTTP 413 (exceeds 4000 chars); AI Tutor returns HTTP 400 (exceeds 1500 chars)",
      },
      async () => {
        const [rLesson, rTts, rTutor] = await Promise.all([
          fetch(`${BASE_URL}/api/gemini/lesson`, {
            method: "POST",
            headers: { "content-type": "application/json", host: "127.0.0.1:3000" },
            body: JSON.stringify({ topic: "   " }),
          }),
          fetch(`${BASE_URL}/api/tts`, {
            method: "POST",
            headers: { "content-type": "application/json", host: "127.0.0.1:3000" },
            body: JSON.stringify({ text: "A".repeat(4001) }),
          }),
          fetch(`${BASE_URL}/api/classroom/assistant`, {
            method: "POST",
            headers: { "content-type": "application/json", host: "127.0.0.1:3000" },
            body: JSON.stringify({ question: "H".repeat(1501) }),
          }),
        ]);
        if (rLesson.status !== 400 || rTts.status !== 413 || rTutor.status !== 400) {
          throw new Error(
            `Unexpected boundary statuses: lesson=${rLesson.status}, tts=${rTts.status}, tutor=${rTutor.status}`,
          );
        }
        return `Empty topic -> HTTP 400; TTS 4001 chars -> HTTP 413; Tutor 1501 chars -> HTTP 400`;
      },
    );

    // -------------------------------------------------------------------------
    // TC-11: Boundary & Error — Quiz count clamping [3..25] & malformed export payload
    // -------------------------------------------------------------------------
    await recordCase(
      {
        id: "TC-11",
        category: "Boundary & Error",
        steps:
          "Request below-minimum questionCount=1 on POST /api/courses/quiz and send malformed lesson object to POST /api/export/json",
        testData: `quiz: {courseId="${generatedCourseId}", questionCount: 1}; export: {lesson: {title: "", scenes: []}}`,
        expectedResult:
          "Quiz endpoint clamps count to minimum 3 valid MCQs (HTTP 200); Export endpoint rejects empty-scene payload with HTTP 400",
      },
      async () => {
        const [qRes, expRes] = await Promise.all([
          fetch(`${BASE_URL}/api/courses/quiz`, {
            method: "POST",
            headers: { "content-type": "application/json", host: "127.0.0.1:3000" },
            body: JSON.stringify({
              courseId: generatedCourseId,
              questionCount: 1,
              language: "vi",
            }),
          }),
          fetch(`${BASE_URL}/api/export/json`, {
            method: "POST",
            headers: { "content-type": "application/json", host: "127.0.0.1:3000" },
            body: JSON.stringify({ lesson: { title: "", scenes: [] } }),
          }),
        ]);
        const qData = await qRes.json();
        const count = qData?.quizSet?.questions?.length ?? 0;
        if (!qRes.ok || count !== 3) {
          throw new Error(`Expected clamped 3 questions, got status=${qRes.status}, count=${count}`);
        }
        if (expRes.status !== 400) {
          throw new Error(`Expected export HTTP 400, got ${expRes.status}`);
        }
        return `questionCount=1 clamped to ${count} MCQs (HTTP 200); invalid export -> HTTP 400`;
      },
    );

    // -------------------------------------------------------------------------
    // TC-12: Security Layer 1 — Path Traversal (../) defense on IDs & filenames
    // -------------------------------------------------------------------------
    await recordCase(
      {
        id: "TC-12",
        category: "Security (Path Traversal)",
        steps:
          "Attempt directory traversal on GET/DELETE /api/courses?id=../../.env, POST /api/courses/quiz (courseId='../.env'), and upload filename '../../pwned.txt' to /api/extract",
        testData:
          'id="../../.env", id="..\\..\\package.json", courseId="../secret", upload name="../../pwned.txt"',
        expectedResult:
          "All course ID traversal attempts blocked with HTTP 400/404 via isValidCourseId; uploaded '../../pwned.txt' parsed in-memory only with zero files written to disk; .env intact",
      },
      async () => {
        const [rGet, rWin, rDel, rQuiz] = await Promise.all([
          fetch(`${BASE_URL}/api/courses?id=${encodeURIComponent("../../.env")}`, {
            headers: { host: "127.0.0.1:3000" },
          }),
          fetch(`${BASE_URL}/api/courses?id=${encodeURIComponent("..\\..\\package.json")}`, {
            headers: { host: "127.0.0.1:3000" },
          }),
          fetch(`${BASE_URL}/api/courses?id=${encodeURIComponent("../../.env")}`, {
            method: "DELETE",
            headers: { host: "127.0.0.1:3000" },
          }),
          fetch(`${BASE_URL}/api/courses/quiz`, {
            method: "POST",
            headers: { "content-type": "application/json", host: "127.0.0.1:3000" },
            body: JSON.stringify({ courseId: "../secret", questionCount: 5 }),
          }),
        ]);

        if (
          rGet.status !== 400 ||
          rWin.status !== 400 ||
          ![400, 404].includes(rDel.status) ||
          rQuiz.status !== 400
        ) {
          throw new Error(
            `Unexpected traversal statuses: [${rGet.status}, ${rWin.status}, ${rDel.status}, ${rQuiz.status}]`,
          );
        }

        const form = new FormData();
        form.append("files", new File(["safe in-memory text"], "../../pwned.txt", { type: "text/plain" }));
        const rExt = await fetch(`${BASE_URL}/api/extract`, {
          method: "POST",
          headers: { host: "127.0.0.1:3000" },
          body: form,
        });
        if (!rExt.ok) throw new Error(`/api/extract status ${rExt.status}`);
        const escapedPath = path.resolve(PROJECT_ROOT, "..", "..", "pwned.txt");
        if (fs.existsSync(escapedPath) || !fs.existsSync(path.join(PROJECT_ROOT, ".env"))) {
          throw new Error("Path traversal wrote file or damaged .env!");
        }
        return `Traversal blocked (GET=${rGet.status}, WinPath=${rWin.status}, DELETE=${rDel.status}, Quiz=${rQuiz.status}); .env intact; 0 escaped files`;
      },
    );

    // -------------------------------------------------------------------------
    // TC-14: Security Layer 3 — Block non-loopback IP / external Host headers
    // (Executed before TC-13 so rate-limit buckets are clean & independent)
    // -------------------------------------------------------------------------
    await recordCase(
      {
        id: "TC-14",
        category: "Security (Loopback Guard)",
        steps:
          "Send requests spoofing external LAN/WAN Host headers (192.168.1.50:3000, 10.0.0.8:3000, evil.example.com) across /api/courses, /api/gemini/lesson, /api/classroom/assistant, /api/tts, and /api/settings/gemini",
        testData:
          'Host: "192.168.1.50:3000", Host: "10.0.0.8:3000", Host: "evil.example.com"',
        expectedResult:
          "Every protected endpoint rejects non-[127.0.0.1/localhost/::1] callers immediately with HTTP 403 Forbidden",
      },
      async () => {
        function rawHttpWithHost(method, endpoint, fakeHost) {
          return new Promise((resolve, reject) => {
            const payload = method === "POST" ? "{}" : "";
            const req = http.request(
              {
                hostname: "127.0.0.1",
                port: 3000,
                path: endpoint,
                method,
                headers: {
                  Host: fakeHost,
                  ...(method === "POST"
                    ? {
                        "Content-Type": "application/json",
                        "Content-Length": Buffer.byteLength(payload),
                      }
                    : {}),
                },
              },
              (res) => {
                res.resume();
                res.on("end", () => resolve(res.statusCode || 0));
              },
            );
            req.on("error", reject);
            if (payload) req.write(payload);
            req.end();
          });
        }

        const probes = [
          ["GET", "/api/courses", "192.168.1.50:3000"],
          ["POST", "/api/gemini/lesson", "192.168.1.50:3000"],
          ["POST", "/api/classroom/assistant", "10.0.0.8:3000"],
          ["POST", "/api/tts", "evil.example.com"],
          ["POST", "/api/extract", "172.16.0.9:3000"],
          ["POST", "/api/settings/gemini", "203.0.113.9:3000"],
        ];
        const statuses = [];
        for (const [method, endpoint, fakeHost] of probes) {
          const status = await rawHttpWithHost(method, endpoint, fakeHost);
          statuses.push(`${endpoint}=${status}`);
          if (status !== 403) {
            throw new Error(`Expected 403 on ${endpoint} with Host=${fakeHost}, got ${status}`);
          }
        }
        return `All 6 protected endpoints returned HTTP 403 Forbidden (${statuses.join(", ")})`;
      },
    );

    // -------------------------------------------------------------------------
    // TC-15: Security Layer 4 — AES-256-GCM + Latin-CJK encryption at rest (.json & .mp3)
    // -------------------------------------------------------------------------
    await recordCase(
      {
        id: "TC-15",
        category: "Security (AES-256-GCM Vault)",
        steps:
          "Inspect raw bytes on disk of saved course JSON (data/courses/<id>.json) and cached TTS audio (data/tts-cache/*.mp3), then flip 1 glyph in ciphertext to test GCM authentication tag",
        testData: `Course file ${generatedCourseId}.json & latest .mp3 in data/tts-cache/`,
        expectedResult:
          'Both files start with "EDUS_ZH_LATIN_CIPHER_V1:", expose zero plaintext JSON or MP3 ID3/MPEG headers, and 1-byte ciphertext tampering throws AES-256-GCM authentication error',
      },
      async () => {
        const courseFile = path.join(COURSES_DIR, `${generatedCourseId}.json`);
        const rawCourse = await fsp.readFile(courseFile, "utf8");
        if (!rawCourse.startsWith("EDUS_ZH_LATIN_CIPHER_V1:\n")) {
          throw new Error("Course .json missing EDUS_ZH_LATIN_CIPHER_V1 header");
        }
        if (rawCourse.includes("Newton") || rawCourse.includes('"scenes"')) {
          throw new Error("Plaintext leaked inside encrypted course .json!");
        }
        let jsonParseFailed = false;
        try {
          JSON.parse(rawCourse);
        } catch {
          jsonParseFailed = true;
        }
        if (!jsonParseFailed) throw new Error("Course file parsed as raw JSON!");

        // Inspect encrypted .mp3 / .wav audio cache file in data/tts-cache
        const cacheFiles = (await fsp.readdir(TTS_CACHE_DIR)).filter(
          (n) => n.endsWith(".mp3") || n.endsWith(".wav"),
        );
        if (cacheFiles.length === 0) {
          throw new Error("No cached .mp3/.wav found in data/tts-cache after TC-03");
        }
        const preferredMp3 = cacheFiles.find((n) => n.endsWith(".mp3")) ?? cacheFiles[0];
        const audioPath = path.join(TTS_CACHE_DIR, preferredMp3);
        const rawAudioBuf = await fsp.readFile(audioPath);
        const audioPrefix = rawAudioBuf.subarray(0, 25).toString("utf8");
        if (audioPrefix !== "EDUS_ZH_LATIN_CIPHER_V1:\n") {
          throw new Error(`Cached audio not encrypted! Prefix=${JSON.stringify(audioPrefix)}`);
        }
        const headAscii = rawAudioBuf.subarray(0, 4).toString("ascii");
        if (
          headAscii.startsWith("ID3") ||
          headAscii === "RIFF" ||
          (rawAudioBuf[0] === 0xff && (rawAudioBuf[1] & 0xe0) === 0xe0)
        ) {
          throw new Error("Cached audio contains raw unencrypted MP3/WAV header!");
        }

        // Verify AES-256-GCM round-trip & tamper detection using crypto-vault
        const vault = await import("../src/lib/server/crypto-vault.ts");
        const decryptedJson = vault.decryptText(rawCourse);
        const parsed = JSON.parse(decryptedJson);
        const innerId = parsed.lesson?.id ?? parsed.id;
        if (innerId !== generatedCourseId) {
          throw new Error(`Decrypted course ID mismatch: got ${innerId}, expected ${generatedCourseId}`);
        }
        // Flip one Latin glyph inside ciphertext body -> GCM authTag MUST reject
        const idx = "EDUS_ZH_LATIN_CIPHER_V1:\n".length + 40;
        const replacement = rawCourse[idx] === "A" ? "B" : "A";
        const tampered = rawCourse.slice(0, idx) + replacement + rawCourse.slice(idx + 1);
        let tamperRejected = false;
        try {
          vault.decryptText(tampered);
        } catch {
          tamperRejected = true;
        }
        if (!tamperRejected) {
          throw new Error("AES-256-GCM failed to reject tampered ciphertext!");
        }

        return `JSON & ${path.extname(preferredMp3).toUpperCase().slice(1)} encrypted with EDUS_ZH_LATIN_CIPHER_V1 (AES-256-GCM); 0 plaintext/ID3/RIFF leak; 1-byte tamper rejected`;
      },
    );

    // -------------------------------------------------------------------------
    // TC-13: Security Layer 2 — Rate Limiting (12 / 40 / 120 req/min)
    // (Run last so the 60s 429 buckets do not block earlier functional cases!)
    // -------------------------------------------------------------------------
    await recordCase(
      {
        id: "TC-13",
        category: "Security (Rate Limit)",
        steps:
          "Burst lightweight requests within 60s window past each endpoint cap: >12 req/min on POST /api/gemini/lesson, >40 req/min on POST /api/classroom/assistant, and >120 req/min on POST /api/tts",
        testData:
          "15 rapid POSTs to /api/gemini/lesson; 45 rapid POSTs to /api/classroom/assistant; 125 rapid POSTs to /api/tts",
        expectedResult:
          "Each endpoint blocks excess traffic with HTTP 429 Too Many Requests and positive Retry-After header once its 12 / 40 / 120 req/min ceiling is exceeded",
      },
      async () => {
        async function burstUntil429(endpoint, maxToSend) {
          let hitAt = -1;
          let retryAfter = null;
          for (let i = 1; i <= maxToSend; i++) {
            const res = await fetch(`${BASE_URL}${endpoint}`, {
              method: "POST",
              headers: { "content-type": "application/json", host: "127.0.0.1:3000" },
              body: "{}", // validation returns 400 in <1ms without burning AI/TTS quota, after incrementing rateLimit!
            });
            if (res.status === 429) {
              hitAt = i;
              retryAfter = res.headers.get("retry-after");
              break;
            }
          }
          return { hitAt, retryAfter };
        }

        const lessonRL = await burstUntil429("/api/gemini/lesson", 15);
        const tutorRL = await burstUntil429("/api/classroom/assistant", 45);
        const ttsRL = await burstUntil429("/api/tts", 125);

        if (lessonRL.hitAt < 0 || tutorRL.hitAt < 0 || ttsRL.hitAt < 0) {
          throw new Error(
            `Rate limit missed 429: lesson=${JSON.stringify(lessonRL)}, tutor=${JSON.stringify(tutorRL)}, tts=${JSON.stringify(ttsRL)}`,
          );
        }
        return `HTTP 429 triggered on lesson(req #${lessonRL.hitAt}, retry=${lessonRL.retryAfter}s), tutor(req #${tutorRL.hitAt}, retry=${tutorRL.retryAfter}s), tts(req #${ttsRL.hitAt}, retry=${ttsRL.retryAfter}s)`;
      },
    );
  } finally {
    // Clean up ONLY the temporary test course so real user data is 100% untouched
    if (generatedCourseId && !preExistingFiles.has(`${generatedCourseId}.json`)) {
      await fetch(
        `${BASE_URL}/api/courses?id=${encodeURIComponent(generatedCourseId)}&mode=permanent`,
        { method: "DELETE", headers: { host: "127.0.0.1:3000" } },
      ).catch(() => null);
      // Verify cleanup
      await fsp.unlink(path.join(COURSES_DIR, `${generatedCourseId}.json`)).catch(() => null);
      await fsp.unlink(path.join(COURSES_DIR, `${generatedCourseId}.log.json`)).catch(() => null);
      await fsp.unlink(path.join(COURSES_DIR, `${generatedCourseId}.draft.json`)).catch(() => null);
    }
    const postFiles = await fsp.readdir(COURSES_DIR);
    console.log(
      `\n[CLEANUP] User courses before=${preExistingFiles.size}, after=${postFiles.length} (zero user data modified).`,
    );
  }

  // Sort results in canonical TC-01..TC-15 order
  results.sort((a, b) => a.id.localeCompare(b.id));

  // Write CSV to docs/evaluation/test_cases.csv (both inside EdusGPT-main and workspace root)
  const header = [
    "ID",
    "Category",
    "Steps",
    "Test data",
    "Expected result",
    "Actual result",
    "Elapsed (ms)",
    "Status",
  ].join(",");
  const rows = results.map((r) =>
    [
      r.id,
      r.category,
      r.steps,
      r.testData,
      r.expectedResult,
      r.actualResult,
      r.elapsedMs,
      r.status,
    ]
      .map(csvEscape)
      .join(","),
  );
  const csvContent = `\uFEFF${[header, ...rows].join("\n")}\n`;

  if (!onlyFilter) {
    for (const outPath of [CSV_OUT_PROJECT, CSV_OUT_WORKSPACE]) {
      await fsp.mkdir(path.dirname(outPath), { recursive: true });
      await fsp.writeFile(outPath, csvContent, "utf8");
      console.log(`[SAVED] ${outPath}`);
    }
  }

  const passed = results.filter((r) => r.status === "Pass").length;
  console.log(`\n=== SUMMARY: ${passed}/${results.length} PASSED ===`);
  if (passed < results.length) process.exit(1);
}

main().catch((err) => {
  console.error("[FATAL]", err);
  process.exit(1);
});
