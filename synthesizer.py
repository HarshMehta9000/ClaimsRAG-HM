import json
import logging
import os
from collections import Counter
from dataclasses import asdict, dataclass
from typing import Any, Dict, List, Optional, Tuple

import pandas as pd

from retriever import HybridRRFSearcher

LOGGER = logging.getLogger("claims_rag.synthesizer")


@dataclass
class EvidencePack:
    question: str
    constraints: Dict[str, Optional[str]]
    scope_note: str
    rows_considered: int
    # Kept name for backwards compatibility, but can store any "top items" (payer/status/etc)
    top_denial_reasons: List[Dict[str, Any]]
    examples: List[Dict[str, Any]]


# -----------------------------
# Intent detection
# -----------------------------
def _detect_enumeration(question: str) -> Optional[str]:
    q = question.lower()

    markers = ["list", "show", "what are", "give me", "enumerate", "unique", "all the"]
    if not any(m in q for m in markers):
        return None

    if any(m in q for m in ["most", "common", "top", "often", "frequent", "occurs the most"]):
        return None

    if "denial reason" in q or "denial reasons" in q or ("reasons" in q and "denial" in q):
        return "denial_reason"
    if "payer" in q or "payers" in q or "insurance" in q or "insurer" in q:
        return "payer"
    if "department" in q or "departments" in q or "specialty" in q or "specialties" in q:
        return "department"
    if "status" in q or "statuses" in q:
        return "status"
    return "unknown"


def _detect_analytics(question: str) -> bool:
    q = question.lower()
    markers = [
        "most",
        "common",
        "top",
        "often",
        "breakdown",
        "distribution",
        "trend",
        "why do",
        "why are",
        "how often",
        "frequent",
        "causes",
        "occurs the most",
        "count",
        "counts",
        "highest",
        "lowest",
    ]
    return any(m in q for m in markers)


def _detect_analytics_dimension(question: str) -> str:
    q = question.lower()

    if "status" in q or "statuses" in q:
        return "status"
    if "payer" in q or "payers" in q or "insurance" in q or "insurer" in q or "carrier" in q or "plan" in q:
        return "payer"
    if "department" in q or "departments" in q or "specialty" in q or "specialties" in q or "service line" in q:
        return "department"

    return "denial_reason"


# -----------------------------
# Helpers
# -----------------------------
def _format_examples(rows: List[Dict[str, Any]], limit: int = 3) -> List[Dict[str, Any]]:
    ex = []
    for r in rows[:limit]:
        ex.append(
            {
                "claim_id": r.get("claim_id"),
                "department": r.get("department"),
                "payer": r.get("payer"),
                "status": r.get("status"),
                "service_date": r.get("service_date"),
                "denial_reason": r.get("denial_reason"),
                "amount": r.get("amount"),
            }
        )
    return ex


