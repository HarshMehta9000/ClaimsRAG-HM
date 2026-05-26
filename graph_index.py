import json
import logging
import pickle
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional

import networkx as nx
import pandas as pd

LOGGER = logging.getLogger("claims_rag.graph")


@dataclass
class GraphAnswer:
    route: str
    summary: str
    supporting_paths: List[Dict]


class ClaimsGraphIndex:
    """
    Lightweight local GraphRAG index over denials data.

    Graph shape:
    - PAYER -> CLAIM
    - CLAIM -> DEPARTMENT / STATUS / DENIAL_REASON / SERVICE_DATE
    - PAYER -> DENIED_FOR -> DENIAL_REASON   (aggregated count)
    - DEPARTMENT -> HAS_DENIAL_REASON -> DENIAL_REASON (aggregated count)
    """

    def __init__(self, csv_path: Path, cache_dir: Optional[Path] = None):
        self.csv_path = Path(csv_path)
        if not self.csv_path.exists():
            raise FileNotFoundError(f"CSV not found: {self.csv_path}")

        self.df = pd.read_csv(self.csv_path)
        self.cache_dir = Path(cache_dir) if cache_dir else (self.csv_path.parent / ".cache")
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self.graph_path = self.cache_dir / "claims_graph.gpickle"
        self.stats_path = self.cache_dir / "claims_graph_stats.json"
        self.graph = self._load_or_build()

    def _load_or_build(self) -> nx.MultiDiGraph:
        if self.graph_path.exists():
            try:
                with open(self.graph_path, "rb") as f:
                    graph = pickle.load(f)
                return graph
            except Exception as e:
                LOGGER.warning("Failed to load graph cache (%s). Rebuilding.", e)
        return self.build_and_persist()

    def build_and_persist(self) -> nx.MultiDiGraph:
        graph = nx.MultiDiGraph()

        payer_reason_counts = Counter()
        department_reason_counts = Counter()
        payer_department_counts = Counter()

        for _, row in self.df.iterrows():
            claim_id = str(row["claim_id"])
            payer = str(row["payer"])
            department = str(row["department"])
            reason = str(row["denial_reason"])
            status = str(row["status"])
            service_date = str(row["service_date"])

            claim_node = f"CLAIM::{claim_id}"
            payer_node = f"PAYER::{payer}"
            dept_node = f"DEPARTMENT::{department}"
            reason_node = f"REASON::{reason}"
            status_node = f"STATUS::{status}"
            date_node = f"DATE::{service_date}"

            for node, node_type, label in [
                (claim_node, "claim", claim_id),
                (payer_node, "payer", payer),
                (dept_node, "department", department),
                (reason_node, "reason", reason),
                (status_node, "status", status),
                (date_node, "date", service_date),
            ]:
                if node not in graph:
                    graph.add_node(node, type=node_type, label=label)

            graph.add_edge(payer_node, claim_node, relation="HAS_CLAIM")
            graph.add_edge(claim_node, dept_node, relation="IN_DEPARTMENT")
            graph.add_edge(claim_node, reason_node, relation="HAS_DENIAL_REASON")
            graph.add_edge(claim_node, status_node, relation="HAS_STATUS")
            graph.add_edge(claim_node, date_node, relation="ON_SERVICE_DATE")

            if status.lower() == "denied":
                payer_reason_counts[(payer, reason)] += 1
                department_reason_counts[(department, reason)] += 1
                payer_department_counts[(payer, department)] += 1

        for (payer, reason), count in payer_reason_counts.items():
            graph.add_edge(
                f"PAYER::{payer}",
                f"REASON::{reason}",
                relation="DENIED_FOR",
                weight=count,
            )
        for (department, reason), count in department_reason_counts.items():
            graph.add_edge(
                f"DEPARTMENT::{department}",
                f"REASON::{reason}",
                relation="HAS_DENIAL_REASON",
                weight=count,
            )
        for (payer, department), count in payer_department_counts.items():
            graph.add_edge(
                f"PAYER::{payer}",
                f"DEPARTMENT::{department}",
                relation="SEES_DENIALS_IN",
                weight=count,
            )

        try:
            with open(self.graph_path, "wb") as f:
                pickle.dump(graph, f)
            stats = {
                "nodes": graph.number_of_nodes(),
                "edges": graph.number_of_edges(),
                "claims": int(len(self.df)),
                "denied_claims": int((self.df["status"].astype(str).str.lower() == "denied").sum()),
            }
            self.stats_path.write_text(json.dumps(stats, indent=2))
        except Exception as e:
            LOGGER.warning("Failed to persist graph cache: %s", e)

        LOGGER.info(
            "Built graph with %s nodes and %s edges",
            graph.number_of_nodes(),
            graph.number_of_edges(),
        )
        return graph

    def refresh(self) -> None:
        self.df = pd.read_csv(self.csv_path)
        self.graph = self.build_and_persist()

    def answer(self, question: str, constraints: Optional[Dict[str, Optional[str]]] = None) -> Optional[str]:
        constraints = constraints or {}
        q = question.lower()

        payers = [p for p in sorted(self.df["payer"].dropna().astype(str).unique()) if p.lower() in q]
        department = constraints.get("department")
        status = constraints.get("status")
        reason = constraints.get("denial_reason")

        if "connect" in q or "relationship" in q or len(payers) >= 2:
            return self._answer_connections(payers=payers, department=department, status=status, reason=reason)
        if department or payers or reason:
            return self._answer_filtered_graph(payers=payers, department=department, status=status, reason=reason)
        return self._answer_global_pattern()

    def _filter_denied_scope(
        self,
        payers: Optional[List[str]] = None,
        department: Optional[str] = None,
        status: Optional[str] = None,
        reason: Optional[str] = None,
    ) -> pd.DataFrame:
        df = self.df.copy()
        if status:
            df = df[df["status"].astype(str).str.lower() == status.lower()]
        if payers:
            df = df[df["payer"].astype(str).isin(payers)]
        if department:
            df = df[df["department"].astype(str).str.lower() == department.lower()]
        if reason:
            df = df[df["denial_reason"].astype(str).str.lower() == reason.lower()]
        return df

    def _answer_connections(
        self,
        payers: List[str],
        department: Optional[str],
        status: Optional[str],
        reason: Optional[str],
    ) -> str:
        effective_status = status or "Denied"
        df = self._filter_denied_scope(payers=payers, department=department, status=effective_status, reason=reason)
        if df.empty:
            return "Graph route found no matching claim relationships in the requested scope."

        by_payer = defaultdict(Counter)
        for _, row in df.iterrows():
            by_payer[str(row["payer"])][str(row["denial_reason"])] += 1

        scope_bits = []
        if payers:
            scope_bits.append(f"payers={', '.join(payers)}")
        if department:
            scope_bits.append(f"department={department}")
        if effective_status:
            scope_bits.append(f"status={effective_status}")
        scope = ", ".join(scope_bits) if scope_bits else "full graph"

        lines = [f"GraphRAG relationship summary ({scope}):"]
        common_reasons = Counter(df["denial_reason"].astype(str).tolist()).most_common(5)
        if common_reasons:
            lines.append(
                "Shared denial reasons linking the requested entities: "
                + ", ".join(f"{name} ({count})" for name, count in common_reasons)
                + "."
            )
        for payer, counts in by_payer.items():
            top = ", ".join(f"{name} ({count})" for name, count in counts.most_common(3))
            lines.append(f"- {payer} connects through: {top}")

        if department:
            lines.append(
                f"Within {department}, the graph contains {len(df)} claims across {df['payer'].nunique()} payer(s)."
            )
        return "\n".join(lines)

    def _answer_filtered_graph(
        self,
        payers: List[str],
        department: Optional[str],
        status: Optional[str],
        reason: Optional[str],
    ) -> str:
        effective_status = status or "Denied"
        df = self._filter_denied_scope(payers=payers or None, department=department, status=effective_status, reason=reason)
        if df.empty:
            df = self._filter_denied_scope(payers=payers or None, department=department, status=None, reason=reason)
        if df.empty:
            return "Graph route found no matching subgraph for that query."

        top_reasons = Counter(df["denial_reason"].astype(str).tolist()).most_common(5)
        top_payers = Counter(df["payer"].astype(str).tolist()).most_common(5)

        scope = []
        if payers:
            scope.append(f"payers={', '.join(payers)}")
        if department:
            scope.append(f"department={department}")
        if status:
            scope.append(f"status={status}")
        if reason:
            scope.append(f"denial_reason={reason}")
        scope_text = ", ".join(scope) if scope else "full graph"

        examples = []
        for _, row in df.head(3).iterrows():
            examples.append(
                f"{row['claim_id']} ({row['department']}, {row['payer']}, {row['status']}) -> {row['denial_reason']}"
            )

        return (
            f"GraphRAG summary ({scope_text}): {len(df)} matching claims. "
            f"Top denial reasons: {', '.join(f'{r} ({c})' for r, c in top_reasons)}. "
            f"Top payers: {', '.join(f'{p} ({c})' for p, c in top_payers)}. "
            f"Examples: {'; '.join(examples)}."
        )

    def _answer_global_pattern(self) -> str:
        denied = self.df[self.df["status"].astype(str).str.lower() == "denied"]
        top_reasons = Counter(denied["denial_reason"].astype(str).tolist()).most_common(5)
        top_departments = Counter(denied["department"].astype(str).tolist()).most_common(5)
        return (
            "GraphRAG global summary: "
            f"denied claim network contains {len(denied)} denied claims. "
            f"Top denial reasons: {', '.join(f'{r} ({c})' for r, c in top_reasons)}. "
            f"Top departments: {', '.join(f'{d} ({c})' for d, c in top_departments)}."
        )
