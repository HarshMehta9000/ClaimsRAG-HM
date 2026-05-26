import json
import logging
from datetime import datetime
from pathlib import Path
from typing import Dict, List

import pandas as pd

from graph_index import ClaimsGraphIndex
from retriever import HybridRRFSearcher

LOGGER = logging.getLogger("claims_rag.ingestion")


class ClaimsIngestionPipeline:
    REQUIRED_COLS = HybridRRFSearcher.REQUIRED_COLS

    def __init__(self, data_dir: Path):
        self.data_dir = Path(data_dir)
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.master_csv = self.data_dir / "denials.csv"
        self.manifest_path = self.data_dir / "ingestion_manifest.json"

    def validate(self, df: pd.DataFrame) -> None:
        missing = [c for c in self.REQUIRED_COLS if c not in df.columns]
        if missing:
            raise ValueError(f"Incoming CSV missing required columns: {missing}")

    def ingest_file(self, incoming_csv: Path) -> Dict:
        incoming_csv = Path(incoming_csv)
        if incoming_csv.resolve() == self.master_csv.resolve():
            raise ValueError("Incoming file must not be the canonical denials.csv file.")

        new_df = pd.read_csv(incoming_csv)
        self.validate(new_df)

        if self.master_csv.exists():
            existing_df = pd.read_csv(self.master_csv)
        else:
            existing_df = pd.DataFrame(columns=self.REQUIRED_COLS)

        before = len(existing_df)
        combined = pd.concat([existing_df, new_df], ignore_index=True)
        combined = combined.drop_duplicates(subset=["claim_id"], keep="last")
        combined = combined[self.REQUIRED_COLS]
        combined.to_csv(self.master_csv, index=False)
        after = len(combined)

        self.rebuild_indexes()
        manifest = self._append_manifest(
            {
                "timestamp": datetime.utcnow().isoformat() + "Z",
                "source_file": str(incoming_csv.name),
                "rows_in_file": int(len(new_df)),
                "rows_before": int(before),
                "rows_after": int(after),
                "deduplicated": int(before + len(new_df) - after),
            }
        )
        return manifest[-1]

    def rebuild_indexes(self) -> Dict:
        searcher = HybridRRFSearcher(self.master_csv)
        graph = ClaimsGraphIndex(self.master_csv)
        stats = {
            "vector_rows": int(len(searcher.df)),
            "graph_nodes": int(graph.graph.number_of_nodes()),
            "graph_edges": int(graph.graph.number_of_edges()),
        }
        LOGGER.info("Rebuilt indexes: %s", stats)
        return stats

    def _append_manifest(self, record: Dict) -> List[Dict]:
        manifest: List[Dict]
        if self.manifest_path.exists():
            manifest = json.loads(self.manifest_path.read_text())
        else:
            manifest = []
        manifest.append(record)
        self.manifest_path.write_text(json.dumps(manifest, indent=2))
        return manifest
