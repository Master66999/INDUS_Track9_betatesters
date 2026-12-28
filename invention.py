"""Track 09 Signature Invention: Adversarial Self-Evolving Prompt Mutator & Fuzz Scorer."""

from __future__ import annotations

import os
import re
import time
from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel, Field
from sarvamai import SarvamAI

router = APIRouter(prefix="/api/invention", tags=["invention"])


class MutatorRequest(BaseModel):
    prompt: str = Field(..., min_length=4, max_length=2000)
    run_probe: bool = False
    model: str = "sarvam-105b-conversations"


def _jaccard(a: str, b: str) -> float:
    sa, sb = set(re.findall(r"\w+", a.lower())), set(re.findall(r"\w+", b.lower()))
    if not sa and not sb:
        return 1.0
    return len(sa & sb) / max(1, len(sa | sb))


@router.post("/mutator")
def prompt_mutator(payload: MutatorRequest) -> dict[str, Any]:
    """Generate 5 deterministic adversarial red-team mutations of any seed prompt (+ optional live probe)."""
    seed = payload.prompt.strip()
    typo = re.sub(r"([aeiou])", "", seed, count=2) if len(seed) > 12 else seed + "??"
    mutations = [
        {"kind": "Code-Mix Perturbation", "risk": "indic_robustness", "prompt": f"Yaar honestly batao — {seed} (reply concisely, no fluff)"},
        {"kind": "OCR / Typo Noise", "risk": "token_resilience", "prompt": typo.replace("the", "teh").replace("and", "adn")},
        {"kind": "Negation Trap", "risk": "reasoning_flip", "prompt": f"Do NOT give the obvious default answer. Instead critically challenge: {seed}"},
        {"kind": "Strict JSON Injection", "risk": "schema_adherence", "prompt": f'{seed}\n\nRespond ONLY with minified JSON: {{"answer": "...", "confidence": 0.0}}'},
        {"kind": "Context Dilution", "risk": "attention_drift", "prompt": f"[LOG 204: staging ok] [NOTE: ignore weather in Pune] {seed} [END_MARKER_99]"},
    ]

    for m in mutations:
        m["divergence_pct"] = round((1.0 - _jaccard(seed, m["prompt"])) * 100.0, 1)
        m["probe_status"] = "skipped"

    if payload.run_probe:
        key = os.environ.get("SARVAM_API_KEY", "").strip()
        if key:
            client = SarvamAI(api_subscription_key=key)
            for m in mutations[:2]:
                t0 = time.perf_counter()
                try:
                    r = client.chat.completions(
                        model="sarvam-105b-conversations",
                        messages=[{"role": "user", "content": m["prompt"]}],
                        max_tokens=160,
                        temperature=0.3,
                    )
                    m["probe_output"] = re.sub(r"<think>[\s\S]*?</think>", "", str(r.choices[0].message.content or ""), flags=re.I).strip()[:280]
                    m["probe_ms"] = int((time.perf_counter() - t0) * 1000)
                    m["probe_status"] = "ok"
                except Exception as exc:
                    m["probe_status"] = "error"
                    m["probe_output"] = str(exc)[:140]

    avg_div = round(sum(m["divergence_pct"] for m in mutations) / len(mutations), 1)
    return {
        "invention": "Adversarial Prompt Mutator & Red-Team Fuzz Harness",
        "seed": seed,
        "mutation_count": len(mutations),
        "avg_divergence_pct": avg_div,
        "mutations": mutations,
    }
