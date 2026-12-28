# PrismBench Arena v2 — Track 09 (Beta Testers · Clinical Model Dispensary)

> **Special Track · Early Exclusive Access — Beta Testers**  
> *"Push unreleased Sarvam AI models to the limit, build creative apps or wild test harnesses, and share hands-on product feedback with the Sarvam team."*

**PrismBench Arena v2** is a full-stack, SQLite-backed **multi-model evaluation observatory** styled with a crisp **Modern Pharmacy / Clinical Model Dispensary** interface (Daylight Dispensary + Night-Shift Apothecary dark mode).

---

## System Design & Architecture

```mermaid
flowchart TB
    subgraph UI["Clinical Dispensary UI (Daylight Mint / Night-Shift Apothecary)"]
        W1["⚡ Live Arena<br/>(Parallel Model Matrix + Beta Slots)"]
        W2["▦ Torture Suites<br/>(Batch Multi-Prompt Runner)"]
        W3["⇄ Diff Lab<br/>(Line/Word Diff + JSON Schema Check)"]
        W4["◈ Leaderboard & Telemetry<br/>(Win-Rate, Avg/P95 Lat, Tok/s, 16-Wk Heatmap)"]
        W5["◷ Run Archive<br/>(SQLite FTS5 BM25 Search)"]
        W6["▤ Feedback Composer<br/>(Markdown Bug Reports)"]
        DOSSIER["℞ Technical Dossier<br/>(Catalog · Presets · API · SDK · Error Matrix)"]
        INV["⚡ Adversarial Prompt Mutator<br/>(5 Fuzz Mutations + Live Probe)"]
    end

    subgraph API["FastAPI Backend (app.py + invention.py · :8009)"]
        POOL["ThreadPoolExecutor<br/>(Parallel chat.completions_v2)"]
        JUDGE["Sarvam Prism Judge<br/>(decisions.create + 105B fallback)"]
        FUZZ["Adversarial Mutator<br/>(Jaccard Lexical Drift Engine)"]
        EXP["CSV / Markdown Exporters"]
        FTS["SQLite FTS5 Search (⌘K)"]
    end

    subgraph DB["SQLite WAL (prismbench.db)"]
        TABLES["benchmark_runs · model_results · judge_verdicts<br/>test_suites · custom_models · feedback_reports<br/>settings · bench_fts"]
    end

    subgraph SARVAM["Sarvam AI Platform (sarvamai 0.1.52)"]
        TF["Token Factory (/v2)<br/>& Custom Unreleased Beta IDs"]
        PRISM["Sarvam Prism<br/>(noul / choice / score)"]
        LLM["Sarvam 105B<br/>& Conversations"]
    end

    UI --> API
    API <--> DB
    API --> SARVAM
```

---

## Entity-Relationship Overview (`prismbench.db`)

```mermaid
erDiagram
    benchmark_runs ||--o{ model_results : contains
    benchmark_runs ||--o{ judge_verdicts : evaluated_by
    test_suites ||--o{ benchmark_runs : launches
    benchmark_runs {
        string id PK
        string prompt
        string reasoning_effort
        float temperature
        int max_tokens
        string created_at
    }
    model_results {
        string id PK
        string run_id FK
        string model_id
        string status
        int http_code
        int latency_ms
        int total_tokens
        float tokens_per_sec
        bool json_valid
        bool flagged_bug
    }
    judge_verdicts {
        string id PK
        string run_id FK
        string winner_model
        float accuracy_prob
        string indic_tier
        string judge_source
    }
    custom_models {
        string model_id PK
        string display_name
        string tier_note
    }
    feedback_reports {
        string id PK
        string title
        string markdown_body
    }
```

---

## Model Catalog (7 Built-In + Unlimited Beta Slots)

| Model ID | Family | Tier | Notes |
|---|---|---|---|
| `sarvam-105b` | Sarvam | `flagship` | General reasoning & Indic flagship (default ON) |
| `sarvam-105b-conversations` | Sarvam | `conversational` | Dialogue-tuned Sarvam 105B variant (default ON) |
| `glm5.3-flash` | Token Factory | `beta-fast` | High-speed GLM 5.3 Flash beta endpoint |
| `gemma4` | Token Factory | `beta` | Gemma 4 early-access deployment |
| `qwen38-27b` | Token Factory | `beta` | Qwen 3.8 27B reasoning & code model |
| `deepseekv4.1-flash-1017` | Token Factory | `beta-fast` | DeepSeek v4.1 Flash (1017 snapshot) |
| `deepseekv4.1-flash-1017-interactive` | Token Factory | `beta-interactive` | Interactive low-latency DeepSeek v4.1 Flash |