def _build_top_items_and_examples(
    df_scope: pd.DataFrame,
    dim: str,
    top_n: int = 6,
    examples_n: int = 3,
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    if dim not in df_scope.columns:
        dim = "denial_reason"

    counts = Counter(df_scope[dim].dropna().astype(str).tolist())
    total = sum(counts.values()) or 1

    top_items = [
        {"value": val, "count": int(cnt), "percent": round(100.0 * cnt / total, 1)}
        for val, cnt in counts.most_common(top_n)
    ]

    examples: List[Dict[str, Any]] = []
    used = set()
    for obj in top_items:
        bucket = obj["value"]
        sub = df_scope[df_scope[dim].astype(str) == str(bucket)].head(1)
        for _, row in sub.iterrows():
            cid = str(row.get("claim_id", ""))
            if cid in used:
                continue
            used.add(cid)
            examples.append(
                {
                    "claim_id": row.get("claim_id"),
                    "department": row.get("department"),
                    "payer": row.get("payer"),
                    "status": row.get("status"),
                    "service_date": row.get("service_date"),
                    "denial_reason": row.get("denial_reason"),
                    "amount": row.get("amount"),
                }
            )
        if len(examples) >= examples_n:
            break

    return top_items, examples


def _try_openai_summarize(pack: EvidencePack) -> Optional[str]:
    """
    Optional OpenAI few-shot synthesis.
    - Only runs if USE_OPENAI=1 and OPENAI_API_KEY is set and openai is installed.
    - Never required for correctness; fallback is deterministic templating.
    """
    if os.getenv("USE_OPENAI", "0") != "1":
        LOGGER.info("OpenAI synthesis skipped: USE_OPENAI not enabled.")
        return None

    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key:
        LOGGER.info("OpenAI synthesis skipped: OPENAI_API_KEY not set.")
        return None

    try:
        from openai import OpenAI  # type: ignore
    except Exception:
        LOGGER.warning("OpenAI synthesis skipped: openai package not installed.")
        return None

    client = OpenAI(api_key=api_key)
    model = os.getenv("OPENAI_MODEL", "gpt-4o-mini")

    LOGGER.info(
        "OpenAI synthesis enabled. model=%s scope=%s rows=%s",
        model,
        pack.scope_note,
        pack.rows_considered,
    )

    system = (
        "You are a claims-denial QA assistant. "
        "Answer ONLY using the provided evidence pack. "
        "Use categorical values exactly as provided. "
        "Be concise, factual, and include 1-2 examples when available."
    )

    shot_q = "Which payer occurs the most?"
    shot_a = (
        "Scope: full dataset. Top payers: Aetna (120, 40.0%), Humana (90, 30.0%). "
        "Examples: C000123 (Cardiology, Aetna, Denied) -> Coding error."
    )

    user = (
        f"Evidence pack (JSON):\n{json.dumps(asdict(pack), ensure_ascii=False)}\n\n"
        "Write the best answer to the user's question. "
        "Include scope_note, list top items with counts/percents, and give examples."
    )

    try:
        resp = client.responses.create(
            model=model,
            input=[
                {"role": "system", "content": system},
                {"role": "user", "content": shot_q},
                {"role": "assistant", "content": shot_a},
                {"role": "user", "content": user},
            ],
        )
        text = getattr(resp, "output_text", None)
        if text:
            LOGGER.info("OpenAI synthesis succeeded via Responses API.")
            return text.strip()
    except Exception as e:
        LOGGER.warning("OpenAI Responses API failed, falling back. Error: %s", e)

    try:
        comp = client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": system},
                {"role": "user", "content": shot_q},
                {"role": "assistant", "content": shot_a},
                {"role": "user", "content": user},
            ],
            temperature=0.2,
        )
        LOGGER.info("OpenAI synthesis succeeded via chat.completions.")
        return comp.choices[0].message.content.strip()
    except Exception as e:
        LOGGER.warning("OpenAI chat.completions failed; skipping. Error: %s", e)
        return None


def _apply_filter(df: pd.DataFrame, col: str, val: str) -> pd.DataFrame:
    return df[df[col].astype(str).str.lower() == val.lower()]


