import katex from "katex";

/**
 * Emphasis and mathematical formulas in slide and quiz text, written the way
 * a human or model writes it.
 *
 * Supports:
 * - Bold (`**text**`), Italic (`*text*`), Code (`` `code` ``)
 * - Math inline (`$formula$` or `\(formula\)`) via KaTeX
 * - Math display (`$$formula$$` or `\[formula\]`) via KaTeX
 * - Robust auto-detection and normalization of bare mathematical formulas (e.g. `lim_{h→0}`, fractions, powers, equations, intervals)
 *
 * Shared by the two renderers that have to agree: the React one on screen
 * (`InlineText`) and the standalone file's own HTML (`inlineHtml`).
 */
export const INLINE_MARKS =
  /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\$[^$\n]+?\$|\\\([\s\S]+?\\\)|\*\*[^*\n]+\*\*|\*[^*\n]+\*|`[^`\n]+`)/g;

export type InlineMark = "plain" | "bold" | "italic" | "code" | "math" | "math-display";

export interface InlinePart {
  /** The text as the reader sees it: the markers are already taken off. */
  text: string;
  mark: InlineMark;
}

export const VIETNAMESE_ACCENTS =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

export const LATEX_COMMAND_REGEX =
  /\\(frac|sqrt|lim|to|alpha|beta|gamma|theta|lambda|mu|sigma|omega|Delta|Omega|pi|vec|overrightarrow|int|sum|prod|in|notin|subset|subseteq|cup|cap|emptyset|forall|exists|le|ge|neq|approx|pm|mp|times|cdot|infty|mathbb|mathrm|mathbf|text|left|right|begin|end|sin|cos|tan|cot|ln|log|exp|cases|matrix|pmatrix|bmatrix|partial|equiv|perp|parallel|circ|setminus|angle|triangle)\b/;

/** Standard math functions, operators, and differentials valid bare inside KaTeX. */
const MATH_FUNCTION_WORDS = new Set([
  "sin", "cos", "tan", "cot", "sec", "csc",
  "arcsin", "arccos", "arctan", "arccot", "arcsec", "arccsc",
  "sinh", "cosh", "tanh", "coth", "sech", "csch",
  "arsinh", "arcosh", "artanh",
  "ln", "log", "exp", "lim", "limsup", "liminf",
  "sup", "inf", "max", "min", "argmax", "argmin", "arg",
  "det", "dim", "deg", "gcd", "lcm", "mod", "rem",
  "sgn", "sign", "ker", "rank", "span", "diag", "proj",
  "curl", "grad", "div", "sqrt", "root", "frac", "binom",
  "norm", "ceil", "floor", "round", "const", "iff",
  "dx", "dy", "dz", "dt", "du", "dv", "dr", "ds", "dp", "dq", "dm", "da",
  "displaystyle", "textstyle", "scriptstyle", "scriptscriptstyle",
  "true", "false", "null", "none",
]);

/** Common 2-4 letter English prose words that KaTeX would strip spaces around. */
const STANDALONE_PROSE_WORDS = new Set([
  "and", "for", "with", "that", "this", "from", "into", "onto", "upon",
  "over", "under", "when", "then", "than", "else", "also", "both", "each",
  "more", "most", "such", "some", "only", "same", "even", "here", "does",
  "have", "must", "will", "not", "all", "any", "are", "was", "were", "has",
  "had", "can", "may", "let", "use", "set", "sum", "add", "via", "per",
  "too", "out", "off", "now", "how", "why", "who", "its", "our", "you",
  "one", "two", "six", "ten", "the", "but", "is", "of", "to", "by", "as",
  "or", "an", "if",
]);

const LATEX_TEXT_CONTAINER_CMD =
  /^\\(text|mathrm|mathbf|mathit|mathsf|mathtt|mathcal|mathbb|mathfrak|operatorname|begin|end)\b/;

/**
 * Strips balanced `\text{...}`-style containers, `_{...}`/`^{...}` scripts,
 * and `\command` names so prose detection only examines bare text tokens.
 */
function stripLatexContainers(input: string): string {
  let out = "";
  let i = 0;
  while (i < input.length) {
    if ((input[i] === "_" || input[i] === "^") && input[i + 1] === "{") {
      let depth = 1;
      i += 2;
      while (i < input.length && depth > 0) {
        if (input[i] === "{") depth += 1;
        else if (input[i] === "}") depth -= 1;
        i += 1;
      }
      out += " ";
      continue;
    }
    if (input[i] === "\\") {
      const rest = input.slice(i);
      const containerMatch = rest.match(LATEX_TEXT_CONTAINER_CMD);
      if (containerMatch) {
        i += containerMatch[0].length;
        while (i < input.length && input[i] === " ") i += 1;
        if (input[i] === "{") {
          let depth = 1;
          i += 1;
          while (i < input.length && depth > 0) {
            if (input[i] === "\\") {
              i += 2;
              continue;
            }
            if (input[i] === "{") depth += 1;
            else if (input[i] === "}") depth -= 1;
            i += 1;
          }
        }
        out += " ";
        continue;
      }
      const cmdMatch = rest.match(/^\\[a-zA-Z]+/);
      if (cmdMatch) {
        i += cmdMatch[0].length;
        out += " ";
        continue;
      }
      i += 2;
      out += " ";
      continue;
    }
    out += input[i];
    i += 1;
  }
  return out;
}

/**
 * True when a string contains natural-language prose words outside LaTeX
 * `\text{...}` blocks and command names. Prevents KaTeX math mode from
 * stripping word spaces into glued runs like `Denotedby...yieldsafamily...`.
 */
export function hasMixedProse(input: string): boolean {
  if (!input) return false;
  const stripped = stripLatexContainers(input);
  if (VIETNAMESE_ACCENTS.test(stripped)) return true;

  const longProseWords = stripped.match(/[A-Za-z][a-z]{3,}/g);
  if (longProseWords?.some((word) => !MATH_FUNCTION_WORDS.has(word.toLowerCase()))) {
    return true;
  }

  const boundedShort = stripped.matchAll(/(?:^|[\s,.;:(])([A-Za-z]{2,4})(?=$|[\s,.;:!?])/g);
  for (const match of boundedShort) {
    if (STANDALONE_PROSE_WORDS.has(match[1].toLowerCase())) {
      return true;
    }
  }

  const adjacentPairs = stripped.matchAll(/\b([A-Za-z]{2,})\b(?:\s*,\s*|\s+)\b([A-Za-z]{2,})\b/g);
  for (const match of adjacentPairs) {
    const a = match[1];
    const b = match[2];
    const hasLower = /[a-z]/.test(a) || /[a-z]/.test(b);
    if (
      hasLower &&
      !MATH_FUNCTION_WORDS.has(a.toLowerCase()) &&
      !MATH_FUNCTION_WORDS.has(b.toLowerCase())
    ) {
      return true;
    }
  }

  return false;
}

function isProseToken(word: string, nextChar: string, prevChar: string): boolean {
  if (!word) return false;
  if (VIETNAMESE_ACCENTS.test(word)) return true;
  const lower = word.toLowerCase();
  if (MATH_FUNCTION_WORDS.has(lower)) return false;
  if (/^[A-Za-z][a-z]{3,}$/.test(word)) return true;
  if (
    STANDALONE_PROSE_WORDS.has(lower) &&
    (prevChar === "" || /[\s,.;:(\-]/.test(prevChar)) &&
    (nextChar === "" || /[\s,.;:!?)'\-]/.test(nextChar))
  ) {
    return true;
  }
  return false;
}

/**
 * Wraps bare natural-language prose phrases inside a display/standalone LaTeX
 * string into `\text{ ... }` (retaining boundary spaces inside the brace) so
 * KaTeX never glues prose words together when a formula box carries notes.
 */
function wrapBareProseInLatex(formula: string): string {
  if (!formula || !hasMixedProse(formula)) return formula;

  // Tokenize top-level LaTeX commands / braced containers so we never rewrite
  // inside \text{...}, _{...}, ^{...}, or \command names.
  const segments: Array<{ raw: string; protected: boolean }> = [];
  let i = 0;
  let plainStart = 0;

  while (i < formula.length) {
    if ((formula[i] === "_" || formula[i] === "^") && formula[i + 1] === "{") {
      if (i > plainStart) segments.push({ raw: formula.slice(plainStart, i), protected: false });
      const start = i;
      let depth = 1;
      i += 2;
      while (i < formula.length && depth > 0) {
        if (formula[i] === "{") depth += 1;
        else if (formula[i] === "}") depth -= 1;
        i += 1;
      }
      segments.push({ raw: formula.slice(start, i), protected: true });
      plainStart = i;
      continue;
    }
    if (formula[i] === "\\") {
      if (i > plainStart) segments.push({ raw: formula.slice(plainStart, i), protected: false });
      const start = i;
      const rest = formula.slice(i);
      const containerMatch = rest.match(LATEX_TEXT_CONTAINER_CMD);
      if (containerMatch) {
        i += containerMatch[0].length;
        while (i < formula.length && formula[i] === " ") i += 1;
        if (formula[i] === "{") {
          let depth = 1;
          i += 1;
          while (i < formula.length && depth > 0) {
            if (formula[i] === "\\") {
              i += 2;
              continue;
            }
            if (formula[i] === "{") depth += 1;
            else if (formula[i] === "}") depth -= 1;
            i += 1;
          }
        }
        segments.push({ raw: formula.slice(start, i), protected: true });
        plainStart = i;
        continue;
      }
      const cmdMatch = rest.match(/^\\[a-zA-Z]+/);
      if (cmdMatch) {
        i += cmdMatch[0].length;
        segments.push({ raw: formula.slice(start, i), protected: true });
        plainStart = i;
        continue;
      }
      i = Math.min(formula.length, i + 2);
      segments.push({ raw: formula.slice(start, i), protected: true });
      plainStart = i;
      continue;
    }
    i += 1;
  }
  if (plainStart < formula.length) {
    segments.push({ raw: formula.slice(plainStart), protected: false });
  }

  return segments
    .map((seg) => {
      if (seg.protected) return seg.raw;
      // Match runs of prose words (including short articles 'a'/'an'/connectors
      // and joining spaces/punctuation) while leaving math chunks outside.
      const text = seg.raw;
      const tokens = Array.from(text.matchAll(/[A-Za-zÀ-ỹ]+/g));
      if (tokens.length === 0) return text;

      const proseFlags = tokens.map((m) => {
        const idx = m.index ?? 0;
        const word = m[0];
        const prevChar = idx > 0 ? text[idx - 1] : "";
        const nextChar = idx + word.length < text.length ? text[idx + word.length] : "";
        return isProseToken(word, nextChar, prevChar);
      });

      // Bridge short 2-3 letter prose words adjacent by pure whitespace to an
      // already-flagged prose word (e.g. "Cho hàm số", "area of circle"),
      // while never swallowing math function tokens (`dx`, `sin`) or 1-letter
      // variables (`C`, `x`) unless 'a' strictly between two prose words.
      for (let t = 0; t < tokens.length; t += 1) {
        if (proseFlags[t]) continue;
        const word = tokens[t][0];
        if (MATH_FUNCTION_WORDS.has(word.toLowerCase())) continue;
        const prevProse = t > 0 && proseFlags[t - 1];
        const nextProse = t + 1 < tokens.length && proseFlags[t + 1];
        const idx = tokens[t].index ?? 0;
        const prevChar = idx > 0 ? text[idx - 1] : "";
        const nextChar = idx + word.length < text.length ? text[idx + word.length] : "";
        const spaceBefore =
          t > 0 && /^\s+$/.test(text.slice((tokens[t - 1].index ?? 0) + tokens[t - 1][0].length, idx));
        const spaceAfter =
          t + 1 < tokens.length && /^\s+$/.test(text.slice(idx + word.length, tokens[t + 1].index ?? 0));

        if (word.length === 1) {
          if (
            word === "a" &&
            prevProse &&
            nextProse &&
            spaceBefore &&
            spaceAfter
          ) {
            proseFlags[t] = true;
          }
          continue;
        }
        if (/^[a-z]{2,3}$/i.test(word) && ((prevProse && spaceBefore && (prevChar === " " || prevChar === "\t")) || (nextProse && spaceAfter && (nextChar === " " || nextChar === "\t")))) {
          // Keep all-caps 2-3 letter symbols/labels (e.g. "KE", "ATP") outside
          if (/[a-z]/.test(word)) proseFlags[t] = true;
        }
      }

      if (!proseFlags.some(Boolean)) return text;

      let out = "";
      let cursor = 0;
      let t = 0;
      while (t < tokens.length) {
        if (!proseFlags[t]) {
          t += 1;
          continue;
        }
        let endT = t;
        while (endT + 1 < tokens.length && proseFlags[endT + 1]) {
          const between = text.slice(
            (tokens[endT].index ?? 0) + tokens[endT][0].length,
            tokens[endT + 1].index ?? 0,
          );
          if (!/^[\s,.;:!?'"()\-–—/]+$/.test(between)) break;
          endT += 1;
        }
        let spanStart = tokens[t].index ?? 0;
        let spanEnd = (tokens[endT].index ?? 0) + tokens[endT][0].length;
        // Include adjacent spaces & safe punctuation so KaTeX keeps word gaps
        // without pulling unbalanced parens/braces inside `\text{...}`.
        while (spanStart > cursor && /[\s'"“]/.test(text[spanStart - 1])) {
          spanStart -= 1;
        }
        while (spanEnd < text.length && /[\s,.;:!?'"”]/.test(text[spanEnd])) {
          spanEnd += 1;
        }
        if (spanStart > cursor) out += text.slice(cursor, spanStart);
        const body = text.slice(spanStart, spanEnd).replace(/([\\{}])/g, "\\$1");
        out += `\\text{${body}}`;
        cursor = spanEnd;
        t = endT + 1;
      }
      if (cursor < text.length) out += text.slice(cursor);
      return out;
    })
    .join("");
}

const TEXT_CONTAINER_PATTERN =
  /\\(?:text|mathrm|mathbf|mathit|mathsf|mathtt|mathcal|mathbb|mathfrak|operatorname)\{(?:[^{}]|\{[^{}]*\})*\}/g;

const TEXT_MODE_MATH_COMMANDS: ReadonlyArray<[RegExp, string]> = [
  [/\\cdot(?![a-zA-Z])/g, "·"],
  [/\\times(?![a-zA-Z])/g, "×"],
  [/\\div(?![a-zA-Z])/g, "÷"],
  [/\\pm(?![a-zA-Z])/g, "±"],
  [/\\mp(?![a-zA-Z])/g, "∓"],
  [/\\to(?![a-zA-Z])/g, "→"],
  [/\\leftarrow(?![a-zA-Z])/g, "←"],
  [/\\Rightarrow(?![a-zA-Z])/g, "⇒"],
  [/\\Leftrightarrow(?![a-zA-Z])/g, "⇔"],
  [/\\le(?![a-zA-Z])/g, "≤"],
  [/\\ge(?![a-zA-Z])/g, "≥"],
  [/\\neq(?![a-zA-Z])/g, "≠"],
  [/\\approx(?![a-zA-Z])/g, "≈"],
  [/\\infty(?![a-zA-Z])/g, "∞"],
];

/**
 * Replaces math-mode-only commands inside `\text{...}`-like containers with
 * Unicode equivalents so KaTeX does not render them as red parse errors.
 */
function sanitizeTextContainer(container: string): string {
  let out = container;
  for (const [pattern, replacement] of TEXT_MODE_MATH_COMMANDS) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

/**
 * Cleans up and normalizes math formula strings for KaTeX.
 * Handles outer wrappers, Unicode math symbols, operators, and missing function backslashes.
 */
export function cleanLatex(formula: string): string {
  if (!formula) return "";
  let s = formula.trim();

  // Strip accidental trailing punctuation from sentence boundaries (e.g. "x = 2." -> "x = 2")
  while (
    s.endsWith(".") ||
    s.endsWith(",") ||
    s.endsWith(";") ||
    s.endsWith(":") ||
    s.endsWith("?")
  ) {
    s = s.slice(0, -1).trim();
  }

  // Strip outer wrappers
  while (
    (s.startsWith("$$") && s.endsWith("$$") && s.length >= 4) ||
    (s.startsWith("\\[") && s.endsWith("\\]") && s.length >= 4) ||
    (s.startsWith("\\(") && s.endsWith("\\)") && s.length >= 4) ||
    (s.startsWith("$") && s.endsWith("$") && s.length >= 2)
  ) {
    if (s.startsWith("$$") && s.endsWith("$$")) s = s.slice(2, -2).trim();
    else if (s.startsWith("\\[") && s.endsWith("\\]")) s = s.slice(2, -2).trim();
    else if (s.startsWith("\\(") && s.endsWith("\\)")) s = s.slice(2, -2).trim();
    else if (s.startsWith("$") && s.endsWith("$")) s = s.slice(1, -1).trim();
  }

  // Escape lone & inside \text{...} to prevent KaTeX parse errors
  s = s.replace(/(\\text\{[^}]*?)(&)([^}]*?\})/g, (m, p1, amp, p2) => `${p1}\\&${p2}`);

  // Remove trailing bare backslash if any
  s = s.replace(/\\\s*$/, "");

  // Restore missing leading backslash on LaTeX style declarations corrupted by
  // unescaped JSON control sequences (\d, \t, \s).
  s = s.replace(
    /(^|[^\\])\b(displaystyle|textstyle|scriptstyle|scriptscriptstyle)\b(?=\s*(?:\\|\{|[A-Za-z0-9(]))/g,
    "$1\\$2 ",
  );

  // Protect \text{...}-like containers during Unicode -> math-command
  // replacements so text-mode characters (like `·` in `\text{N·m}`) are not
  // rewritten into math-mode-only commands (`\cdot`) that fail inside `\text{}`.
  const protectedTextContainers: string[] = [];
  s = s.replace(TEXT_CONTAINER_PATTERN, (container) => {
    const idx = protectedTextContainers.length;
    protectedTextContainers.push(sanitizeTextContainer(container));
    return `\uE002C${idx}\uE003`;
  });

  // Unicode and ASCII arrows
  s = s.replace(/→|->/g, "\\to ");
  s = s.replace(/←/g, "\\leftarrow ");
  s = s.replace(/⇒/g, "\\Rightarrow ");
  s = s.replace(/⇔/g, "\\Leftrightarrow ");

  // Mathematical operators & relations
  s = s.replace(/·/g, "\\cdot ");
  s = s.replace(/×/g, "\\times ");
  s = s.replace(/÷/g, "\\div ");
  s = s.replace(/±/g, "\\pm ");
  s = s.replace(/∓/g, "\\mp ");
  s = s.replace(/≤/g, "\\le ");
  s = s.replace(/≥/g, "\\ge ");
  s = s.replace(/≠/g, "\\neq ");
  s = s.replace(/≈/g, "\\approx ");
  s = s.replace(/≡/g, "\\equiv ");
  s = s.replace(/∞/g, "\\infty ");
  s = s.replace(/°/g, "^\\circ ");
  s = s.replace(/⊥/g, "\\perp ");
  s = s.replace(/∥/g, "\\parallel ");

  // Set theory & logic symbols
  s = s.replace(/∈/g, "\\in ");
  s = s.replace(/∉/g, "\\notin ");
  s = s.replace(/⊂/g, "\\subset ");
  s = s.replace(/⊆/g, "\\subseteq ");
  s = s.replace(/∪/g, "\\cup ");
  s = s.replace(/∩/g, "\\cap ");
  s = s.replace(/∅/g, "\\emptyset ");
  s = s.replace(/∀/g, "\\forall ");
  s = s.replace(/∃/g, "\\exists ");

  // Greek letters & symbols
  s = s.replace(/[Δ∆]/g, "\\Delta ");
  s = s.replace(/π/g, "\\pi ");
  s = s.replace(/α/g, "\\alpha ");
  s = s.replace(/β/g, "\\beta ");
  s = s.replace(/γ/g, "\\gamma ");
  s = s.replace(/θ/g, "\\theta ");
  s = s.replace(/λ/g, "\\lambda ");
  s = s.replace(/μ/g, "\\mu ");
  s = s.replace(/σ/g, "\\sigma ");
  s = s.replace(/ω/g, "\\omega ");
  s = s.replace(/Ω/g, "\\Omega ");
  s = s.replace(/∑/g, "\\sum ");
  s = s.replace(/∏/g, "\\prod ");
  s = s.replace(/∫/g, "\\int ");

  // Common text-based operators
  s = s.replace(/<=/g, "\\le ");
  s = s.replace(/>=/g, "\\ge ");
  s = s.replace(/!=/g, "\\neq ");

  if (protectedTextContainers.length > 0) {
    s = s.replace(/\uE002C(\d+)\uE003/g, (_, idxStr) => protectedTextContainers[Number(idxStr)] ?? "");
  }

  // If prose + multiple inline $...$ leaked into a standalone formula field,
  // strip those unescaped $ pairs so KaTeX parses the math cleanly while
  // wrapBareProseInLatex keeps prose words spaced.
  if (hasMixedProse(s)) {
    s = s.replace(/(?<!\\)\$([^$\n]+?)(?<!\\)\$/g, " $1 ").trim();
  }

  // Wrap bare prose phrases inside display/standalone formulas BEFORE adding
  // function backslashes so words inside prose notes stay upright & spaced.
  s = wrapBareProseInLatex(s);

  // Missing backslash for standard functions (skip existing \text{...}-like containers)
  const preservedContainers: string[] = [];
  s = s.replace(
    /\\(?:text|mathrm|mathbf|mathit|mathsf|mathtt|mathcal|mathbb|mathfrak|operatorname)\{(?:[^{}]|\{[^{}]*\})*\}/g,
    (container) => {
      const idx = preservedContainers.length;
      preservedContainers.push(container);
      return `\uE002T${idx}\uE003`;
    },
  );
  s = s.replace(/(^|[^\\])\blim_/g, "$1\\lim_");
  s = s.replace(
    /(^|[^\\])\b(sin|cos|tan|cot|ln|log|exp|arcsin|arccos|arctan)\b(?!\s*\{)/g,
    "$1\\$2",
  );
  s = s.replace(/(^|[^\\])\bmax_/g, "$1\\max_");
  s = s.replace(/(^|[^\\])\bmin_/g, "$1\\min_");
  if (preservedContainers.length > 0) {
    s = s.replace(/\uE002T(\d+)\uE003/g, (_, idxStr) => preservedContainers[Number(idxStr)] ?? "");
  }

  // Square roots
  s = s.replace(/√\s*\{([^}]+)\}/g, "\\sqrt{$1}");
  s = s.replace(/√\s*\(([^)]+)\)/g, "\\sqrt{$1}");
  s = s.replace(/√\s*([a-zA-Z0-9]+)/g, "\\sqrt{$1}");
  s = s.replace(/√/g, "\\sqrt{}");

  return s;
}

/**
 * Checks if a string is a standalone bare mathematical expression without $ delimiters.
 */
export function isBareFormula(str: string): boolean {
  const s = str.trim();
  if (!s) return false;
  if (s.includes("$") || s.includes("\\[") || s.includes("\\(")) return false;

  // Never wrap a whole prose sentence (Vietnamese or English) in $...$: KaTeX
  // strips spaces between words in math mode.
  if (hasMixedProse(s)) return false;

  // Multi-line / structured LaTeX environments
  if (/^\\begin\{(cases|aligned|matrix|pmatrix|bmatrix|vmatrix|array)\}/.test(s)) return true;

  // Contains any LaTeX command
  if (LATEX_COMMAND_REGEX.test(s)) return true;

  // Equation or assignment: y = ..., f(x) = ..., f'(x) = ...
  if (
    /^[a-zA-Z]'?(\([a-zA-Z0-9+\-*/, ]+\))?\s*(=|<|>|<=|>=|\\le|\\ge|\\neq|≤|≥|≠)\s*.+/i.test(
      s,
    )
  ) {
    return true;
  }

  // Calculus notation: lim_{...} or \int or \sum
  if (/^(\\lim_|lim_|\blim_\{|\\int|\\sum|\\prod)/i.test(s)) return true;

  // Math symbols / powers / subscripts / arrows
  if (
    /[a-zA-Z0-9]\^[\{0-9a-zA-Z]+|[a-zA-Z0-9]_[\{0-9a-zA-Z]+|√|→|≤|≥|≠|±|∈|∞|∫|∑|π|Δ/.test(
      s,
    )
  ) {
    return true;
  }

  // Algebraic fraction or expression with math operators: "(x^2 - a^2)/(x-a)"
  if (
    /^[\d\s+\-*/()a-zA-Z^_,.=]+$/.test(s) &&
    /[a-zA-Z]/.test(s) &&
    /[+\-*/^=]/.test(s)
  ) {
    if (!/^(true|false|none|null|undefined)$/i.test(s)) return true;
  }
  return false;
}

/**
 * Repairs common malformed LaTeX delimiter mistakes emitted by AI models or user input:
 * - Unpaired trailing `$` on single options / math chunks (e.g. `= 5\text{ m/s}^2$`)
 * - Math chunks with trailing `$` but missing opening `$` in running text
 * - Prevents false `$...$` matches that cross plain Vietnamese sentences
 */
export function sanitizeMalformedMath(text: string): string {
  if (!text) return text;
  const trimmed = text.trim();

  // Case 1: Standalone expression ending with single $ but missing opening $ (e.g. 'a = 5\text{ m/s}^2$')
  if (trimmed.endsWith("$") && !trimmed.startsWith("$") && (trimmed.match(/\$/g) || []).length === 1) {
    const withoutDollar = trimmed.slice(0, -1).trim();
    return `$${withoutDollar}$`;
  }

  // Case 2: Standalone expression starting with single $ but missing closing $ (e.g. '$a = 5\text{ m/s}^2')
  if (trimmed.startsWith("$") && !trimmed.endsWith("$") && (trimmed.match(/\$/g) || []).length === 1) {
    const withoutDollar = trimmed.slice(1).trim();
    return `$${withoutDollar}$`;
  }

  return text;
}

/**
 * Wraps only inline mathematical expressions within running text (never
 * converting the entire string into math if it mixes prose and math).
 */
function wrapInlineMathTokens(text: string): string {
  // Step 1: Protect already delimited blocks with unique placeholder tokens (using Private Use unicode to avoid math regex collision)
  const protectedBlocks: string[] = [];
  const placeholderPrefix = "\uE000P";
  const placeholderSuffix = "\uE001";

  const addProtected = (content: string) => {
    const idx = protectedBlocks.length;
    protectedBlocks.push(content);
    return `${placeholderPrefix}${idx}${placeholderSuffix}`;
  };

  let working = text.replace(
    /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\$[^$\n]+?\$|\\\([\s\S]+?\\\)|\*\*[^*\n]+\*\*|\*[^*\n]+\*|`[^`\n]+`)/g,
    (match) => {
      const isInlineDollar = match.startsWith("$") && match.endsWith("$") && !match.startsWith("$$");
      const isInlineParen = match.startsWith("\\(") && match.endsWith("\\)");
      if (isInlineDollar || isInlineParen) {
        const inner = isInlineDollar ? match.slice(1, -1) : match.slice(2, -2);
        if (hasMixedProse(inner)) {
          // Model wrapped a whole mixed-prose sentence in $...$; unwrap outer
          // delimiters and let the inline extractors wrap only actual math parts.
          return wrapInlineMathTokens(inner);
        }
      }
      return addProtected(match);
    },
  );

  // Helper to safely wrap matched math chunk into a protected block
  const wrapMath = (prefix: string, mathExpr: string) => {
    let expr = mathExpr.trim();
    if (expr.includes("\uE000")) return `${prefix}${mathExpr}`;

    let trailing = "";
    while (
      expr.endsWith(".") ||
      expr.endsWith(",") ||
      expr.endsWith(";") ||
      expr.endsWith(":") ||
      expr.endsWith("?")
    ) {
      trailing = expr.slice(-1) + trailing;
      expr = expr.slice(0, -1).trim();
    }
    if (!expr) return `${prefix}${mathExpr}`;
    if (hasMixedProse(expr)) return `${prefix}${mathExpr}`;

    const token = addProtected(`$${cleanLatex(expr)}$`);
    return `${prefix}${token}${trailing}`;
  };

  // 0. LaTeX environments like \begin{cases} ... \end{cases}
  working = working.replace(
    /(^|[\s,.:;?!([])(\\begin\{(cases|aligned|matrix|pmatrix|bmatrix|vmatrix|array)\}[\s\S]*?\\end\{\3\})(?=[,.:;?!\]\s]|$)/g,
    (match, prefix, expr) => wrapMath(prefix, expr),
  );

  // 1. Integrals & Summations: \int_0^\pi \sin x dx = 2, \int x^2 dx, \sum_{i=1}^n x_i
  //    Stops cleanly before commas/spaces/parenthetical notes followed by prose words.
  working = working.replace(
    /(^|[\s,.:;?!([])((?:[a-zA-Z]\s*=\s*)?(?:\\int|\\sum|\\prod)(?:_\{[^}]+\}|_[a-zA-Z0-9]+|\^\{[^}]+\}|\^[a-zA-Z0-9]+|\\[,;:! ]|\\(?:text|mathrm|mathbf)\{[^}]*\}|\\[a-zA-Z]+(?:\{(?:[^{}]*|\{[^{}]*\})*\})*|\((?![^()\n]*\b[A-Za-z][a-z]{2,}\b)[^()\n]*\)|\[(?![^[\]\n]*\b[A-Za-z][a-z]{2,}\b)[^[\]\n]*\]|[-+*/=<>^_!|·×÷±∓≤≥≠≈≡\d.]|d[xyztuv]\b(?![a-zA-Z])|(?!(?:and|for|the|with|from|into|is|of|to|by|as|at|on|in|or|an|if)\b)[a-zA-Z]{1,2}(?![a-zA-Z])|,(?!\s*[A-Za-z]{2,})|\s+(?=d[xyztuv]\b|[a-zA-Z](?![a-zA-Z])|\\|\d|[-+*/=<>≤≥≠≈±]))+)(?=[,.:;?!\]\s]|$)/g,
    (match, prefix, expr) => wrapMath(prefix, expr),
  );

  // 2. Set expressions & intervals with LaTeX commands:
  // e.g. D = \mathbb{R} \setminus \{1\}, S = [0; +\infty), x \in [1; 3]
  working = working.replace(
    /(^|[\s,.:;?!([])([a-zA-Z]\s*(=|\\in|∈)\s*(\[|\()[-+0-9a-zA-Z^/()_.,; \t\\+\-\\infty]+(\]|\))|D\s*=\s*\\mathbb\{R\}(?:\s*\\setminus\s*\\?\{[^}]*\\?\})?)(?=[,.:;?!\]\s]|$)/g,
    (match, prefix, expr) => wrapMath(prefix, expr),
  );

  // 3. Relations & inequalities with variable: x \le 2, x \ne -1, x \in A, x > 0
  working = working.replace(
    /(^|[\s,.:;?!([])([a-zA-Z]'?\s*(\\le|\\ge|\\neq|\\ne|\\approx|\\equiv|\\sim|\\in|\\notin|<=|>=|!=|<|>|≤|≥|≠)\s*[-+0-9a-zA-Z^/()_.,\\[\];+\\infty]+)(?=[,.:;?!\]\s]|$)/g,
    (match, prefix, expr) => wrapMath(prefix, expr),
  );

  // 4. Explicit LaTeX commands with surrounding math tokens, primes, coefficients, and operators:
  // e.g. y = \frac{2x-1}{x+1}, \vec{u} = (1; 2; -3), \Delta' = b^2 - 3ac, 2\cos^2 x - 1
  //    Stops cleanly before trailing prose words so sentences never get swallowed.
  working = working.replace(
    /(^|[\s,.:;?!([])((?:\[|\()?(?:(?:[a-zA-Z]'?(?:\([-+0-9a-zA-Z, ;_]+\))?|\d+)?\s*(?:=|<|>|<=|>=|\\le|\\ge|\\neq|\\ne|\\approx|\\equiv|\\in|\\notin|\\subset|\\subseteq|\\perp|\\parallel|≤|≥|≠)\s*)?(?:[-+]\s*|\pm\s*|\mp\s*|\d+)?\\[a-zA-Z]+'*(?:\{(?:[^{}]*|\{[^{}]*\})*\}|\[(?![^[\]\n]*\b[A-Za-z][a-z]{2,}\b)(?:[^[\]]*|\[[^[\]]*\])*\]|\((?![^()\n]*\b[A-Za-z][a-z]{2,}\b)[^()\n]*\)|\\\{|\\\}|\\[,;:! ]|\\quad|\\text\{[^}]*\}|\\iff|\\implies|\\perp|\\cdot|\\left[([{]|\\right[)\]}]|[-+*/=<>^_!|·×÷±∓≤≥≠≈≡\d'.]|d[xyztuv]\b(?![a-zA-Z])|,(?!\s*[A-Za-z]{2,})|\s+(?=d[xyztuv]\b|[a-zA-Z](?![a-zA-Z])|\\|\d|[-+*/=<>≤≥≠≈±])|(?!(?:and|for|the|with|from|into|is|of|to|by|as|at|on|in|or|an|if)\b)[a-zA-Z]{1,2}(?![a-zA-Z]))+)(?=[,.:;?!\]\s]|$)/g,
    (match, prefix, expr) => wrapMath(prefix, expr),
  );

  // 5. Algebraic equations & polynomial functions:
  // e.g. y = x^2 - 4x + 3, f(x) = x^3 - 3x + 1, f'(x) = 2x - 1, 2x - y + 5 = 0, E = mc^2
  working = working.replace(
    /(^|[\s,.:;?!([])([a-zA-Z]'?(?:\([a-zA-Z0-9+\-*/, ]+\))?\s*(=|<|>|<=|>=|\\le|\\ge|\\neq|≤|≥|≠)\s*[-+0-9a-zA-Z^/()_.,\\]*(?:(?:\^|_)[\{0-9a-zA-Z]+|\s*[-+*/]\s*[-+0-9a-zA-Z^/()_.,]+)[-+0-9a-zA-Z^/()_.,\\]*)(?=[,.:;?!\]\s]|$)/g,
    (match, prefix, expr) => {
      if (hasMixedProse(expr)) return match;
      if (/^(true|false|null|none)$/i.test(expr.trim())) return match;
      return wrapMath(prefix, expr);
    }
  );

  // 6. Limits & arrow convergence: lim_{x -> 0} f(x), R→∞, x \to 0, n \to \infty
  working = working.replace(
    /(^|[\s,.:;?!([])((?:lim_\{[^}]+\}[^\s,.:;?!]*(?:\s*[-+*/=]\s*[^\s,.:;?!]+)*)|(?:[a-zA-Z0-9Δ∆παβγθ]\s*(?:→|->|\\to|\\rightarrow)\s*[-+0-9a-zA-Z\\infty∞]+))(?=[,.:;?!\]\s]|$)/g,
    (match, prefix, expr) => wrapMath(prefix, expr),
  );

  // 7. Coordinate points: A(1; 2), B(-2; 3; 0), M(x_0; y_0), I(2; -1)
  working = working.replace(
    /(^|[\s,.:;?!([])([A-Z]\([-0-9a-zA-Z_+/.,; ]+\))(?=[,.:;?!\]\s]|$)/g,
    (match, prefix, expr) => wrapMath(prefix, expr),
  );

  // 8. Subscripts / Superscripts / Trig periods: x_1, x_2, y_{CD}, x^2, e^x, c^4, k2\pi
  working = working.replace(
    /(^|[\s,.:;?!([])([a-zA-Z0-9Δ∆παβγθ]\^(\{[^}]+\}|[0-9a-zA-Z]+)|[a-zA-Z0-9Δ∆παβγθ]_(\{[^}]+\}|[a-zA-Z0-9]+)|[kmn]?\d*\\pi)(?=[,.:;?!\]\s]|$)/g,
    (match, prefix, expr) => wrapMath(prefix, expr),
  );

  // 9. Simple variable equalities: x = 2, m = -1, y = 0
  working = working.replace(
    /(^|[\s,.:;?!([])([a-zA-Z]\s*=\s*-?\d+)(?=[,.:;?!\]\s]|$)/g,
    (match, prefix, expr) => wrapMath(prefix, expr),
  );

  // Step 3: Restore protected blocks
  working = working.replace(
    new RegExp(`${placeholderPrefix}(\\d+)${placeholderSuffix}`, "g"),
    (_, idxStr) => {
      const idx = parseInt(idxStr, 10);
      return protectedBlocks[idx] ?? "";
    },
  );

  return working;
}

/**
 * Automatically wraps bare math expressions in $ without breaking existing markup or prose text.
 */
export function autoWrapMath(text: string): string {
  if (!text) return text;

  const sanitized = sanitizeMalformedMath(text);

  // If the whole string is a pure bare formula (and not mixed prose), wrap it completely
  if (isBareFormula(sanitized)) {
    return `$${cleanLatex(sanitized)}$`;
  }

  return wrapInlineMathTokens(sanitized);
}

/** Splits a string into its plain, marked, and math parts, in order. */
export function inlineParts(text: string): InlinePart[] {
  const normalized = autoWrapMath(text);
  const parts: InlinePart[] = [];
  for (const chunk of normalized.split(INLINE_MARKS)) {
    if (chunk === "") continue;
    if (chunk.length >= 4 && chunk.startsWith("$$") && chunk.endsWith("$$")) {
      parts.push({ text: cleanLatex(chunk.slice(2, -2)), mark: "math-display" });
    } else if (chunk.length >= 4 && chunk.startsWith("\\[") && chunk.endsWith("\\]")) {
      parts.push({ text: cleanLatex(chunk.slice(2, -2)), mark: "math-display" });
    } else if (chunk.length >= 2 && chunk.startsWith("$") && chunk.endsWith("$")) {
      const inner = chunk.slice(1, -1);
      if (hasMixedProse(inner)) {
        parts.push({ text: cleanLatex(inner), mark: "math" });
      } else {
        parts.push({ text: cleanLatex(inner), mark: "math" });
      }
    } else if (chunk.length >= 4 && chunk.startsWith("\\(") && chunk.endsWith("\\)")) {
      const inner = chunk.slice(2, -2);
      parts.push({ text: cleanLatex(inner), mark: "math" });
    } else if (chunk.length > 4 && chunk.startsWith("**") && chunk.endsWith("**")) {
      parts.push({ text: chunk.slice(2, -2), mark: "bold" });
    } else if (chunk.length > 2 && chunk.startsWith("*") && chunk.endsWith("*")) {
      parts.push({ text: chunk.slice(1, -1), mark: "italic" });
    } else if (chunk.length > 2 && chunk.startsWith("`") && chunk.endsWith("`")) {
      parts.push({ text: chunk.slice(1, -1), mark: "code" });
    } else {
      parts.push({ text: chunk, mark: "plain" });
    }
  }
  return parts;
}

/** The words with the emphasis marks taken out — what the reader actually sees. */
export function plainText(text: string): string {
  return inlineParts(text)
    .map((part) => part.text)
    .join("");
}

/**
 * The same parts as HTML, for the standalone file.
 *
 * Every piece of text goes through `escape` before a tag is wrapped around it, so
 * the caller supplies its own escaping and nothing reaches the file unescaped.
 */
export function inlineHtml(text: string, escape: (value: string) => string): string {
  return inlineParts(text)
    .map((part) => {
      if (part.mark === "plain") {
        return escape(part.text);
      }
      if (part.mark === "bold") {
        return `<strong>${escape(part.text)}</strong>`;
      }
      if (part.mark === "italic") {
        return `<em>${escape(part.text)}</em>`;
      }
      if (part.mark === "code") {
        return `<code class="inline-code">${escape(part.text)}</code>`;
      }
      if (part.mark === "math") {
        try {
          return katex.renderToString(part.text, {
            displayMode: false,
            throwOnError: false,
          });
        } catch {
          return `<span class="math-fallback">${escape(part.text)}</span>`;
        }
      }
      if (part.mark === "math-display") {
        try {
          return `<div class="formula-block">${katex.renderToString(part.text, {
            displayMode: true,
            throwOnError: false,
          })}</div>`;
        } catch {
          return `<div class="formula-fallback">${escape(part.text)}</div>`;
        }
      }
      return escape(part.text);
    })
    .join("");
}
