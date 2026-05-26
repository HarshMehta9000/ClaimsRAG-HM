import argparse
import logging
import os
import pathlib
import threading
from typing import Optional

from dotenv import load_dotenv

load_dotenv()

DATA_PATH = pathlib.Path(__file__).parent / "data" / "denials.csv"
LOGGER = logging.getLogger("claims_rag")
_AGENT = None
_AGENT_LOCK = threading.Lock()


def _configure_logging() -> None:
    level = os.getenv("LOG_LEVEL", "INFO").upper()
    logging.basicConfig(
        level=getattr(logging, level, logging.INFO),
        format="%(asctime)s %(levelname)s %(name)s - %(message)s",
    )
    logging.getLogger("claims_rag").setLevel(getattr(logging, level, logging.INFO))


_configure_logging()


class ClaimsRAGAgent:
    def __init__(self, csv_path: pathlib.Path):
        from graph_index import ClaimsGraphIndex
        from retriever import HybridRRFSearcher
        from router import OptionalLLMRouter

        self.csv_path = csv_path
        self.searcher = HybridRRFSearcher(csv_path)
        self.graph_index = ClaimsGraphIndex(csv_path)
        self.router = OptionalLLMRouter()

    def answer(self, question: str) -> str:
        from synthesizer import synthesize_answer

        decision = self.router.route(question)
        LOGGER.info(
            "Router selected route=%s confidence=%.2f rationale=%s",
            decision.route,
            decision.confidence,
            decision.rationale,
        )

        constraints = self.searcher.extract_constraints(question)

        if decision.route == "graph":
            graph_answer = self.graph_index.answer(question, constraints)
            if graph_answer and "no matching" not in graph_answer.lower():
                return graph_answer
            LOGGER.info("Graph route fell through; using vector synthesis.")

        diagnostics = self.searcher.search_with_diagnostics(
            question,
            top_k=6,
            candidate_n=80,
            diversify=True,
        )
        LOGGER.info(
            "Vector diagnostics: top_score=%.4f mean_score=%.4f used_dense=%s",
            diagnostics.top_score,
            diagnostics.mean_score,
            diagnostics.used_dense,
        )

        if self.searcher.is_low_confidence(diagnostics):
            rewritten = self.searcher.rewrite_query(question)
            LOGGER.info("Low-confidence retrieval detected. Rewritten query=%r", rewritten)
            graph_answer = self.graph_index.answer(rewritten, constraints)
            if graph_answer and "no matching" not in graph_answer.lower():
                return (
                    graph_answer
                    + f"\n\nSelf-reflection note: vector confidence was low (score={diagnostics.top_score:.4f}), "
                    "so the agent reformulated the query and consulted the graph index."
                )

        return synthesize_answer(question, self.searcher)


def _get_agent() -> ClaimsRAGAgent:
    global _AGENT
    if _AGENT is None:
        with _AGENT_LOCK:
            if _AGENT is None:
                _AGENT = ClaimsRAGAgent(DATA_PATH)
    return _AGENT


def answer(question: str) -> str:
    """Entry point used by eval.py and external callers."""
    try:
        return _get_agent().answer(question)
    except Exception as e:  # pragma: no cover - defensive entrypoint
        LOGGER.exception("Failed to answer question: %s", e)
        return f"Error: {e}"


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--question", required=True)
    args = parser.parse_args()
    print(answer(args.question))
