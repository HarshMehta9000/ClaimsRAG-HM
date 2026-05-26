import json
import logging
import os
from dataclasses import dataclass
from typing import Optional

LOGGER = logging.getLogger("claims_rag.router")


@dataclass
class RouteDecision:
    route: str
    rationale: str
    confidence: float = 1.0
    rewritten_question: Optional[str] = None


class HeuristicRouter:
    def route(self, question: str) -> RouteDecision:
        q = question.lower()

        if any(k in q for k in ["connected", "connection", "relationship", "path between", "graph"]):
            return RouteDecision(route="graph", rationale="Connection-style question detected.", confidence=0.92)

        compare_markers = ["compare", "versus", "vs", "across", "between"]
        if any(k in q for k in compare_markers) and ("payer" in q or "denial" in q or "department" in q):
            return RouteDecision(route="graph", rationale="Comparative analytical question detected.", confidence=0.82)

        if "how are" in q and "connected" in q:
            return RouteDecision(route="graph", rationale="Explicit multi-hop relationship question.", confidence=0.95)

        return RouteDecision(route="vector", rationale="Defaulting to hybrid vector retrieval.", confidence=0.75)


class OptionalLLMRouter:
    """
    Optional router that uses OpenAI only when explicitly enabled.
    Falls back to heuristics for offline-first operation.
    """

    def __init__(self):
        self.heuristic = HeuristicRouter()

    def route(self, question: str) -> RouteDecision:
        if os.getenv("USE_OPENAI_ROUTER", "0") != "1":
            return self.heuristic.route(question)

        api_key = os.getenv("OPENAI_API_KEY")
        if not api_key:
            LOGGER.info("OpenAI router disabled because OPENAI_API_KEY is missing.")
            return self.heuristic.route(question)

        try:
            from openai import OpenAI  # type: ignore
        except Exception:
            LOGGER.info("OpenAI package unavailable; using heuristic router.")
            return self.heuristic.route(question)

        client = OpenAI(api_key=api_key)
        prompt = (
            "You are a routing model for a healthcare claims QA system. "
            "Return only JSON with keys route, rationale, confidence. "
            "Allowed route values: vector, graph. "
            "Use graph for multi-hop or relationship queries; use vector for direct lookup, retrieval, or simple analytics."
        )
        try:
            response = client.responses.create(
                model=os.getenv("OPENAI_MODEL", "gpt-4o-mini"),
                input=[
                    {"role": "system", "content": prompt},
                    {"role": "user", "content": question},
                ],
            )
            text = getattr(response, "output_text", "") or ""
            payload = json.loads(text)
            route = str(payload.get("route", "vector")).strip().lower()
            if route not in {"vector", "graph"}:
                route = "vector"
            return RouteDecision(
                route=route,
                rationale=str(payload.get("rationale", "LLM route selection.")),
                confidence=float(payload.get("confidence", 0.7)),
            )
        except Exception as e:
            LOGGER.warning("OpenAI router failed (%s). Falling back to heuristics.", e)
            return self.heuristic.route(question)