def _build_analytics_scope(
    searcher: HybridRRFSearcher,
    constraints: Dict[str, Optional[str]],
) -> Tuple[pd.DataFrame, str, Dict[str, bool]]:
    """
    Apply filters with progressive relaxation.

    Principle:
    - Keep explicit user intent (department/payer) as long as possible.
    - Relax the most brittle/inferred constraints first (denial_reason, then status).
    - If we relax, clearly state it in scope_note.
    """
    base = searcher.df.copy()

    # NOTE: We don’t have explicit-vs-inferred metadata, so we relax in a safe order.
    # In practice: denial_reason and status are often inferred; dept/payer often explicit.
    ordered_filters: List[Tuple[str, str]] = []
    if constraints.get("department"):
        ordered_filters.append(("department", constraints["department"]))  # keep longer
    if constraints.get("payer"):
        ordered_filters.append(("payer", constraints["payer"]))  # keep longer
    if constraints.get("status"):
        ordered_filters.append(("status", constraints["status"]))  # relax earlier than dept/payer
    if constraints.get("denial_reason"):
        ordered_filters.append(("denial_reason", constraints["denial_reason"]))  # most brittle

    # Relax from the end: denial_reason -> status -> payer -> department
    best_df: Optional[pd.DataFrame] = None
    best_active: List[Tuple[str, str]] = []
    relaxed = False

    for drop_n in range(0, len(ordered_filters) + 1):
        active = ordered_filters[: len(ordered_filters) - drop_n]
        df_try = base
        ok = True
        for col, val in active:
            if col not in df_try.columns:
                ok = False
                break
            df_try = _apply_filter(df_try, col, val)
        if ok and len(df_try) > 0:
            best_df = df_try
            best_active = active
            relaxed = (len(active) != len(ordered_filters))
            break

    if best_df is None:
        scope_note = "Scope: full dataset (no matches after relaxation)."
        relax_info = {"relaxed": True}
        return base, scope_note, relax_info

    bits = [f"{c}={v}" for c, v in best_active] if best_active else []
    scope_note = "Scope: " + (", ".join(bits) if bits else "full dataset")
    if relaxed:
        scope_note += " (relaxed filters)"

    relax_info = {
        "relaxed": relaxed,
        "kept_department": any(c == "department" for c, _ in best_active),
        "kept_payer": any(c == "payer" for c, _ in best_active),
        "kept_status": any(c == "status" for c, _ in best_active),
        "kept_denial_reason": any(c == "denial_reason" for c, _ in best_active),
    }
    return best_df, scope_note, relax_info


