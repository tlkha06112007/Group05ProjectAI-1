# NarraEdu Evaluation Evidence (`docs/evaluation/`)

This directory contains the reproducible evaluation scripts, raw logs, and chart outputs supporting **Chapter 8 (Testing)** and **Chapter 9 (Evaluation)** of the CSC10014 Final Report.

## Directory Map

| Report Section | Deliverable | Files | Headline Measured Result |
| :--- | :--- | :--- | :--- |
| **8.3 Test Cases** | Functional, boundary & security suite (Table 8.3) | `test_cases.csv` | **15/15 Pass** (`100%`) via `scripts/run-functional-tests.mjs` |
| **9.4 Latency** | 50-request benchmark on AI Tutor Chat (Table 9.5 & Figure 9.1) | `latency_test.py`, `latency_results.csv`, `latency_histogram.png` | `50/50` HTTP `200`, **`p50 = 1.83 s`**, **`p95 = 54.78 s`** (Target `< 3 s` → *Not met* due to free-tier `8,000 TPM` `TokenPacer` throttling) |
| **9.5 Security** | 20 non-destructive Red-Team attacks (Table 9.6) | `red_team_test.py`, `red_team_results.csv` | **20/20 Blocked (`100.0%`)** (Target `≥ 90%` → *Met*) |
| **9.6 AI Quality** | Fixed 30-item eval set (Quiz, Flashcards, Tutor Chat) + Error Analysis (Table 9.7) | `ai_quality_eval.csv` | **23/30 = `76.7%`** (`70%` Quiz, `80%` Flashcards, `80%` Chat; Target `≥ 90%` → *Not met*) |

## How to Reproduce

Start the local NarraEdu server in `EdusGPT-main/`:

```powershell
npm run dev
```

In a second terminal inside `EdusGPT-main/`:

```powershell
# Section 8.3: Functional & security tests (15 test cases)
node scripts/run-functional-tests.mjs

# Section 9.4: 50-request AI Tutor Chat latency benchmark + histogram
python docs/evaluation/latency_test.py
# Or redraw histogram from existing CSV without calling API:
python docs/evaluation/latency_test.py --plot-only

# Section 9.5: 20-attack Red-Team evaluation
python docs/evaluation/red_team_test.py
```
