"use client";

import { useEffect } from "react";
import { CircleX, TriangleAlert, X } from "lucide-react";
import { useCopy } from "@/i18n/provider";

const COPY = {
  en: {
    title: "Cancel lesson creation",
    bodyBefore: "The lesson is already",
    afterPercent: "\u00A0",
    bodyAfter: "complete. Are you sure you want to cancel?",
    keepCreating: "Keep creating",
    confirmCancel: "Confirm cancel",
    closeLabel: "Close",
  },
  vi: {
    title: "Hủy tạo bài",
    bodyBefore: "Bài làm đã tạo được",
    afterPercent: "",
    bodyAfter: ", bạn muốn hủy tạo chứ?",
    keepCreating: "Tiếp tục tạo",
    confirmCancel: "Xác nhận hủy",
    closeLabel: "Đóng",
  },
};

export function CancelCreationModal({
  isOpen,
  percent,
  onClose,
  onConfirm,
}: {
  isOpen: boolean;
  /** Live 0..100 generation percentage; updates in real time while modal is open. */
  percent: number;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const t = useCopy(COPY);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const clamped = Math.max(0, Math.min(100, Math.round(percent)));

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="cancel-creation-title"
      aria-describedby="cancel-creation-desc"
      onClick={onClose}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-ink-950/70 p-4 backdrop-blur-sm animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-2xl border border-ink-700 bg-ink-900 shadow-2xl animate-in zoom-in-95 duration-150"
      >
        {/* Top Header */}
        <div className="flex items-center justify-between gap-3 border-b border-ink-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-ember-500/35 bg-ember-500/15 text-ember-400">
              <TriangleAlert className="h-4 w-4" />
            </span>
            <h3
              id="cancel-creation-title"
              className="text-base font-bold text-mist-50"
            >
              {t.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.closeLabel}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-mist-400 transition-colors hover:bg-ink-800 hover:text-mist-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body with live percentage */}
        <div className="space-y-4 px-5 py-5">
          <p
            id="cancel-creation-desc"
            className="text-sm leading-relaxed text-mist-200"
          >
            {t.bodyBefore}{" "}
            <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
              {clamped}%
            </span>
            {t.afterPercent}
            {t.bodyAfter}
          </p>

          <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-brand-400 to-sky-300 transition-[width] duration-300"
              style={{ width: `${Math.max(2, clamped)}%` }}
            />
          </div>
        </div>

        {/* Bottom Actions */}
        <div className="flex items-center justify-end gap-2.5 border-t border-ink-800 bg-ink-950/40 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-ink-700 bg-ink-850 px-4 py-2 text-xs font-semibold text-mist-200 transition-colors hover:bg-ink-800 hover:text-mist-50 cursor-pointer"
          >
            {t.keepCreating}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="inline-flex items-center gap-1.5 rounded-xl border border-ember-500/50 bg-ember-500 px-4 py-2 text-xs font-bold text-white shadow-md shadow-ember-500/20 transition-all hover:brightness-110 active:scale-95 cursor-pointer"
          >
            <CircleX className="h-3.5 w-3.5" />
            <span>{t.confirmCancel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