# -----------------------------
# Main synthesis
# -----------------------------
def synthesize_answer(question: str, searcher: HybridRRFSearcher) -> str:
    LOGGER.info("Synthesize: question=%r", question)

    enum = _detect_enumeration(question)
    analytics = _detect_analytics(question)
    LOGGER.info("Routing: enum=%s analytics=%s", enum, analytics)

    # -------------------------
    # ENUMERATE
    # -------------------------
    if enum:
        df = searcher.df
        if enum == "denial_reason":
            vals = sorted(df["denial_reason"].dropna().astype(str).unique())
            LOGGER.info("ENUMERATE: denial_reason count=%d", len(vals))
            return "Unique denial reasons:\n" + "\n".join(f"- {v}" for v in vals)
        if enum == "payer":
            vals = sorted(df["payer"].dropna().astype(str).unique())
            LOGGER.info("ENUMERATE: payer count=%d", len(vals))
            return "Unique payers:\n" + "\n".join(f"- {v}" for v in vals)
        if enum == "department":
            vals = sorted(df["department"].dropna().astype(str).unique())
            LOGGER.info("ENUMERATE: department count=%d", len(vals))
            return "Unique departments:\n" + "\n".join(f"- {v}" for v in vals)
        if enum == "status":
            vals = sorted(df["status"].dropna().astype(str).unique())
            LOGGER.info("ENUMERATE: status count=%d", len(vals))
            return "Unique statuses:\n" + "\n".join(f"- {v}" for v in vals)
        LOGGER.info("ENUMERATE: unknown target")
        return "I can list: denial reasons, payers, departments, or statuses."

    constraints = searcher.extract_constraints(question)

    # -------------------------
    # LOOKUP: claim_id
    # -------------------------
    if constraints.get("claim_id"):
        LOGGER.info("LOOKUP: claim_id=%s", constraints.get("claim_id"))
        hit = searcher.search(question, top_k=1, candidate_n=50, diversify=False)
        if hit:
            r = hit[0].row
            return (
                f"Claim {r.get('claim_id')} ({r.get('department')}, {r.get('payer')}) "
                f"has status {r.get('status')} with denial_reason: {r.get('denial_reason')} "
                f"on {r.get('service_date')} (amount {r.get('amount')})."
            )
        return "I couldn't find that claim_id in the dataset."

    # -------------------------
    # ANALYTICS (dimension-aware)
    # -------------------------
    if analytics:
        LOGGER.info("ANALYTICS: starting scope build")

        df, scope_note, relax_info = _build_analytics_scope(searcher, constraints)
        LOGGER.info("ANALYTICS: scope_note=%s rows=%d relax_info=%s", scope_note, len(df), relax_info)

        dim = _detect_analytics_dimension(question)
        LOGGER.info("ANALYTICS: dim=%s", dim)

        top_items, examples = _build_top_items_and_examples(df, dim=dim, top_n=6, examples_n=3)

        top_for_pack = [
            {"denial_reason": t["value"], "count": t["count"], "percent": t["percent"]}
            for t in top_items
        ]

        pack = EvidencePack(
            question=question,
            constraints=constraints,
            scope_note=f"{scope_note}. dimension={dim}.",
            rows_considered=int(len(df)),
            top_denial_reasons=top_for_pack,
            examples=examples,
        )

        # Optional note: user asked about a specific denial_reason but it may not exist in kept scope
        asked_reason = constraints.get("denial_reason")
        asked_dept = constraints.get("department")
        extra_lines: List[str] = []
        if asked_reason and not relax_info.get("kept_denial_reason", False):
            present = int((df["denial_reason"].astype(str).str.lower() == asked_reason.lower()).sum()) if "denial_reason" in df.columns else 0
            if present == 0:
                if asked_dept:
                    extra_lines.append(
                        f"Note: No rows match denial_reason={asked_reason} within department={asked_dept} in this dataset; showing closest scope."
                    )
                else:
                    extra_lines.append(
                        f"Note: No rows match denial_reason={asked_reason} in this dataset scope; showing closest scope."
                    )

        llm = _try_openai_summarize(pack)
        if llm:
            # If we have extra notes, prepend them (keeps transparency)
            if extra_lines:
                return "\n".join(extra_lines) + "\n" + llm
            return llm

        header_map = {
            "payer": "Top payers:",
            "department": "Top departments:",
            "status": "Top statuses:",
            "denial_reason": "Top denial reasons:",
        }

        lines = [f"{pack.scope_note}"]
        lines.extend(extra_lines)
        lines.append(header_map.get(dim, f"Top {dim}:"))

        for t in pack.top_denial_reasons:
            lines.append(f"- {t['denial_reason']}: {t['count']} ({t['percent']}%)")

        if pack.examples:
            ex_str = "; ".join(
                f"{e['claim_id']} ({e['department']}, {e['payer']}, {e['status']}) -> {e['denial_reason']}"
                for e in pack.examples[:2]
            )
            lines.append(f"Examples: {ex_str}.")
        return "\n".join(lines)

    # -------------------------
    # RETRIEVE (default)
    # -------------------------
    LOGGER.info("RETRIEVE: running hybrid search top_k=6 candidate_n=80 diversify=True")
    hits = searcher.search(question, top_k=6, candidate_n=80, diversify=True)
    if not hits:
        return "I couldn't find relevant claims in the dataset. Try adding a payer, department, or denial reason."

    reasons = Counter([h.row.get("denial_reason") for h in hits if h.row.get("denial_reason")]).most_common(5)
    reason_list = ", ".join([r for r, _ in reasons]) if reasons else "N/A"
    examples = _format_examples([h.row for h in hits], limit=3)

    pack = EvidencePack(
        question=question,
        constraints=constraints,
        scope_note="Scope: retrieved top matches (hybrid dense+lexical).",
        rows_considered=len(hits),
        top_denial_reasons=[{"denial_reason": r, "count": int(c), "percent": None} for r, c in reasons],
        examples=examples,
    )

    llm = _try_openai_summarize(pack)
    if llm:
        return llm

    first = hits[0].row
    return (
        f"Most relevant denial reasons: {reason_list}. "
        f"Top match: {first.get('claim_id')} ({first.get('department')}, {first.get('payer')}, {first.get('status')}) "
        f"-> {first.get('denial_reason')} on {first.get('service_date')}."
    )