> Add any unreleased early-access model ID directly in the **BETA SLOT** bar — persisted inside SQLite `custom_models`.

---

## Complete API Reference

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/health` | Status, `api_key_configured`, catalog models, 8 torture presets, `db_counts` |
| `GET` | `/api/overview` | Full dashboard hydration across all 6 workspaces |
| `POST` | `/api/arena-run` | Parallel multi-model runner via `chat.completions_v2` |
| `POST` | `/api/suite-run` | Batch multi-prompt suite executor |
| `POST` | `/api/judge` | `sarvam-prism` rubric judge (`accuracy_pass`, `winner_pick`, `indic_tier`) + 105B fallback |
| `POST` | `/api/diff` | Line/word diff + JSON key comparator |
| `GET/POST/DELETE` | `/api/custom-models` | Manage unreleased beta model IDs |
| `GET/POST/DELETE` | `/api/suites` | Browse built-in or create custom torture-test suites |
| `POST` | `/api/results/{result_id}/flag` | Flag bugs/observations (auto-indexed in FTS5 & feedback exports) |
| `POST` | `/api/feedback-export` | Generate paste-ready Markdown report for the Sarvam team |
| `GET` | `/api/feedback-reports` | Saved reports library |
| `GET` | `/api/analytics` | Win-rate leaderboard, avg/p95 latency, tok/s, error rates, 16-week heatmap |
| `GET` | `/api/search?q=` | SQLite FTS5 BM25 search across prompts, outputs, errors, suites & reports |
| `GET` | `/api/export/csv` | Raw telemetry CSV export |
| `GET` | `/api/export/markdown/{report_id}` | Download saved report `.md` |
| `POST` | `/api/invention/mutator` | **Adversarial Prompt Mutator**: 5 red-team fuzz mutations, Jaccard drift & optional live `105B` probe |

---

## Adversarial Prompt Mutator (`invention.py`)

Five automated red-team fuzzing strategies:
1. **Code-Mix Perturbation** — injects natural Hinglish conversational framing
2. **OCR / Typo Noise** — vowel drops & common keyboard transpositions
3. **Negation Trap** — flips default reasoning constraints
4. **Strict JSON Injection** — tests minified schema obedience under pressure
5. **Context Dilution** — injects unrelated log markers to test attention drift

Each mutation reports exact **Jaccard Lexical Drift** `1 − |A ∩ B| / |A ∪ B|` and optionally executes a live latency-timed `sarvam-105b-conversations` probe.

---

## UI/UX Design System (Pharmacy / Clinical Model Dispensary)

- **Daylight Dispensary (`data-theme="obsidian"`):** Mint-white (`#F2F9F7`), sterile white cards (`#FFFFFF`), emerald cross (`#0A7B61`), clinical teal (`#0D9488`), sky blue (`#0284C7`), capsule pill controls, and blister-pack circular heatmap.
- **Night-Shift Apothecary (`data-theme="paper"`):** Deep pine-slate (`#0A1815`), panel (`#112621`), bright clinical mint (`#2DD4BF`), cool sky (`#38BDF8`).
- **Typography:** `Plus Jakarta Sans` (UI & headers) + `JetBrains Mono` (tabular metrics, JSON, diffs, API specs).

---

## HTTP Error Diagnostics

| Code | Cause | Fix |
|---|---|---|
| `401` | Invalid/missing `SARVAM_API_KEY` | Verify `.env` and restart `python app.py` |
| `403` | Beta model gated on your key tier | Use `sarvam-105b` / `sarvam-105b-conversations` or request preview access |
| `404` | Misspelled custom beta model ID | Check exact ID inside the **Beta Slot** manager |
| `429` | Rate limit reached | Lower concurrent models per launch |
| `502` / Timeout | Slow high-effort generation or network hiccup | Reduce `max_tokens` or `reasoning_effort` |

---

## Run Locally

```powershell
cd c:\Users\lawan\Downloads\indus\track-09-beta-testers
pip install -r requirements.txt
python app.py
# Open http://127.0.0.1:8009
```

Reads `SARVAM_API_KEY` automatically from environment, `./.env`, or `../.env` — never hardcoded or logged.
