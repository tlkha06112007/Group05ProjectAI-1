// Regression check for course cipher integrity & trailing-garbage resilience.
//
// Run with: node --experimental-strip-types --no-warnings scripts/check-course-save.mjs
import { decryptText, encryptText } from "../src/lib/server/crypto-vault.ts";

let failures = 0;
const check = (label, ok, detail = "") => {
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};

const sample = JSON.stringify({
  format: "eduai-studio/course@1",
  updatedAt: "2026-12-04T06:00:00.000Z",
  lesson: { id: "lesson-test-vault", title: "Kiểm tra lưu bài giảng", scenes: [] },
});

const cipher = encryptText(sample);
check("round-trip encrypt/decrypt", decryptText(cipher) === sample);
check("round-trip with trailing newline", decryptText(`${cipher}\n`) === sample);
check(
  "recovers cleanly when extra garbage line follows newline",
  decryptText(`${cipher}\n底滤ũ亨廡溟ŝ一帀渀\n`) === sample,
);

let rejectedCorrupt = false;
try {
  // Corrupt a character inside the payload itself (must still fail GCM auth/decode)
  const mutated = cipher.slice(0, 30) + "!" + cipher.slice(31);
  decryptText(mutated);
} catch {
  rejectedCorrupt = true;
}
check("rejects genuine corruption inside cipher payload", rejectedCorrupt);

console.log(failures === 0 ? "\nAll course-save checks passed." : `\n${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
