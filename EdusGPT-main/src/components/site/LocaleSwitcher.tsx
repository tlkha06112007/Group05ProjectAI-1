"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Globe } from "lucide-react";
import { useLang, useSetLang, LANG_LABEL, LANGS, type Lang } from "@/i18n/provider";

/**
 * Single-box language switcher that displays the active language and toggles
 * a compact, equal-width dropdown menu of remaining languages on click.
 */
export function LocaleSwitcher({ compact = false }: { compact?: boolean }) {
  const lang = useLang();
  const setLang = useSetLang();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("pointerdown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  if (compact) {
    const next = lang === "en" ? "vi" : "en";
    return (
      <button
        type="button"
        onClick={() => setLang(next)}
        className="btn-ghost px-3 py-1.5 text-xs"
        title={`Switch to ${LANG_LABEL[next].own}`}
      >
        {LANG_LABEL[next].own}
      </button>
    );
  }

  const otherLangs = LANGS.filter((item) => item !== lang);

  const handleSelect = (next: Lang) => {
    setLang(next);
    setOpen(false);
  };

  return (
    <div ref={rootRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Language / Ngôn ngữ"
        className={`inline-flex h-8 w-[122px] items-center justify-between gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
          open
            ? "border-brand-500 bg-ink-900 text-mist-50"
            : "border-ink-800 bg-ink-850/80 text-mist-100 hover:border-brand-500/60 dark:border-ink-700 dark:bg-ink-900"
        }`}
      >
        <span className="flex items-center gap-1.5 min-w-0">
          <Globe className="h-3.5 w-3.5 shrink-0 text-brand-400" />
          <span className="truncate">{LANG_LABEL[lang].own}</span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-mist-400 transition-transform duration-150 ${
            open ? "rotate-180 text-brand-400" : ""
          }`}
        />
      </button>

      {open ? (
        <div
          role="listbox"
          aria-label="Select language / Chọn ngôn ngữ"
          className="absolute inset-x-0 top-full z-50 mt-1.5 overflow-hidden rounded-lg border border-ink-800 bg-ink-900 p-1 shadow-lg dark:border-ink-700"
        >
          {otherLangs.map((item) => (
            <button
              key={item}
              type="button"
              role="option"
              aria-selected={false}
              onClick={() => handleSelect(item)}
              className="flex w-full items-center gap-1.5 rounded-md px-1.5 py-1.5 text-left text-xs font-medium text-mist-200 transition-colors hover:bg-brand-500/15 hover:text-mist-50"
            >
              <Globe className="h-3.5 w-3.5 shrink-0 text-mist-400" />
              <span className="truncate">{LANG_LABEL[item].own}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
