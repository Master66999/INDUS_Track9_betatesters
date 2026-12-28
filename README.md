# PrismBench Arena v2 — Track 09 (Beta Testers OS)

A flagship **Cyber-Lab Telemetry Observatory** for stress-testing Sarvam flagship models, Token Factory beta endpoints, and **any unreleased early-access model ID** side by side — now upgraded to **v2 OS standard** with **SQLite WAL + FTS5 persistence**, **Batch Torture-Test Suite Runner**, **Token-Diff & JSON Schema Comparator**, **Elo / P95 Latency Analytics**, **Sarvam Prism calibrated rubric judging**, **Obsidian Carbon / Clean Lab Paper** dual-theme toggle, and a `⌘K` Command Palette.

## System Architecture

```mermaid
flowchart LR
    U["Beta Tester Observatory<br/>6 Workspaces + ⌘K Palette<br/>Obsidian / Paper Theme"] -->|REST JSON| F["FastAPI Orchestrator<br/>127.0.0.1:8009"]
    F -->|ThreadPoolExecutor| M1["sarvam-105b / conversations"]
    F -->|ThreadPoolExecutor| M2["Token Factory Betas<br/>glm5.3 · gemma4 · qwen38 · deepseekv4.1"]
    F -->|ThreadPoolExecutor| M3["Custom Unreleased Model IDs<br/>(custom_models table)"]
    M1 & M2 & M3 -->|Latency · tok/s · HTTP · JSON| E["Metric Enricher + Diff Engine"]
    E --> DB[("SQLite WAL + FTS5<br/>prismbench.db")]
    U -->|POST /api/judge| P["Sarvam Prism<br/>decisions.create"]
    P -.->|Graceful fallback| FB["sarvam-105b JSON Rubric"]
    P & FB -->|Verdicts & Elo Updates| DB
    DB --> AN["Analytics Engine<br/>Elo · P95 · Heatmap · CSV"]
    DB --> EX["Feedback Composer<br/>.md / .json Reports"]
```

## Database ER Overview (`prismbench.db`, SQLite WAL + FTS5)

```mermaid
erDiagram
    TEST_SUITES ||--o{ BENCHMARK_RUNS : "optional suite_id"
    BENCHMARK_RUNS ||--o{ MODEL_RESULTS : "has cells"
    BENCHMARK_RUNS ||--o{ JUDGE_VERDICTS : "judged by"
    BENCHMARK_RUNS {
        int id PK
        string run_uid UK
        string prompt
        string reasoning_effort
        float avg_latency_ms
        string created_at
    }
    MODEL_RESULTS {
        int id PK
        int run_id FK
        string model_id
        string status "ok | error"
        int http_code
        float latency_ms
        float tokens_per_sec
        int json_valid
        int flagged_bug
        string bug_note
    }
    JUDGE_VERDICTS {
        int id PK
        int run_id FK
        string winner_model
        float accuracy_prob
        string indic_tier
        string judge_source "sarvam-prism | sarvam-105b-fallback"
    }
    CUSTOM_MODELS {
        int id PK
        string model_id UK
        string display_name
        string tier_note
    }
    FEEDBACK_REPORTS {
        int id PK
        string title
        string tags_json
        string markdown_body
    }
```

- **Auto-seeded on startup**:
  - **4 built-in torture-test suites** (*Indic Nuance & Idioms*, *Strict JSON & Tool-Calling*, *Reasoning & Paradoxes*, *Adversarial Safety & Prompt Injection*)
  - **3 baseline benchmark runs** across `sarvam-105b`, `sarvam-105b-conversations`, `glm5.3-flash`, `gemma4`, `qwen38-27b`, and `deepseekv4.1-flash-1017` (including realistic JSON escaping failure, HTTP 404 gate isolation, bug flags, and both `sarvam-prism` and `sarvam-105b-fallback` verdicts!)
  - **`bench_fts` FTS5 index**: full-text search across prompts, model outputs, error messages, bug notes, test suites, and feedback reports.

## 6 Cyber-Lab Observatory Workspaces

1. **Live Arena Console** — 1-click torture-test presets, `reasoning_effort` / temperature / max-token controls, parallel execution, custom unreleased model slot manager (DB-backed), reasoning trace inspector, inline `🐞 FLAG BUG` persistence, and automated **Sarvam Prism** judge.
2. **Torture-Test Suites & Batch Runner** — browse built-in & create custom multi-prompt suites, launch `/api/suite-run` across selected models, and inspect the live **Prompt × Model Pass-Rate Matrix**.
3. **Side-by-Side Diff Lab** — select any two model outputs from a run for synchronized line-level or word-level diff (`emerald` insertions, `crimson` deletions) plus automatic **RFC-8259 JSON Schema Validator & Key Diff**.
4. **Model Leaderboard & Telemetry** — Elo/win-rate crown table, custom SVG **Avg vs P95 Latency** bars, SVG **Tokens/sec** bars, error-rate & HTTP gate breakdown cards, judge source split, **16-week eval activity heatmap**, and raw CSV export.
5. **Run History Archive (FTS5)** — instant full-text search across prompts/outputs/errors, suite/bug/error filters, and one-click **Inspect**, **Diff**, **Re-run**, or **Delete**.
6. **Sarvam Feedback Composer** — auto-aggregates flagged bugs, HTTP errors, and Prism verdicts into a paste-ready Markdown report, persisted in `feedback_reports` with `.md` / `.json` downloads.

