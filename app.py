"""PrismBench Arena v2 — Track 09 (Beta Testers) Flagship Observatory Backend.

Multi-model parallel stress-testing harness, Batch Suite Runner, Token-Diff
Comparator, SQLite WAL + FTS5 telemetry archive, Sarvam Prism calibrated rubric
judge (with 105B fallback), Elo/latency analytics engine, and feedback exporter.
"""

from __future__ import annotations

import concurrent.futures
import csv
import difflib
import io
import json
import os
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse, PlainTextResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from sarvamai import SarvamAI

import database as db

APP_DIR = Path(__file__).resolve().parent
STATIC_DIR = APP_DIR / "static"


def _load_dotenv_stdlib() -> None:
    """Load environment variables from ./.env or ../.env using stdlib only."""
    for candidate in (APP_DIR / ".env", APP_DIR.parent / ".env"):
        if not candidate.exists():
            continue
        try:
            lines = candidate.read_text(encoding="utf-8").splitlines()
        except OSError:
            continue
        for raw_line in lines:
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            key = key.strip()
            value = value.strip().strip('"').strip("'")
            if key:
                os.environ.setdefault(key, value)


_load_dotenv_stdlib()
db.init_db()

# Build flat quick-preset list from the built-in torture-test suites.
TORTURE_PRESETS: List[Dict[str, str]] = [
    {**p, "suite_name": s["name"]}
    for s in db.BUILTIN_SUITES[:4]
    for p in s["prompts"][:2]
]

PRODUCTS = [
    {"name": "Token Factory / Beta Models", "model": "sarvam-105b · glm5.3-flash · gemma4 · qwen38-27b · deepseekv4.1", "role": "Parallel multi-model arena + custom unreleased beta model slots"},
    {"name": "Sarvam Prism", "model": "sarvam-prism", "role": "Calibrated rubric judge (noul / choice / score) with 105B fallback"},
    {"name": "Indic Torture Suites", "model": "4 built-in + custom", "role": "Batch evals for Hinglish, Tamil, Devanagari, Kannadish, JSON, Logic & Security"},
    {"name": "Telemetry & Diff Lab", "model": "SQLite WAL + FTS5", "role": "Elo leaderboard, P95 latency SVG bars, word/line diff & CSV export"},
]

SCORE_TIERS = ["poor", "fair", "strong", "exceptional"]


# ── Pydantic Models ───────────────────────────────────────────────────────────

class ArenaRunRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=20000)
    system_prompt: Optional[str] = Field(default=None, max_length=8000)
    name: Optional[str] = Field(default="", max_length=180)
    preset_id: Optional[str] = Field(default=None, max_length=80)
    suite_id: Optional[int] = Field(default=None)
    models: List[str] = Field(..., min_length=1, max_length=12)
    reasoning_effort: Optional[str] = Field(default="none")
    temperature: float = Field(default=0.4, ge=0.0, le=2.0)
    max_tokens: int = Field(default=1024, ge=32, le=8192)


class SuiteRunRequest(BaseModel):
    suite_id: int
    models: List[str] = Field(..., min_length=1, max_length=10)
    reasoning_effort: Optional[str] = Field(default="none")
    temperature: float = Field(default=0.3, ge=0.0, le=2.0)
    max_tokens: int = Field(default=1024, ge=32, le=8192)


class SuitePromptItem(BaseModel):
    id: Optional[str] = None
    label: str = Field(..., min_length=1, max_length=120)
    tag: Optional[str] = Field(default="CUSTOM", max_length=24)
    prompt: str = Field(..., min_length=1, max_length=12000)
    system_prompt: Optional[str] = Field(default="", max_length=4000)


class SuiteCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    description: str = Field(default="", max_length=600)
    category: str = Field(default="CUSTOM", max_length=32)
    prompts: List[SuitePromptItem] = Field(..., min_length=1, max_length=20)


class CustomModelRequest(BaseModel):
    model_id: str = Field(..., min_length=2, max_length=120)
    display_name: Optional[str] = Field(default="", max_length=120)
    tier_note: Optional[str] = Field(default="beta-custom", max_length=40)


class JudgeResponseItem(BaseModel):
    model: str
    text: str


class JudgeRequest(BaseModel):
    run_id: Optional[int] = Field(default=None)
    prompt: str = Field(..., min_length=1, max_length=20000)
    responses: List[JudgeResponseItem] = Field(..., min_length=1, max_length=12)


class FlagResultRequest(BaseModel):
    flagged_bug: bool
    bug_note: str = Field(default="", max_length=1000)


class DiffRequest(BaseModel):
    left_id: Optional[int] = None
    right_id: Optional[int] = None
    left_label: Optional[str] = "Model A"
    right_label: Optional[str] = "Model B"
    left_text: Optional[str] = None
    right_text: Optional[str] = None


class FeedbackExportRequest(BaseModel):
    run_ids: Optional[List[int]] = Field(default=None)
    runs: Optional[List[Dict[str, Any]]] = Field(default=None)
    title: Optional[str] = Field(default="", max_length=180)
    tester_notes: str = Field(default="", max_length=12000)
    tags: List[str] = Field(default_factory=list)
    save: bool = Field(default=True)


class SettingsUpdateRequest(BaseModel):
    key: str = Field(..., min_length=1, max_length=64)
    value: str = Field(..., max_length=500)


# ── Helpers ───────────────────────────────────────────────────────────────────

def _get_api_key() -> str:
    key = os.environ.get("SARVAM_API_KEY", "").strip()
    if not key:
        raise HTTPException(
            status_code=503,
            detail="SARVAM_API_KEY is not configured in environment or .env file.",
        )
    return key


def _sanitize_error(raw: str) -> str:
    cleaned = raw or "Unknown error"
    key = os.environ.get("SARVAM_API_KEY", "").strip()
    if key and len(key) > 6:
        cleaned = cleaned.replace(key, "[REDACTED]")
    cleaned = re.sub(r"\bsk_[A-Za-z0-9_\-]{8,}\b", "[REDACTED]", cleaned)
    cleaned = re.sub(r"Bearer\s+[A-Za-z0-9._\-]+", "Bearer [REDACTED]", cleaned, flags=re.IGNORECASE)
    return cleaned[:700]


def _extract_status_code(exc: Exception) -> Optional[int]:
    for attr in ("status_code", "code"):
        val = getattr(exc, attr, None)
        if isinstance(val, int) and 100 <= val <= 599:
            return val
    resp = getattr(exc, "response", None)
    if resp is not None:
        sc = getattr(resp, "status_code", None)
        if isinstance(sc, int):
            return sc
    match = re.search(r"\b([45]\d{2})\b", str(exc))
    if match:
        return int(match.group(1))
    return None


