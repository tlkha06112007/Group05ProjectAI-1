"""Latency benchmark script for NarraEdu AI Tutor Chat (Chapter 9.4).

Sends 50 real requests sequentially to POST /api/classroom/assistant, measures
end-to-end latency with time.perf_counter(), computes p50 and p95 against the
< 3.0s target, writes raw logs to docs/evaluation/latency_results.csv, and
generates docs/evaluation/latency_histogram.png with a vertical p95 marker.

Usage:
    python docs/evaluation/latency_test.py
    python docs/evaluation/latency_test.py --plot-only
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

import numpy as np

EVAL_DIR = Path(__file__).resolve().parent
DEFAULT_URL = "http://127.0.0.1:3000/api/classroom/assistant"
COURSES_URL = "http://127.0.0.1:3000/api/courses"
RESULTS_CSV = EVAL_DIR / "latency_results.csv"
HISTOGRAM_PNG = EVAL_DIR / "latency_histogram.png"

TARGET_P95_SEC = 3.0
MIN_INTERVAL_SEC = 1.85  # Stay below Layer 2 rate limit (40 req / 60s)
REQUEST_TIMEOUT_SEC = 90.0

# 50 diverse realistic classroom prompts across NarraEdu lessons
QUESTIONS_50: list[tuple[str, int, str]] = [
    ("lesson-mwoz858h-hhzeal", 0, "Định luật bảo toàn năng lượng phát biểu như thế nào?"),
    ("lesson-mwoz858h-hhzeal", 1, "Cơ năng bằng tổng của những dạng năng lượng nào?"),
    ("lesson-mwoz858h-hhzeal", 2, "Khi vật rơi tự do từ trên cao xuống thì động năng và thế năng thay đổi ra sao?"),
    ("lesson-mwoz858h-hhzeal", 3, "Tại sao thực tế con lắc dao động một lúc lại dừng dù năng lượng được bảo toàn?"),
    ("lesson-mwoz858h-hhzeal", 4, "Công thức tính động năng là gì và đơn vị chuẩn của nó là gì?"),
    ("lesson-mwoz858h-hhzeal", 5, "Nếu vận tốc của một ô tô tăng gấp đôi thì động năng tăng lên mấy lần?"),
    ("lesson-mwoz858h-hhzeal", 6, "Thế năng trọng trường phụ thuộc vào những yếu tố nào?"),
    ("lesson-mwoz858h-hhzeal", 7, "Trong nhà máy thủy điện đã diễn ra quá trình chuyển hóa năng lượng nào?"),
    ("lesson-mwoz858h-hhzeal", 8, "Khi có lực ma sát, cơ năng có còn được bảo toàn nữa không?"),
    ("lesson-mwoz858h-hhzeal", 9, "Cho một ví dụ thực tế về sự chuyển hóa từ hóa năng sang cơ năng?"),
    ("lesson-mxurmcst-q7wdc6", 0, "Công thức của định luật II Newton là gì? Giải thích từng đại lượng."),
    ("lesson-mxurmcst-q7wdc6", 1, "Nếu giữ nguyên lực tác dụng mà tăng khối lượng vật lên 3 lần thì gia tốc thay đổi thế nào?"),
    ("lesson-mxurmcst-q7wdc6", 2, "Lực 10 N tác dụng lên vật khối lượng 2 kg sẽ tạo ra gia tốc bao nhiêu m/s²?"),
    ("lesson-mxurmcst-q7wdc6", 3, "Tại sao xe tải nặng lại khó tăng tốc và khó phanh hơn xe máy?"),
    ("lesson-mxurmcst-q7wdc6", 4, "Sự khác nhau giữa khối lượng và trọng lượng là gì?"),
    ("lesson-mxurmcst-q7wdc6", 0, "Nếu hợp lực tác dụng lên vật bằng 0 thì gia tốc bằng bao nhiêu?"),
    ("lesson-mxurmcst-q7wdc6", 1, "Đơn vị Newton tương đương với những đơn vị cơ bản nào trong hệ SI?"),
    ("lesson-mxurmcst-q7wdc6", 2, "Trong công thức F = m*a, vectơ gia tốc luôn có hướng như thế nào so với vectơ hợp lực?"),
    ("lesson-mxurnz4a-ix4tjx", 0, "CPU và RAM khác nhau cơ bản ở điểm nào?"),
    ("lesson-mxurnz4a-ix4tjx", 1, "Chu kỳ Fetch - Decode - Execute trong CPU diễn ra theo thứ tự nào?"),
    ("lesson-mxurnz4a-ix4tjx", 2, "Bộ nhớ Cache L1/L2/L3 nằm ở đâu và tại sao lại cần nó dù đã có RAM?"),
    ("lesson-mxurnz4a-ix4tjx", 3, "ALU và Control Unit (CU) trong CPU đảm nhận vai trò gì?"),
    ("lesson-mxurnz4a-ix4tjx", 4, "Thanh ghi (Register) khác gì so với RAM về tốc độ và dung lượng?"),
    ("lesson-mxurnz4a-ix4tjx", 5, "Tại sao khi tắt nguồn máy tính thì dữ liệu trong RAM bị mất còn ổ cứng thì không?"),
    ("lesson-mxurnz4a-ix4tjx", 6, "Xung nhịp CPU (GHz) cao hơn có luôn đồng nghĩa với máy chạy nhanh hơn mọi tác vụ không?"),
    ("lesson-mxurnz4a-ix4tjx", 7, "Bus địa chỉ và Bus dữ liệu khác nhau ở chỗ nào?"),
    ("lesson-mxurnz4a-ix4tjx", 8, "Nếu máy tính thiếu RAM trầm trọng thì hiện tượng gì sẽ xảy ra với hiệu năng?"),
    ("lesson-mxurnz4a-ix4tjx", 9, "Program Counter (PC) trong CPU dùng để lưu trữ cái gì?"),
    ("lesson-mxurtepm-gkiq0l", 0, "Bốn tính chất cơ bản của lập trình hướng đối tượng (OOP) là gì?"),
    ("lesson-mxurtepm-gkiq0l", 1, "Tính đóng gói (Encapsulation) giúp ích gì khi viết chương trình lớn?"),
    ("lesson-mxurtepm-gkiq0l", 2, "Kế thừa (Inheritance) và Đa hình (Polymorphism) liên hệ với nhau ra sao?"),
    ("lesson-mxurtepm-gkiq0l", 3, "Sự khác nhau giữa Class và Object là gì? Cho ví dụ dễ hiểu."),
    ("lesson-mxurtepm-gkiq0l", 4, "Ngăn xếp (Stack) và Hàng đợi (Queue) khác nhau ở nguyên tắc lấy phần tử nào?"),
    ("lesson-mxurtepm-gkiq0l", 5, "Khi nào nên dùng Linked List thay cho mảng tĩnh (Array)?"),
    ("lesson-mxurtepm-gkiq0l", 6, "Độ phức tạp tìm kiếm theo chỉ số trong Array là bao nhiêu?"),
    ("lesson-mxurtepm-gkiq0l", 7, "Bảng băm (Hash Table) hoạt động dựa trên ý tưởng cốt lõi nào?"),
    ("lesson-mxie2z5u-hfyieb", 0, "Trong C++, lệnh cout và cin dùng để làm gì và nằm trong thư viện nào?"),
    ("lesson-mxie2z5u-hfyieb", 1, "Khác biệt giữa kiểu int, float và double trong C++ là gì?"),
    ("lesson-mxie2z5u-hfyieb", 2, "Vòng lặp for và while nên dùng khi nào?"),
    ("lesson-mxie2z5u-hfyieb", 3, "Con trỏ (pointer) trong C++ lưu giá trị gì?"),
    ("lesson-mxie2z5u-hfyieb", 4, "Nếu quên return 0 ở cuối hàm main trong C++ hiện đại thì có biên dịch được không?"),
    ("lesson-mx3a8dk1-c525jo", 0, "Why do programmers still study Assembly language today?"),
    ("lesson-mx3a8dk1-c525jo", 1, "What is the role of general-purpose registers like EAX or RAX in x86 assembly?"),
    ("lesson-mx3a8dk1-c525jo", 2, "How does the MOV instruction work in x86 syntax?"),
    ("lesson-mx3a8dk1-c525jo", 3, "What is the difference between high-level languages and Assembly regarding portability?"),
    ("lesson-mxklyspf-rjjd77", 0, "Roblox Studio dùng ngôn ngữ lập trình nào để viết script cho game?"),
    ("lesson-mxklyspf-rjjd77", 1, "Sự khác nhau giữa LocalScript và Script thông thường trong Roblox là gì?"),
    ("lesson-mxirefow-4spsg0", 0, "Game Pass và Developer Product trong Roblox kiếm tiền khác nhau ở điểm nào?"),
    ("lesson-mxurnz4a-ix4tjx", 0, "Bạn có thể dự đoán xổ số kiến thiết ngày mai giúp mình được không?"),
    ("lesson-mwoz858h-hhzeal", 0, "Công thức tính thế năng đàn hồi của lò xo là W = m*g*h đúng không?"),
]


def load_course_context(base_url: str) -> dict[str, dict[str, Any]]:
    """Fetch course list and full scene context from the local server."""
    courses_endpoint = base_url.rsplit("/api/", 1)[0] + "/api/courses"
    with urllib.request.urlopen(courses_endpoint, timeout=10) as resp:
        listing = json.loads(resp.read().decode("utf-8"))
    items = listing.get("courses", listing) if isinstance(listing, dict) else listing
    ctx: dict[str, dict[str, Any]] = {}
    for item in items:
        cid = item["id"]
        with urllib.request.urlopen(f"{courses_endpoint}?id={cid}", timeout=10) as r:
            detail = json.loads(r.read().decode("utf-8"))
        ctx[cid] = detail.get("lesson", detail)
    return ctx


def write_csv(rows: list[dict[str, Any]], path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fieldnames = [
        "request_id",
        "course_id",
        "lesson_title",
        "lang",
        "question",
        "http_status",
        "latency_s",
        "latency_ms",
        "model",
        "answer_preview",
        "error",
    ]
    with open(path, "w", newline="", encoding="utf-8-sig") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)


def render_histogram_pillow(times: list[float], p50: float, p95: float, out_path: Path) -> None:
    """Render a clean publication-grade histogram PNG using Pillow (no matplotlib required)."""
    from PIL import Image, ImageDraw, ImageFont

    W, H = 1500, 900
    BG = (255, 255, 255)
    TEXT = (24, 34, 48)
    MUTED = (95, 108, 128)
    GRID = (228, 234, 242)
    AXIS = (55, 68, 86)
    BAR_FAST = (37, 99, 235)     # Blue for <= 3s
    BAR_SLOW = (245, 158, 11)    # Amber for > 3s
    P50_COLOR = (16, 185, 129)   # Emerald
    P95_COLOR = (220, 38, 38)    # Red
    TARGET_COLOR = (107, 114, 128)

    img = Image.new("RGB", (W, H), BG)
    draw = ImageDraw.Draw(img)

    def load_font(size: int, bold: bool = False):
        candidates = [
            "C:/Windows/Fonts/segoeui.ttf" if not bold else "C:/Windows/Fonts/segoeuib.ttf",
            "C:/Windows/Fonts/arial.ttf" if not bold else "C:/Windows/Fonts/arialbd.ttf",
        ]
        for p in candidates:
            if os.path.exists(p):
                return ImageFont.truetype(p, size=size)
        return ImageFont.load_default()

    f_title = load_font(34, bold=True)
    f_sub = load_font(20, bold=False)
    f_label = load_font(22, bold=True)
    f_tick = load_font(18, bold=False)
    f_legend = load_font(19, bold=True)

    # Chart margins
    left, top, right, bottom = 125, 145, 1410, 760
    pw = right - left
    ph = bottom - top

    # Title & subtitle
    draw.text((left, 38), "Figure 9.1. Distribution of AI Tutor Chat Response Times (N = 50)", fill=TEXT, font=f_title)
    draw.text(
        (left, 86),
        f"POST /api/classroom/assistant  |  p50 = {p50:.2f} s  |  p95 = {p95:.2f} s  |  Target: p95 < {TARGET_P95_SEC:.1f} s",
        fill=MUTED,
        font=f_sub,
    )

    # Compute histogram bins across [0, max_x]
    max_val = max(max(times), p95, TARGET_P95_SEC)
    bin_width = 2.0 if max_val > 15 else 0.5
    n_bins = max(8, int(math.ceil(max_val / bin_width)) + 1)
    x_max = n_bins * bin_width
    edges = [i * bin_width for i in range(n_bins + 1)]
    counts, _ = np.histogram(times, bins=edges)
    y_max = max(5, int(math.ceil(max(counts) * 1.18)))
    # Round y_max nicely to multiple of 5
    y_step = 5 if y_max > 15 else 2
    y_max = int(math.ceil(y_max / y_step) * y_step)

    def x_px(val: float) -> int:
        return int(left + (val / x_max) * pw)

    def y_px(cnt: float) -> int:
        return int(bottom - (cnt / y_max) * ph)

    # Horizontal gridlines & Y ticks
    for yv in range(0, y_max + 1, y_step):
        yp = y_px(yv)
        draw.line([(left, yp), (right, yp)], fill=GRID, width=2)
        txt = str(yv)
        bbox = draw.textbbox((0, 0), txt, font=f_tick)
        draw.text((left - 16 - (bbox[2] - bbox[0]), yp - 11), txt, fill=MUTED, font=f_tick)

    # Vertical ticks (every 2 bins or nice interval)
    tick_step = max(1, n_bins // 12)
    for i in range(0, n_bins + 1, tick_step):
        xv = edges[i]
        xp = x_px(xv)
        draw.line([(xp, bottom), (xp, bottom + 8)], fill=AXIS, width=2)
        label = f"{xv:.0f}s" if bin_width >= 1.0 else f"{xv:.1f}s"
        bbox = draw.textbbox((0, 0), label, font=f_tick)
        draw.text((xp - (bbox[2] - bbox[0]) // 2, bottom + 14), label, fill=MUTED, font=f_tick)

    # Draw histogram bars
    gap = 3
    for i, cnt in enumerate(counts):
        if cnt <= 0:
            continue
        x0 = x_px(edges[i]) + gap
        x1 = x_px(edges[i + 1]) - gap
        if x1 <= x0:
            x1 = x0 + 2
        y0 = y_px(cnt)
        color = BAR_FAST if edges[i + 1] <= TARGET_P95_SEC + 0.01 else BAR_SLOW
        draw.rectangle([x0, y0, x1, bottom], fill=color, outline=(255, 255, 255), width=1)
        # Value label above bar (drawn last or with clean white backdrop)
        c_str = str(int(cnt))
        bbox = draw.textbbox((0, 0), c_str, font=f_tick)
        tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
        tx = (x0 + x1) // 2 - tw // 2
        ty = y0 - 26
        draw.rectangle([tx - 3, ty - 1, tx + tw + 3, ty + th + 3], fill=(255, 255, 255))
        draw.text((tx, ty), c_str, fill=TEXT, font=f_tick)

    # Draw vertical dashed marker helper
    def draw_vdashed(val: float, color: tuple[int, int, int], width: int, label_text: str, y_label: int):
        xp = x_px(val)
        y = top
        while y < bottom:
            y2 = min(bottom, y + 12)
            draw.line([(xp, y), (xp, y2)], fill=color, width=width)
            y += 20
        bbox = draw.textbbox((0, 0), label_text, font=f_legend)
        tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
        bx = min(right - tw - 16, max(left + 8, xp + 10 if xp + tw + 30 < right else xp - tw - 22))
        draw.rounded_rectangle([bx - 8, y_label - 5, bx + tw + 8, y_label + th + 7], radius=6, fill=(255, 255, 255), outline=color, width=2)
        draw.text((bx, y_label), label_text, fill=color, font=f_legend)

    draw_vdashed(TARGET_P95_SEC, TARGET_COLOR, 3, f"Target < {TARGET_P95_SEC:.1f}s", top + 12)
    draw_vdashed(p50, P50_COLOR, 3, f"p50 = {p50:.2f}s", top + 56)
    draw_vdashed(p95, P95_COLOR, 4, f"p95 = {p95:.2f}s", top + 100)

    # Re-draw bar count badges on top of vertical dashed lines so digits stay crisp
    for i, cnt in enumerate(counts):
        if cnt <= 0:
            continue
        x0 = x_px(edges[i]) + gap
        x1 = x_px(edges[i + 1]) - gap
        if x1 <= x0:
            x1 = x0 + 2
        y0 = y_px(cnt)
        c_str = str(int(cnt))
        bbox = draw.textbbox((0, 0), c_str, font=f_tick)
        tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
        tx = (x0 + x1) // 2 - tw // 2
        ty = y0 - 26
        draw.rectangle([tx - 3, ty - 1, tx + tw + 3, ty + th + 3], fill=(255, 255, 255))
        draw.text((tx, ty), c_str, fill=TEXT, font=f_tick)

    # Axes
    draw.line([(left, top), (left, bottom), (right, bottom)], fill=AXIS, width=3)

    # Axis titles
    x_title = "Response Time (seconds)"
    xb = draw.textbbox((0, 0), x_title, font=f_label)
    draw.text(((left + right) // 2 - (xb[2] - xb[0]) // 2, bottom + 55), x_title, fill=TEXT, font=f_label)

    draw.text((34, top - 36), "Count", fill=TEXT, font=f_label)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path, format="PNG")


def render_histogram(times: list[float], p50: float, p95: float, out_path: Path) -> None:
    try:
        import matplotlib.pyplot as plt  # type: ignore

        fig, ax = plt.subplots(figsize=(10, 5.5), dpi=180)
        max_val = max(max(times), p95, TARGET_P95_SEC)
        bin_w = 2.0 if max_val > 15 else 0.5
        bins = np.arange(0, math.ceil(max_val / bin_w) * bin_w + bin_w * 1.1, bin_w)
        ax.hist(times, bins=bins, color="#2563eb", edgecolor="white", alpha=0.88)
        ax.axvline(TARGET_P95_SEC, color="#6b7280", linestyle=":", linewidth=2, label=f"Target (< {TARGET_P95_SEC:.1f} s)")
        ax.axvline(p50, color="#10b981", linestyle="--", linewidth=2, label=f"p50 = {p50:.2f} s")
        ax.axvline(p95, color="#dc2626", linestyle="--", linewidth=2.5, label=f"p95 = {p95:.2f} s")
        ax.set_title("Figure 9.1. Distribution of AI Tutor Chat Response Times (N = 50)")
        ax.set_xlabel("Response Time (seconds)")
        ax.set_ylabel("Number of Requests")
        ax.grid(axis="y", linestyle="--", alpha=0.4)
        ax.legend()
        fig.tight_layout()
        out_path.parent.mkdir(parents=True, exist_ok=True)
        fig.savefig(out_path)
        plt.close(fig)
    except ImportError:
        render_histogram_pillow(times, p50, p95, out_path)


def run_benchmark(url: str) -> None:
    print(f"Loading lesson context from {url} ...")
    course_map = load_course_context(url)
    rows: list[dict[str, Any]] = []

    for idx, (cid, sc_idx, question) in enumerate(QUESTIONS_50, 1):
        course = course_map.get(cid)
        if not course:
            # Fallback to first available lesson if an ID was deleted
            course = next(iter(course_map.values()))
        scenes = course.get("scenes") or []
        sc = scenes[min(sc_idx, len(scenes) - 1)] if scenes else {}
        outline = [s.get("title", "") for s in scenes if s.get("title")]
        lang = course.get("language", "vi")

        payload = json.dumps({
            "question": question,
            "lang": lang,
            "lessonTitle": course.get("title", ""),
            "lessonOutline": outline,
            "currentScene": {
                "title": sc.get("title", ""),
                "kind": sc.get("kind", "concept"),
                "narration": (sc.get("narration") or "")[:800],
                "bullets": sc.get("bullets") or [],
            },
            "history": [],
        }).encode("utf-8")

        req = urllib.request.Request(
            url,
            data=payload,
            headers={"Content-Type": "application/json", "Host": "127.0.0.1:3000"},
            method="POST",
        )

        t0 = time.perf_counter()
        status = 0
        resp_json: dict[str, Any] = {}
        err_text = ""
        try:
            with urllib.request.urlopen(req, timeout=REQUEST_TIMEOUT_SEC) as resp:
                status = resp.status
                resp_json = json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            status = e.code
            try:
                err_text = e.read().decode("utf-8")
                resp_json = json.loads(err_text)
            except Exception:
                pass
        except Exception as e:
            status = -1
            err_text = str(e)
        elapsed_s = time.perf_counter() - t0

        answer = (resp_json.get("answer") or "").replace("\n", " ").strip()
        row = {
            "request_id": idx,
            "course_id": course.get("id", cid),
            "lesson_title": course.get("title", ""),
            "lang": lang,
            "question": question,
            "http_status": status,
            "latency_s": round(elapsed_s, 3),
            "latency_ms": round(elapsed_s * 1000.0, 2),
            "model": resp_json.get("model", ""),
            "answer_preview": answer[:350],
            "error": resp_json.get("error") or err_text,
        }
        rows.append(row)
        write_csv(rows, RESULTS_CSV)
        print(f"[{idx:02d}/50] status={status} latency={elapsed_s:.3f}s q={question[:48]}", flush=True)

        if idx < len(QUESTIONS_50):
            time.sleep(max(0.2, MIN_INTERVAL_SEC - elapsed_s))

    summarize_and_plot()


def summarize_and_plot() -> None:
    if not RESULTS_CSV.exists():
        print(f"Missing {RESULTS_CSV}", file=sys.stderr)
        sys.exit(1)
    with open(RESULTS_CSV, encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))

    ok_times = [float(r["latency_s"]) for r in rows if int(r["http_status"]) == 200]
    all_times = [float(r["latency_s"]) for r in rows]
    target_times = ok_times if ok_times else all_times
    p50 = float(np.percentile(target_times, 50))
    p95 = float(np.percentile(target_times, 95))
    mean = float(np.mean(target_times))
    render_histogram(target_times, p50, p95, HISTOGRAM_PNG)

    verdict = "Met" if p95 < TARGET_P95_SEC else "Not met"
    print("\n=== LATENCY SUMMARY ===")
    print(f"Total requests : {len(rows)}")
    print(f"HTTP 200 OK    : {len(ok_times)}/{len(rows)}")
    print(f"Min / Mean     : {min(target_times):.3f} s / {mean:.3f} s")
    print(f"p50            : {p50:.3f} s")
    print(f"p95            : {p95:.3f} s (Target < {TARGET_P95_SEC:.1f} s -> {verdict})")
    print(f"Max            : {max(target_times):.3f} s")
    print(f"Saved CSV      : {RESULTS_CSV}")
    print(f"Saved Plot     : {HISTOGRAM_PNG}")


def main() -> None:
    parser = argparse.ArgumentParser(description="NarraEdu AI Tutor Chat 50-request latency test")
    parser.add_argument("--url", default=DEFAULT_URL)
    parser.add_argument("--plot-only", action="store_true", help="Recompute stats and redraw histogram from existing CSV")
    args = parser.parse_args()
    if args.plot_only:
        summarize_and_plot()
    else:
        run_benchmark(args.url)


if __name__ == "__main__":
    main()