Plus **`⌘K` Command Palette** (FTS5 search + workspace/theme jump actions) and **Obsidian Carbon (Dark) / Clean Lab Paper (Light)** theme toggle!

## Sarvam Product Matrix

| Product | SDK / Endpoint | Role in PrismBench Arena v2 |
| --- | --- | --- |
| **Token Factory / Beta Models** | `client.chat.completions_v2(model=..., reasoning_effort=...)` | Parallel benchmarking across `sarvam-105b`, `sarvam-105b-conversations`, `glm5.3-flash`, `gemma4`, `qwen38-27b`, `deepseekv4.1-flash-1017`, `deepseekv4.1-flash-1017-interactive`, plus custom unreleased IDs. |
| **Sarvam Prism** | `client.decisions.create(model="sarvam-prism", ...)` | Calibrated rubric judge returning `accuracy_pass` (`noul`), `winner_pick` (`choice`), and `indic_nuance` (`score`) with automatic `sarvam-105b` JSON fallback. |
| **Indic Evaluation Suites** | 4 built-in + custom suites | Hinglish sarcasm, Tamil idioms, Devanagari math, Bengaluru Kannadish Bulbul-ready checklists, strict JSON escaping, logic paradoxes, and prompt-injection defense. |

## Custom Unreleased Beta Model Guide

1. In **Live Arena**, type any unreleased or early-access model ID into the **BETA SLOT** field (e.g., `sarvam-next-preview`).
2. Click **+ ADD MODEL SLOT** (or press `Enter`). It persists in SQLite `custom_models` across restarts.
3. If the API key is not allow-listed for that ID, the observatory isolates the failure with its exact HTTP code and diagnostic hint without interrupting other parallel models.

## API Endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Status, `api_key_configured` flag (never key value), models, presets, DB counts |
| `GET` | `/api/overview` | Full dashboard snapshot (summary KPIs, models, suites, recent runs, flagged bugs, settings) |
| `GET` / `POST` | `/api/runs`, `/api/runs/{id}` (`GET`/`DELETE`) | List, inspect, or delete persisted benchmark runs |
| `POST` | `/api/arena-run` | Run prompt across models in parallel (`ThreadPoolExecutor`) & persist to SQLite |
| `POST` | `/api/suite-run` | Execute entire multi-prompt suite across selected models & return pass-rate matrix |
| `GET` / `POST` / `PUT` / `DELETE` | `/api/suites`, `/api/suites/{id}` | Full CRUD for torture-test suites (built-ins protected) |
| `GET` / `POST` / `DELETE` | `/api/custom-models`, `/api/custom-models/{id}` | Manage custom unreleased beta model slots |
| `POST` | `/api/judge` | Run Sarvam Prism rubric judge (or 105B fallback) & persist verdict |
| `POST` | `/api/results/{id}/flag` | Toggle `flagged_bug` & `bug_note` on a model result (re-indexed in FTS5) |
| `GET` / `POST` | `/api/diff` | Word/line diff comparator + RFC-8259 JSON schema key diff |
| `GET` | `/api/analytics` | Elo leaderboard, avg/p95 latency, tok/s, error codes, judge split, 16-week heatmap |
| `GET` | `/api/search?q=` | SQLite FTS5 search across prompts, outputs, errors, bug notes, suites & reports |
| `GET` / `POST` / `DELETE` | `/api/feedback-reports`, `/api/feedback-export` | Auto-aggregate, save, list, and delete Sarvam team Markdown reports |
| `GET` | `/api/export/markdown/{report_id}` | Download saved feedback report as `.md` |
| `GET` | `/api/export/csv` | Download raw telemetry matrix CSV |
| `GET` / `POST` | `/api/settings` | Persist UI settings (e.g., `obsidian` / `paper` theme) |

## Run Locally

```bash
cd track-09-beta-testers
pip install -r requirements.txt
python app.py
```

Open `http://127.0.0.1:8009`. Set `SARVAM_API_KEY` in your shell environment, `./.env`, or `../.env`.
#   I N D U S _ T r a c k 9 _ b e t a t e s t e r s  
 