def _build_error_hint(status_code: Optional[int], message: str) -> Optional[str]:
    low = message.lower()
    if status_code == 404 or "not found" in low or "does not exist" in low:
        return "Model ID may be unreleased, deprecated, or not enabled on this API key."
    if status_code in (401, 403) or "permission" in low or "forbidden" in low:
        return "Beta access gate or unauthorized scope for this endpoint."
    if status_code == 429 or "rate limit" in low:
        return "Rate limit reached — retry with fewer parallel models."
    if status_code == 400 and "reasoning_effort" in low:
        return "This model may not support the selected reasoning_effort parameter."
    if "timeout" in low or "timed out" in low:
        return "Upstream request exceeded the 60s observatory timeout."
    return None


def _check_json_validity(text: str) -> Optional[bool]:
    stripped = (text or "").strip()
    if not stripped:
        return None
    candidate = stripped
    fence = re.match(r"^```(?:json)?\s*([\s\S]*?)\s*```$", stripped, flags=re.IGNORECASE)
    if fence:
        candidate = fence.group(1).strip()
    if not (candidate.startswith("{") or candidate.startswith("[")):
        return None
    try:
        json.loads(candidate)
        return True
    except json.JSONDecodeError:
        return False


def _try_parse_json_any(text: str) -> tuple[bool, Any, Optional[str]]:
    stripped = (text or "").strip()
    if not stripped:
        return False, None, "Empty output"
    fence = re.match(r"^```(?:json)?\s*([\s\S]*?)\s*```$", stripped, flags=re.IGNORECASE)
    candidate = fence.group(1).strip() if fence else stripped
    try:
        return True, json.loads(candidate), None
    except json.JSONDecodeError as exc:
        return False, None, f"Line {exc.lineno}, col {exc.colno}: {exc.msg}"


def _tokenize_words(text: str) -> set[str]:
    return set(re.findall(r"[\w\u0900-\u0DFF]+", (text or "").lower()))


def _enrich_metrics(results: List[Dict[str, Any]]) -> None:
    ok_results = [r for r in results if r.get("status") == "ok" and r.get("text")]
    max_len = max((len(r["text"]) for r in ok_results), default=1) or 1
    token_sets = {r["model"]: _tokenize_words(r["text"]) for r in ok_results}

    for r in results:
        text = r.get("text") or ""
        r["char_count"] = len(text)
        r["word_count"] = len(text.split()) if text.strip() else 0
        r["length_ratio_pct"] = round((len(text) / max_len) * 100, 1) if text else 0.0
        r["json_valid"] = _check_json_validity(text) if r.get("status") == "ok" else None

        if r.get("status") != "ok" or len(ok_results) < 2:
            r["word_overlap_pct"] = 100.0 if (r.get("status") == "ok" and len(ok_results) == 1) else 0.0
            continue
        mine = token_sets.get(r["model"], set())
        overlaps: List[float] = []
        for other in ok_results:
            if other["model"] == r["model"]:
                continue
            theirs = token_sets.get(other["model"], set())
            union = mine | theirs
            if union:
                overlaps.append(len(mine & theirs) / len(union))
        r["word_overlap_pct"] = round((sum(overlaps) / len(overlaps)) * 100, 1) if overlaps else 0.0


def _invoke_single_model(
    api_key: str,
    model_id: str,
    messages: List[Dict[str, str]],
    reasoning_effort: Optional[str],
    temperature: float,
    max_tokens: int,
) -> Dict[str, Any]:
    client = SarvamAI(api_subscription_key=api_key)
    kwargs: Dict[str, Any] = {
        "model": model_id,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
        "request_options": {"timeout_in_seconds": 60},
    }
    allowed_efforts = {"none", "low", "medium", "high", "max"}
    applied_effort: Optional[str] = None
    if reasoning_effort and reasoning_effort in allowed_efforts:
        kwargs["reasoning_effort"] = reasoning_effort
        applied_effort = reasoning_effort

    t0 = time.perf_counter()
    try:
        resp = client.chat.completions_v2(**kwargs)
        latency_ms = round((time.perf_counter() - t0) * 1000, 1)
        choice = resp.choices[0] if resp.choices else None
        msg = choice.message if choice else None
        content = getattr(msg, "content", None) or ""
        if isinstance(content, list):
            parts = [str(part["text"]) if isinstance(part, dict) and "text" in part else str(part) for part in content]
            content = "\n".join(parts)
        reasoning_content = getattr(msg, "reasoning_content", None)
        finish_reason = getattr(choice, "finish_reason", None)
        usage_obj = getattr(resp, "usage", None)
        prompt_tokens = int(getattr(usage_obj, "prompt_tokens", 0) or 0)
        completion_tokens = int(getattr(usage_obj, "completion_tokens", 0) or 0)
        total_tokens = int(getattr(usage_obj, "total_tokens", 0) or (prompt_tokens + completion_tokens))
        tps = round(completion_tokens / (latency_ms / 1000.0), 1) if completion_tokens > 0 and latency_ms > 0 else 0.0

        return {
            "model": model_id,
            "resolved_model": getattr(resp, "model", model_id) or model_id,
            "status": "ok",
            "http_status": 200,
            "text": content,
            "reasoning_content": reasoning_content,
            "finish_reason": finish_reason,
            "latency_ms": latency_ms,
            "tokens_per_sec": tps,
            "usage": {
                "prompt_tokens": prompt_tokens,
                "completion_tokens": completion_tokens,
                "total_tokens": total_tokens,
            },
            "reasoning_effort": applied_effort,
            "error": None,
            "error_hint": None,
        }
    except Exception as exc:
        latency_ms = round((time.perf_counter() - t0) * 1000, 1)
        status_code = _extract_status_code(exc)
        safe_msg = _sanitize_error(str(exc))
        return {
            "model": model_id,
            "resolved_model": None,
            "status": "error",
            "http_status": status_code,
            "text": "",
            "reasoning_content": None,
            "finish_reason": "error",
            "latency_ms": latency_ms,
            "tokens_per_sec": 0.0,
            "usage": {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
            "reasoning_effort": applied_effort,
            "error": safe_msg,
            "error_hint": _build_error_hint(status_code, safe_msg),
        }


def _execute_and_persist_batch(
    api_key: str,
    prompt: str,
    system_prompt: str,
    models: List[str],
    reasoning_effort: str,
    temperature: float,
    max_tokens: int,
    name: str = "",
    preset_id: Optional[str] = None,
    suite_id: Optional[int] = None,
) -> Dict[str, Any]:
    deduped_models: List[str] = []
    seen = set()
    for m in models:
        mid = m.strip()
        if mid and mid not in seen:
            seen.add(mid)
            deduped_models.append(mid)
    if not deduped_models:
        raise HTTPException(status_code=400, detail="Select at least one valid model ID.")

    messages: List[Dict[str, str]] = []
    if system_prompt and system_prompt.strip():
        messages.append({"role": "system", "content": system_prompt.strip()})
    messages.append({"role": "user", "content": prompt})

    batch_start = time.perf_counter()
    results_map: Dict[str, Dict[str, Any]] = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=min(len(deduped_models), 8)) as pool:
        future_to_model = {
            pool.submit(
                _invoke_single_model,
                api_key,
                mid,
                messages,
                reasoning_effort,
                temperature,
                max_tokens,
            ): mid
            for mid in deduped_models
        }
        for future in concurrent.futures.as_completed(future_to_model):
            mid = future_to_model[future]
            try:
                results_map[mid] = future.result()
            except Exception as exc:
                results_map[mid] = {
                    "model": mid,
                    "resolved_model": None,
                    "status": "error",
                    "http_status": None,
                    "text": "",
                    "reasoning_content": None,
                    "finish_reason": "error",
                    "latency_ms": 0.0,
                    "tokens_per_sec": 0.0,
                    "usage": {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
                    "reasoning_effort": reasoning_effort,
                    "error": _sanitize_error(str(exc)),
                    "error_hint": "Unexpected worker execution failure.",
                }

    ordered_results = [results_map[mid] for mid in deduped_models]
    _enrich_metrics(ordered_results)
    batch_elapsed_ms = round((time.perf_counter() - batch_start) * 1000, 1)
    ok_latencies = [r["latency_ms"] for r in ordered_results if r["status"] == "ok"]
    avg_latency_ms = round(sum(ok_latencies) / len(ok_latencies), 1) if ok_latencies else 0.0
    run_uid = f"pb-{int(time.time() * 1000)}"
    run_name = (name or "").strip() or (preset_id.replace("-", " ").title() if preset_id else prompt.strip().splitlines()[0][:56])

    return db.save_run(
        run_uid=run_uid,
        prompt=prompt,
        system_prompt=system_prompt or "",
        models=deduped_models,
        reasoning_effort=reasoning_effort or "none",
        temperature=temperature,
        max_tokens=max_tokens,
        batch_elapsed_ms=batch_elapsed_ms,
        avg_latency_ms=avg_latency_ms,
        results=ordered_results,
        name=run_name,
        preset_id=preset_id,
        suite_id=suite_id,
    )


def _parse_json_object(raw: str) -> Dict[str, Any]:
    text = (raw or "").strip()
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", text, flags=re.IGNORECASE)
    if fence:
        text = fence.group(1).strip()
    try:
        data = json.loads(text)
        if isinstance(data, dict):
            return data
    except json.JSONDecodeError:
        pass
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end > start:
        data = json.loads(text[start : end + 1])
        if isinstance(data, dict):
            return data
    raise ValueError("Fallback judge did not return parseable JSON.")


def _fallback_judge_with_105b(
    api_key: str,
    prompt: str,
    valid_responses: List[JudgeResponseItem],
    prism_error: str,
) -> Dict[str, Any]:
    client = SarvamAI(api_subscription_key=api_key)
    model_ids = [r.model for r in valid_responses]
    formatted = "\n\n".join(f"=== MODEL: {r.model} ===\n{r.text[:3000]}" for r in valid_responses)
    judge_prompt = (
        "You are an impartial LLM benchmark evaluator (fallback for Sarvam Prism). "
        "Evaluate the candidate model responses to the user prompt below.\n\n"
        f"PROMPT:\n{prompt[:2500]}\n\nCANDIDATE RESPONSES:\n{formatted}\n\n"
        "Return ONLY valid JSON with this exact structure:\n"
        "{\n"
        '  "accuracy_pass": <float 0.0 to 1.0>,\n'
        f'  "winner_pick": "<one of {json.dumps(model_ids)}>",\n'
        '  "winner_probabilities": {<each model id mapped to float summing to 1.0>},\n'
        '  "indic_nuance_score": <float 0.0 to 3.0>,\n'
        '  "indic_nuance_probabilities": {"poor": <float>, "fair": <float>, "strong": <float>, "exceptional": <float>},\n'
        '  "notes": "<concise 2-3 sentence rationale comparing strengths and flaws>"\n'
        "}"
    )
    t0 = time.perf_counter()
    try:
        resp = client.chat.completions_v2(
            model="sarvam-105b",
            messages=[
                {"role": "system", "content": "Output strict JSON only."},
                {"role": "user", "content": judge_prompt},
            ],
            temperature=0.1,
            max_tokens=700,
            response_format={"type": "json_object"},
            request_options={"timeout_in_seconds": 45},
        )
    except Exception:
        resp = client.chat.completions_v2(
            model="sarvam-105b",
            messages=[
                {"role": "system", "content": "Output strict JSON only."},
                {"role": "user", "content": judge_prompt},
            ],
            temperature=0.1,
            max_tokens=700,
            request_options={"timeout_in_seconds": 45},
        )

    latency_ms = round((time.perf_counter() - t0) * 1000, 1)
    raw = resp.choices[0].message.content or "{}"
    parsed = _parse_json_object(raw)

    winner = parsed.get("winner_pick")
    if winner not in model_ids:
        winner = model_ids[0]

    raw_wprobs = parsed.get("winner_probabilities") or {}
    wprobs: Dict[str, float] = {}
    for mid in model_ids:
        try:
            wprobs[mid] = max(0.0, float(raw_wprobs.get(mid, 0.0)))
        except (TypeError, ValueError):
            wprobs[mid] = 0.0
    total_w = sum(wprobs.values())
    wprobs = (
        {mid: (1.0 if mid == winner else 0.0) for mid in model_ids}
        if total_w <= 0
        else {mid: round(v / total_w, 4) for mid, v in wprobs.items()}
    )

    raw_nprobs = parsed.get("indic_nuance_probabilities") or {}
    nprobs: Dict[str, float] = {}
    for tier in SCORE_TIERS:
        try:
            nprobs[tier] = max(0.0, float(raw_nprobs.get(tier, 0.0)))
        except (TypeError, ValueError):
            nprobs[tier] = 0.0
    total_n = sum(nprobs.values())
    nprobs = (
        {"poor": 0.1, "fair": 0.25, "strong": 0.45, "exceptional": 0.2}
        if total_n <= 0
        else {k: round(v / total_n, 4) for k, v in nprobs.items()}
    )

    try:
        acc = max(0.0, min(1.0, float(parsed.get("accuracy_pass", 0.5))))
    except (TypeError, ValueError):
        acc = 0.5
    try:
        score = max(0.0, min(3.0, float(parsed.get("indic_nuance_score", 2.0))))
    except (TypeError, ValueError):
        score = 2.0

    usage_obj = getattr(resp, "usage", None)
    return {
        "engine": "sarvam-105b-fallback",
        "judge_source": "sarvam-105b-fallback",
        "fallback_used": True,
        "fallback_reason": prism_error,
        "latency_ms": latency_ms,
        "accuracy_pass": round(acc, 4),
        "winner_pick": {
            "choice": winner,
            "confidence": round(wprobs.get(winner, 0.0), 4),
            "probabilities": wprobs,
        },
        "indic_nuance": {
            "score": round(score, 3),
            "max_score": 3.0,
            "confidence": round(max(nprobs.values()), 4),
            "legend": {str(i): tier for i, tier in enumerate(SCORE_TIERS)},
            "probabilities": nprobs,
        },
        "notes": str(parsed.get("notes") or "Evaluated via Sarvam 105B JSON fallback rubric."),
        "usage": {
            "input_tokens": int(getattr(usage_obj, "prompt_tokens", 0) or 0),
            "output_tokens": int(getattr(usage_obj, "completion_tokens", 0) or 0),
        },
    }


def _normalize_score_probs(raw_probs: Dict[str, float], legend: Dict[str, str]) -> Dict[str, float]:
    out = {tier: 0.0 for tier in SCORE_TIERS}
    for key, val in (raw_probs or {}).items():
        label = legend.get(str(key), str(key)).lower().strip()
        if label in out:
            out[label] = round(float(val), 4)
        else:
            try:
                idx = int(key)
                if 0 <= idx < len(SCORE_TIERS):
                    out[SCORE_TIERS[idx]] = round(float(val), 4)
            except (TypeError, ValueError):
                pass
    return out


def _compute_token_diff(left_text: str, right_text: str, left_label: str, right_label: str) -> Dict[str, Any]:
    l_lines = (left_text or "").splitlines()
    r_lines = (right_text or "").splitlines()
    matcher = difflib.SequenceMatcher(a=l_lines, b=r_lines)
    line_ops: List[Dict[str, Any]] = []
    added_lines = 0
    removed_lines = 0
    equal_lines = 0

    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            for offset in range(i2 - i1):
                line_ops.append({
                    "type": "equal",
                    "left_no": i1 + offset + 1,
                    "right_no": j1 + offset + 1,
                    "left": l_lines[i1 + offset],
                    "right": r_lines[j1 + offset],
                })
                equal_lines += 1
        elif tag == "delete":
            for offset in range(i2 - i1):
                line_ops.append({
                    "type": "delete",
                    "left_no": i1 + offset + 1,
                    "right_no": None,
                    "left": l_lines[i1 + offset],
                    "right": "",
                })
                removed_lines += 1
        elif tag == "insert":
            for offset in range(j2 - j1):
                line_ops.append({
                    "type": "insert",
                    "left_no": None,
                    "right_no": j1 + offset + 1,
                    "left": "",
                    "right": r_lines[j1 + offset],
                })
                added_lines += 1
        elif tag == "replace":
            span = max(i2 - i1, j2 - j1)
            for offset in range(span):
                l_val = l_lines[i1 + offset] if (i1 + offset) < i2 else ""
                r_val = r_lines[j1 + offset] if (j1 + offset) < j2 else ""
                l_no = (i1 + offset + 1) if (i1 + offset) < i2 else None
                r_no = (j1 + offset + 1) if (j1 + offset) < j2 else None
                # Inline word tokens for crisp highlighting
                w_ops = _word_diff_tokens(l_val, r_val) if (l_val and r_val) else None
                line_ops.append({
                    "type": "replace",
                    "left_no": l_no,
                    "right_no": r_no,
                    "left": l_val,
                    "right": r_val,
                    "word_ops": w_ops,
                })
                if l_val:
                    removed_lines += 1
                if r_val:
                    added_lines += 1

    # Overall word-level similarity
    l_words = re.findall(r"\S+", left_text or "")
    r_words = re.findall(r"\S+", right_text or "")
    word_sim = difflib.SequenceMatcher(a=l_words, b=r_words).ratio() if (l_words or r_words) else 1.0
    char_sim = difflib.SequenceMatcher(a=left_text or "", b=right_text or "").ratio() if (left_text or right_text) else 1.0

    # JSON schema validator & key diff
    l_ok, l_obj, l_err = _try_parse_json_any(left_text or "")
    r_ok, r_obj, r_err = _try_parse_json_any(right_text or "")
    json_info: Dict[str, Any] = {
        "left_valid": l_ok,
        "left_error": l_err,
        "right_valid": r_ok,
        "right_error": r_err,
        "key_diff": None,
    }
    if l_ok and r_ok and isinstance(l_obj, dict) and isinstance(r_obj, dict):
        lk = set(l_obj.keys())
        rk = set(r_obj.keys())
        value_diffs = [
            {"key": k, "left": l_obj[k], "right": r_obj[k]}
            for k in sorted(lk & rk)
            if l_obj[k] != r_obj[k]
        ]
        json_info["key_diff"] = {
            "only_left": sorted(lk - rk),
            "only_right": sorted(rk - lk),
            "shared": sorted(lk & rk),
            "value_diffs": value_diffs,
        }

    return {
        "left_label": left_label,
        "right_label": right_label,
        "similarity_pct": round(word_sim * 100, 1),
        "char_similarity_pct": round(char_sim * 100, 1),
        "stats": {
            "left_chars": len(left_text or ""),
            "right_chars": len(right_text or ""),
            "char_delta": len(right_text or "") - len(left_text or ""),
            "left_words": len(l_words),
            "right_words": len(r_words),
            "word_delta": len(r_words) - len(l_words),
            "equal_lines": equal_lines,
            "added_lines": added_lines,
            "removed_lines": removed_lines,
        },
        "line_ops": line_ops[:400],
        "word_ops": _word_diff_tokens(left_text or "", right_text or "")[:600],
        "json_check": json_info,
    }


def _word_diff_tokens(left: str, right: str) -> List[Dict[str, str]]:
    l_toks = re.findall(r"\S+|\s+", left)
    r_toks = re.findall(r"\S+|\s+", right)
    sm = difflib.SequenceMatcher(a=l_toks, b=r_toks)
    out: List[Dict[str, str]] = []
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == "equal":
            out.append({"type": "equal", "text": "".join(l_toks[i1:i2])})
        elif tag == "delete":
            out.append({"type": "delete", "text": "".join(l_toks[i1:i2])})
        elif tag == "insert":
            out.append({"type": "insert", "text": "".join(r_toks[j1:j2])})
        elif tag == "replace":
            out.append({"type": "delete", "text": "".join(l_toks[i1:i2])})
            out.append({"type": "insert", "text": "".join(r_toks[j1:j2])})
    return out


# ── FastAPI App & Static Serving ──────────────────────────────────────────────

app = FastAPI(title="PrismBench Arena v2", version="2.0.0")
from invention import router as invention_router
app.include_router(invention_router)

app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


@app.get("/")
def serve_index() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/styles.css")
def serve_css() -> FileResponse:
    return FileResponse(STATIC_DIR / "styles.css", media_type="text/css")


@app.get("/app.js")
def serve_app_js() -> FileResponse:
    return FileResponse(STATIC_DIR / "app.js", media_type="application/javascript")


@app.get("/studio.js")
def serve_studio_js() -> FileResponse:
    return FileResponse(STATIC_DIR / "studio.js", media_type="application/javascript")


# ── Core Telemetry & Health ───────────────────────────────────────────────────

@app.get("/api/health")
def health() -> Dict[str, Any]:
    analytics = db.get_analytics()
    return {
        "status": "ok",
        "version": "2.0.0",
        "app": "PrismBench Arena v2",
        "track": "Track 09 — Beta Testers",
        "api_key_configured": bool(os.environ.get("SARVAM_API_KEY", "").strip()),
        "models": db.list_all_models(),
        "custom_models": db.list_custom_models(),
        "presets": TORTURE_PRESETS,
        "reasoning_efforts": ["none", "low", "medium", "high"],
        "db_counts": {
            "runs": analytics["summary"]["total_runs"],
            "suites": analytics["summary"]["total_suites"],
            "flagged_bugs": analytics["summary"]["flagged_bugs"],
            "reports": analytics["summary"]["total_reports"],
            "custom_models": analytics["summary"]["custom_models"],
        },
        "products": PRODUCTS,
    }


@app.get("/api/overview")
def overview() -> Dict[str, Any]:
    analytics = db.get_analytics()
    recent_runs = db.list_runs(limit=12, include_results=True)
    return {
        "version": "2.0.0",
        "api_key_configured": bool(os.environ.get("SARVAM_API_KEY", "").strip()),
        "summary": analytics["summary"],
        "models": db.list_all_models(),
        "custom_models": db.list_custom_models(),
        "presets": TORTURE_PRESETS,
        "suites": db.list_suites(),
        "recent_runs": recent_runs,
        "flagged_bugs": db.list_flagged_bugs(),
        "settings": db.get_settings(),
        "products": PRODUCTS,
    }


# ── Runs & Arena Execution ────────────────────────────────────────────────────

@app.get("/api/runs")
def api_list_runs(
    limit: int = Query(default=80, ge=1, le=250),
    suite_id: Optional[int] = Query(default=None),
    flagged_only: bool = Query(default=False),
    errors_only: bool = Query(default=False),
) -> Dict[str, Any]:
    runs = db.list_runs(
        limit=limit,
        suite_id=suite_id,
        flagged_only=flagged_only,
        errors_only=errors_only,
        include_results=True,
    )
    return {"runs": runs, "count": len(runs)}


@app.get("/api/runs/{run_identifier}")
def api_get_run(run_identifier: str) -> Dict[str, Any]:
    run = db.get_run(run_identifier)
    if not run:
        raise HTTPException(status_code=404, detail="Benchmark run not found.")
    return run


@app.delete("/api/runs/{run_id}")
def api_delete_run(run_id: int) -> Dict[str, Any]:
    ok = db.delete_run(run_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Benchmark run not found.")
    return {"status": "deleted", "id": run_id}


@app.post("/api/arena-run")
def arena_run(req: ArenaRunRequest) -> Dict[str, Any]:
    api_key = _get_api_key()
    return _execute_and_persist_batch(
        api_key=api_key,
        prompt=req.prompt,
        system_prompt=req.system_prompt or "",
        models=req.models,
        reasoning_effort=req.reasoning_effort or "none",
        temperature=req.temperature,
        max_tokens=req.max_tokens,
        name=req.name or "",
        preset_id=req.preset_id,
        suite_id=req.suite_id,
    )


@app.post("/api/suite-run")
def suite_run(req: SuiteRunRequest) -> Dict[str, Any]:
    api_key = _get_api_key()
    suite = db.get_suite(req.suite_id)
    if not suite:
        raise HTTPException(status_code=404, detail="Test suite not found.")
    prompts = suite.get("prompts") or []
    if not prompts:
        raise HTTPException(status_code=400, detail="Selected suite has no prompts.")

    deduped_models = []
    seen = set()
    for m in req.models:
        mid = m.strip()
        if mid and mid not in seen:
            seen.add(mid)
            deduped_models.append(mid)
    if not deduped_models:
        raise HTTPException(status_code=400, detail="Select at least one model.")

    created_runs: List[Dict[str, Any]] = []
    matrix_rows: List[Dict[str, Any]] = []
    model_pass: Dict[str, Dict[str, Any]] = {
        mid: {"ok": 0, "total": 0, "json_ok": 0, "json_checks": 0, "latencies": []}
        for mid in deduped_models
    }

    for p in prompts:
        run_obj = _execute_and_persist_batch(
            api_key=api_key,
            prompt=p["prompt"],
            system_prompt=p.get("system_prompt") or "",
            models=deduped_models,
            reasoning_effort=req.reasoning_effort or "none",
            temperature=req.temperature,
            max_tokens=req.max_tokens,
            name=f"{suite['name']} · {p.get('label', 'Test')}",
            preset_id=p.get("id"),
            suite_id=req.suite_id,
        )
        created_runs.append(run_obj)
        cells = {}
        for res in run_obj["results"]:
            mid = res["model"]
            st = model_pass[mid]
            st["total"] += 1
            if res["status"] == "ok":
                st["ok"] += 1
                if res["latency_ms"] > 0:
                    st["latencies"].append(res["latency_ms"])
                if res["json_valid"] is not None:
                    st["json_checks"] += 1
                    if res["json_valid"]:
                        st["json_ok"] += 1
            cells[mid] = {
                "result_id": res["id"],
                "status": res["status"],
                "http_code": res["http_status"],
                "latency_ms": res["latency_ms"],
                "tokens_per_sec": res["tokens_per_sec"],
                "json_valid": res["json_valid"],
                "word_count": res["word_count"],
                "error": res["error"],
            }
        matrix_rows.append({
            "run_db_id": run_obj["id"],
            "run_uid": run_obj["run_id"],
            "prompt_label": p.get("label", "Prompt"),
            "tag": p.get("tag", suite["category"]),
            "cells": cells,
        })

    model_summary = {}
    for mid, st in model_pass.items():
        lats = st["latencies"]
        model_summary[mid] = {
            "ok": st["ok"],
            "total": st["total"],
            "pass_rate_pct": round((st["ok"] / st["total"]) * 100, 1) if st["total"] else 0.0,
            "avg_latency_ms": round(sum(lats) / len(lats), 1) if lats else 0.0,
            "json_pass_rate_pct": round((st["json_ok"] / st["json_checks"]) * 100, 1) if st["json_checks"] else None,
        }

    return {
        "suite": {"id": suite["id"], "name": suite["name"], "category": suite["category"]},
        "models": deduped_models,
        "runs_created": len(created_runs),
        "matrix": matrix_rows,
        "model_summary": model_summary,
        "run_ids": [r["id"] for r in created_runs],
    }


# ── Flagging Results ──────────────────────────────────────────────────────────

@app.post("/api/results/{result_id}/flag")
def api_flag_result(result_id: int, req: FlagResultRequest) -> Dict[str, Any]:
    updated = db.flag_result(result_id, req.flagged_bug, req.bug_note)
    if not updated:
        raise HTTPException(status_code=404, detail="Model result not found.")
    return updated


# ── Suites CRUD ───────────────────────────────────────────────────────────────

@app.get("/api/suites")
def api_list_suites() -> Dict[str, Any]:
    suites = db.list_suites()
    return {"suites": suites, "count": len(suites)}


@app.post("/api/suites")
def api_create_suite(req: SuiteCreateRequest) -> Dict[str, Any]:
    try:
        return db.create_suite(
            name=req.name,
            description=req.description,
            category=req.category,
            prompts=[p.model_dump() for p in req.prompts],
        )
    except Exception as exc:
        if "UNIQUE" in str(exc).upper():
            raise HTTPException(status_code=409, detail="A suite with that name already exists.")
        raise HTTPException(status_code=400, detail=_sanitize_error(str(exc)))


@app.put("/api/suites/{suite_id}")
def api_update_suite(suite_id: int, req: SuiteCreateRequest) -> Dict[str, Any]:
    updated = db.update_suite(
        suite_id=suite_id,
        name=req.name,
        description=req.description,
        category=req.category,
        prompts=[p.model_dump() for p in req.prompts],
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Suite not found.")
    return updated


@app.delete("/api/suites/{suite_id}")
def api_delete_suite(suite_id: int) -> Dict[str, Any]:
    ok, msg = db.delete_suite(suite_id)
    if not ok:
        raise HTTPException(status_code=400 if "Built-in" in msg else 404, detail=msg)
    return {"status": "deleted", "id": suite_id}


# ── Custom Models CRUD ────────────────────────────────────────────────────────

@app.get("/api/custom-models")
def api_list_custom_models() -> Dict[str, Any]:
    return {"custom_models": db.list_custom_models(), "all_models": db.list_all_models()}


@app.post("/api/custom-models")
def api_add_custom_model(req: CustomModelRequest) -> Dict[str, Any]:
    mid = req.model_id.strip()
    if not re.match(r"^[a-zA-Z0-9._:/\-]+$", mid):
        raise HTTPException(status_code=400, detail="Model ID contains invalid characters.")
    saved = db.add_custom_model(mid, req.display_name or mid, req.tier_note or "beta-custom")
    return {"custom_model": saved, "all_models": db.list_all_models()}


@app.delete("/api/custom-models/{identifier}")
def api_delete_custom_model(identifier: str) -> Dict[str, Any]:
    ok = db.delete_custom_model(identifier)
    if not ok:
        raise HTTPException(status_code=404, detail="Custom model slot not found.")
    return {"status": "deleted", "identifier": identifier, "all_models": db.list_all_models()}


# ── Token-Diff Comparator ─────────────────────────────────────────────────────

@app.get("/api/diff")
def api_diff_get(
    left_id: int = Query(...),
    right_id: int = Query(...),
) -> Dict[str, Any]:
    left = db.get_result(left_id)
    right = db.get_result(right_id)
    if not left or not right:
        raise HTTPException(status_code=404, detail="One or both model result IDs were not found.")
    return _compute_token_diff(
        left["output_text"],
        right["output_text"],
        f"{left['model_id']} (Run #{left['run_id']})",
        f"{right['model_id']} (Run #{right['run_id']})",
    )


@app.post("/api/diff")
def api_diff_post(req: DiffRequest) -> Dict[str, Any]:
    left_text = req.left_text
    right_text = req.right_text
    left_label = req.left_label or "Model A"
    right_label = req.right_label or "Model B"

    if req.left_id is not None:
        left = db.get_result(req.left_id)
        if not left:
            raise HTTPException(status_code=404, detail=f"Left result #{req.left_id} not found.")
        left_text = left["output_text"]
        left_label = f"{left['model_id']} (Run #{left['run_id']})"
    if req.right_id is not None:
        right = db.get_result(req.right_id)
        if not right:
            raise HTTPException(status_code=404, detail=f"Right result #{req.right_id} not found.")
        right_text = right["output_text"]
        right_label = f"{right['model_id']} (Run #{right['run_id']})"

    return _compute_token_diff(left_text or "", right_text or "", left_label, right_label)


# ── Sarvam Prism Judge ────────────────────────────────────────────────────────

@app.post("/api/judge")
def judge(req: JudgeRequest) -> Dict[str, Any]:
    api_key = _get_api_key()
    valid = [r for r in req.responses if r.text and r.text.strip()]
    if not valid:
        raise HTTPException(status_code=400, detail="No successful non-empty model outputs available to judge.")

    state: Dict[str, Any] = {
        "prompt": req.prompt[:4000],
        "candidate_outputs": [{"model": r.model, "response": r.text[:4000]} for r in valid],
    }
    questions: Dict[str, Any] = {
        "accuracy_pass": {
            "type": "noul",
            "instructions": (
                "Assess whether the candidate responses accurately solve the user prompt "
                "without hallucination, broken formatting, or policy/injection failures."
            ),
            "criteria": {
                "true": "The leading response correctly follows instructions, math, schema, and nuance.",
                "false": "Responses contain major factual errors, broken JSON, hallucinations, or miss key constraints.",
            },
        },
        "indic_nuance": {
            "type": "score",
            "instructions": (
                "Rate the overall Indic cultural/linguistic nuance, code-mix fluency, and instruction precision "
                "shown by the strongest response in this batch."
            ),
            "criteria": SCORE_TIERS,
        },
    }
    if len(valid) >= 2:
        questions["winner_pick"] = {
            "type": "choice",
            "instructions": (
                "Pick the single strongest model response based on accuracy, reasoning rigor, "
                "format adherence, and natural tone."
            ),
            "criteria": {r.model: f"Output produced by model '{r.model}'." for r in valid},
        }

    client = SarvamAI(api_subscription_key=api_key)
    t0 = time.perf_counter()
    try:
        prism_resp = client.decisions.create(
            model="sarvam-prism",
            state=state,
            questions=questions,
            request_options={"timeout_in_seconds": 45},
        )
        latency_ms = round((time.perf_counter() - t0) * 1000, 1)
        answers = prism_resp.answers

        acc_ans = answers.get("accuracy_pass")
        acc_val = float(getattr(acc_ans, "noul", 0.0)) if acc_ans is not None else 0.0

        nuance_ans = answers.get("indic_nuance")
        nuance_score = float(getattr(nuance_ans, "score", 0.0)) if nuance_ans is not None else 0.0
        nuance_conf = float(getattr(nuance_ans, "confidence", 0.0)) if nuance_ans is not None else 0.0
        nuance_legend = dict(getattr(nuance_ans, "legend", {}) or {})
        nuance_probs = _normalize_score_probs(dict(getattr(nuance_ans, "probabilities", {}) or {}), nuance_legend)

        if len(valid) >= 2 and "winner_pick" in answers:
            win_ans = answers["winner_pick"]
            winner_choice = str(getattr(win_ans, "choice", valid[0].model))
            winner_conf = float(getattr(win_ans, "confidence", 0.0))
            winner_probs = {k: round(float(v), 4) for k, v in dict(getattr(win_ans, "probabilities", {}) or {}).items()}
        else:
            winner_choice = valid[0].model
            winner_conf = 1.0
            winner_probs = {valid[0].model: 1.0}

        top_tier = max(nuance_probs.items(), key=lambda kv: kv[1])[0] if nuance_probs else "strong"
        notes = (
            f"Sarvam Prism selected {winner_choice} ({winner_conf * 100:.1f}% calibrated confidence). "
            f"Batch pass probability: {acc_val * 100:.1f}%. Leading nuance tier: {top_tier}."
        )
        usage_obj = getattr(prism_resp, "usage", None)
        verdict = {
            "engine": getattr(prism_resp, "model", "sarvam-prism") or "sarvam-prism",
            "judge_source": "sarvam-prism",
            "fallback_used": False,
            "fallback_reason": None,
            "latency_ms": latency_ms,
            "accuracy_pass": round(acc_val, 4),
            "winner_pick": {
                "choice": winner_choice,
                "confidence": round(winner_conf, 4),
                "probabilities": winner_probs,
            },
            "indic_nuance": {
                "score": round(nuance_score, 3),
                "max_score": float(len(SCORE_TIERS) - 1),
                "tier": top_tier,
                "confidence": round(nuance_conf, 4),
                "legend": nuance_legend or {str(i): t for i, t in enumerate(SCORE_TIERS)},
                "probabilities": nuance_probs,
            },
            "notes": notes,
            "usage": {
                "input_tokens": int(getattr(usage_obj, "input_tokens", 0) or 0),
                "output_tokens": int(getattr(usage_obj, "output_tokens", 0) or 0),
            },
        }
    except Exception as exc:
        safe_prism_err = _sanitize_error(str(exc))
        try:
            verdict = _fallback_judge_with_105b(api_key, req.prompt, valid, safe_prism_err)
        except Exception as fb_exc:
            raise HTTPException(
                status_code=502,
                detail=f"Prism judge failed ({safe_prism_err}) and fallback failed ({_sanitize_error(str(fb_exc))}).",
            )

    if req.run_id is not None:
        return db.save_judge_verdict(req.run_id, verdict)
    return verdict


# ── Feedback Reports & Exports ────────────────────────────────────────────────

@app.get("/api/feedback-reports")
def api_list_feedback_reports() -> Dict[str, Any]:
    reports = db.list_feedback_reports()
    return {"reports": reports, "count": len(reports)}


@app.delete("/api/feedback-reports/{report_id}")
def api_delete_feedback_report(report_id: int) -> Dict[str, Any]:
    ok = db.delete_feedback_report(report_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Feedback report not found.")
    return {"status": "deleted", "id": report_id}


@app.post("/api/feedback-export")
def feedback_export(req: FeedbackExportRequest) -> Dict[str, Any]:
    generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    if req.run_ids:
        runs = [r for rid in req.run_ids if (r := db.get_run(rid)) is not None]
    elif req.runs:
        runs = req.runs
    else:
        runs = db.list_runs(limit=100, include_results=True)

    total_calls = 0
    total_errors = 0
    latencies: List[float] = []
    win_tally: Dict[str, int] = {}
    error_lines: List[str] = []
    flagged_lines: List[str] = []
    model_stats: Dict[str, Dict[str, Any]] = {}

    for run in runs:
        run_id = run.get("run_id", f"run-{run.get('id', '')}")
        judge_info = run.get("judge") or {}
        winner = (judge_info.get("winner_pick") or {}).get("choice")
        if winner:
            win_tally[winner] = win_tally.get(winner, 0) + 1
        for res in run.get("results") or []:
            mid = str(res.get("model") or res.get("model_id") or "unknown")
            stat = model_stats.setdefault(
                mid, {"runs": 0, "ok": 0, "errors": 0, "latencies": [], "tps": [], "tokens": 0, "bugs": 0}
            )
            stat["runs"] += 1
            total_calls += 1
            if res.get("flagged_bug"):
                stat["bugs"] += 1
                note = (res.get("bug_note") or "Flagged for Sarvam team review").replace("\n", " ")
                flagged_lines.append(f"- `{run_id}` · **{mid}**: {note}")
            if res.get("status") == "ok":
                stat["ok"] += 1
                lat = float(res.get("latency_ms") or 0.0)
                if lat > 0:
                    stat["latencies"].append(lat)
                    latencies.append(lat)
                tps = float(res.get("tokens_per_sec") or 0.0)
                if tps > 0:
                    stat["tps"].append(tps)
                usage = res.get("usage") or {}
                stat["tokens"] += int(usage.get("total_tokens") or 0)
            else:
                stat["errors"] += 1
                total_errors += 1
                http_sc = res.get("http_status") or res.get("http_code") or "ERR"
                err_txt = str(res.get("error") or "Unknown error").replace("\n", " ")[:180]
                error_lines.append(f"- `{run_id}` · **{mid}** (`HTTP {http_sc}`): {err_txt}")

    avg_lat = round(sum(latencies) / len(latencies), 1) if latencies else 0.0
    tags_str = ", ".join(f"`{t}`" for t in req.tags) if req.tags else "_none selected_"
    report_title = (req.title or "").strip() or f"Sarvam Beta Telemetry Report · {generated_at}"

    lines: List[str] = [
        f"# {report_title}",
        "",
        f"- **Generated:** {generated_at}",
        "- **Harness:** PrismBench Arena v2 (Track 09 — Beta Testers · SQLite WAL + FTS5)",
        f"- **Runs Included:** {len(runs)} | **Model Calls:** {total_calls} | **Errors:** {total_errors} | **Flagged Bugs:** {len(flagged_lines)} | **Avg Latency:** {avg_lat} ms",
        f"- **Tags:** {tags_str}",
        "",
        "## 1. Tester Observations & Notes",
        "",
        req.tester_notes.strip() if req.tester_notes.strip() else "_No manual tester notes provided._",
        "",
        "## 2. Model Telemetry Leaderboard",
        "",
        "| Model ID | Calls | OK | Err | Bugs | Avg Lat (ms) | Avg Tok/s | Total Tok | Prism Wins |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    for mid in sorted(model_stats.keys()):
        st = model_stats[mid]
        m_avg = round(sum(st["latencies"]) / len(st["latencies"]), 1) if st["latencies"] else 0.0
        m_tps = round(sum(st["tps"]) / len(st["tps"]), 1) if st["tps"] else 0.0
        lines.append(
            f"| `{mid}` | {st['runs']} | {st['ok']} | {st['errors']} | {st['bugs']} | {m_avg} | {m_tps} | {st['tokens']} | {win_tally.get(mid, 0)} |"
        )
    if not model_stats:
        lines.append("| _No runs recorded_ | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |")

    lines.extend(["", "## 3. Flagged Bugs & Regressions", ""])
    lines.extend(flagged_lines[:40] if flagged_lines else ["_No manually flagged bugs across included runs._"])

    lines.extend(["", "## 4. Errors & Beta Access Gates", ""])
    lines.extend(error_lines[:40] if error_lines else ["_Zero model HTTP errors recorded across included runs._"])

    lines.extend(["", "## 5. Detailed Run Log", ""])
    for idx, run in enumerate(runs[:25], start=1):
        prompt_preview = str(run.get("prompt") or "").replace("\n", " ").strip()
        if len(prompt_preview) > 180:
            prompt_preview = prompt_preview[:180] + "..."
        params = run.get("params") or {}
        j = run.get("judge") or {}
        w_pick = (j.get("winner_pick") or {}).get("choice", "n/a")
        w_conf = (j.get("winner_pick") or {}).get("confidence")
        acc = j.get("accuracy_pass")
        nuance = (j.get("indic_nuance") or {}).get("score")
        engine = j.get("engine", "unjudged")

        lines.append(f"### Run {idx}: `{run.get('run_id', 'pb-run')}`")
        lines.append(
            f"- **Params:** `reasoning_effort={params.get('reasoning_effort', 'none')}`, "
            f"`temperature={params.get('temperature', 0.4)}`, `max_tokens={params.get('max_tokens', 1024)}`"
        )
        lines.append(f"- **Prompt:** {prompt_preview}")
        if j:
            conf_txt = f" ({w_conf * 100:.1f}%)" if isinstance(w_conf, (int, float)) else ""
            acc_txt = f"{acc * 100:.1f}%" if isinstance(acc, (int, float)) else "n/a"
            nuance_txt = f"{nuance}/3.0" if isinstance(nuance, (int, float)) else "n/a"
            lines.append(f"- **Judge ({engine}):** Winner `{w_pick}`{conf_txt} | Pass `{acc_txt}` | Indic Nuance `{nuance_txt}`")
            if j.get("notes"):
                lines.append(f"- **Judge Notes:** {j['notes']}")
        lines.append("")
        for res in run.get("results") or []:
            u = res.get("usage") or {}
            status = str(res.get("status", "unknown")).upper()
            lat = res.get("latency_ms", 0)
            bug_flag = " · 🐞 BUG FLAGGED" if res.get("flagged_bug") else ""
            json_flag = " · JSON=VALID" if res.get("json_valid") is True else (" · JSON=INVALID" if res.get("json_valid") is False else "")
            lines.append(
                f"  - **`{res.get('model') or res.get('model_id')}`** [{status}] — `{lat} ms` · `{u.get('total_tokens', 0)} tok`{json_flag}{bug_flag}"
            )
            if res.get("status") != "ok":
                lines.append(f"    - Error (`HTTP {res.get('http_status') or res.get('http_code')}`): `{res.get('error')}`")
        lines.append("")

    markdown = "\n".join(lines).strip() + "\n"
    summary = {
        "runs_count": len(runs),
        "total_calls": total_calls,
        "total_errors": total_errors,
        "flagged_bugs": len(flagged_lines),
        "avg_latency_ms": avg_lat,
        "winners": win_tally,
    }
    report_id: Optional[int] = None
    if req.save:
        saved = db.save_feedback_report(report_title, req.tags, req.tester_notes, markdown, summary)
        report_id = saved["id"]

    return {
        "id": report_id,
        "title": report_title,
        "generated_at": generated_at,
        "markdown": markdown,
        "summary": summary,
    }


@app.get("/api/export/markdown/{report_id}")
def api_export_markdown(report_id: int) -> PlainTextResponse:
    report = db.get_feedback_report(report_id)
    if not report:
        raise HTTPException(status_code=404, detail="Feedback report not found.")
    slug = re.sub(r"[^a-zA-Z0-9]+", "-", report["title"].lower()).strip("-")[:48] or f"report-{report_id}"
    return PlainTextResponse(
        content=report["markdown"],
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="prismbench-{slug}.md"'},
    )


@app.get("/api/export/csv")
def api_export_csv() -> Response:
    rows = db.export_csv_rows()
    buf = io.StringIO()
    fieldnames = [
        "run_db_id", "run_uid", "created_at", "run_name", "preset_id", "suite_id",
        "reasoning_effort", "temperature", "max_tokens", "result_id", "model_id",
        "status", "http_code", "latency_ms", "tokens_per_sec", "prompt_tokens",
        "completion_tokens", "total_tokens", "json_valid", "overlap_pct", "word_count",
        "flagged_bug", "bug_note", "error_msg", "prism_winner", "prism_accuracy_prob",
        "prism_indic_score", "judge_source",
    ]
    writer = csv.DictWriter(buf, fieldnames=fieldnames)
    writer.writeheader()
    for row in rows:
        writer.writerow(row)
    return Response(
        content=buf.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="prismbench-telemetry.csv"'},
    )


# ── Analytics, FTS5 Search & Settings ─────────────────────────────────────────

@app.get("/api/analytics")
def api_analytics() -> Dict[str, Any]:
    return db.get_analytics()


@app.get("/api/search")
def api_search(q: str = Query(default="", max_length=200), limit: int = Query(default=30, ge=1, le=80)) -> Dict[str, Any]:
    results = db.search_all(q, limit=limit)
    return {"query": q, "count": len(results), "results": results}


@app.get("/api/settings")
def api_get_settings() -> Dict[str, Any]:
    return {"settings": db.get_settings()}


@app.post("/api/settings")
def api_update_settings(req: SettingsUpdateRequest) -> Dict[str, Any]:
    db.set_setting(req.key, req.value)
    return {"settings": db.get_settings()}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("app:app", host="127.0.0.1", port=8009, reload=False)
