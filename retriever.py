import logging
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np
import pandas as pd
import scipy.sparse as scipy_sparse
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

try:
    from sentence_transformers import SentenceTransformer
except Exception:  # pragma: no cover - optional dependency
    SentenceTransformer = None


LOGGER = logging.getLogger("claims_rag.retriever")


@dataclass(frozen=True)
class RetrievedRow:
    idx: int
    score: float
    row: Dict


@dataclass(frozen=True)
class SearchDiagnostics:
    question: str
    top_score: float
    mean_score: float
    used_dense: bool
    constraints: Dict[str, Optional[str]]
    hits: List[RetrievedRow]


class HybridRRFSearcher:
    """
    Hybrid retrieval for structured claims-denial rows.

    Dense: Sentence-Transformers cosine similarity
    Lexical: TF-IDF cosine similarity
    Fusion: Reciprocal Rank Fusion (RRF)
    Optional: field-aware boosts (department/payer/denial_reason/status)
    """

    REQUIRED_COLS = [
        "claim_id",
        "patient_id",
        "patient_age",
        "payer",
        "department",
        "amount",
        "denial_reason",
        "status",
        "service_date",
    ]

    def __init__(
        self,
        csv_path: Path,
        cache_dir: Optional[Path] = None,
        dense_model_name: str = "sentence-transformers/all-MiniLM-L6-v2",
    ):
        self.csv_path = Path(csv_path)
        if not self.csv_path.exists():
            raise FileNotFoundError(f"CSV not found: {self.csv_path}")

        self.df = pd.read_csv(self.csv_path)
        self._validate_schema()

        self.cache_dir = Path(cache_dir) if cache_dir else (self.csv_path.parent / ".cache")
        self.cache_dir.mkdir(parents=True, exist_ok=True)

        self.texts = self._build_texts(self.df)
        self.departments = sorted({str(x) for x in self.df["department"].dropna().unique()})
        self.payers = sorted({str(x) for x in self.df["payer"].dropna().unique()})
        self.denial_reasons = sorted({str(x) for x in self.df["denial_reason"].dropna().unique()})
        self.statuses = sorted({str(x) for x in self.df["status"].dropna().unique()})

        self.tfidf, self.tfidf_matrix = self._load_or_fit_tfidf()
        self.dense_model_name = dense_model_name
        self.dense_model = None
        self.embeddings = self._load_or_build_embeddings()

        LOGGER.info(
            "Loaded %d rows. Built indices: TF-IDF=%s embeddings=%s",
            len(self.df),
            "ok" if self.tfidf_matrix is not None else "missing",
            "ok" if self.embeddings is not None else "missing",
        )

    # ---------------------------
    # Schema + text construction
    # ---------------------------
    def _validate_schema(self) -> None:
        missing = [c for c in self.REQUIRED_COLS if c not in self.df.columns]
        if missing:
            raise ValueError(f"CSV missing required columns: {missing}")

    def _build_texts(self, df: pd.DataFrame) -> List[str]:
        out: List[str] = []
        for _, r in df.iterrows():
            out.append(
                f"claim_id: {r.get('claim_id','')} | "
                f"patient_id: {r.get('patient_id','')} | "
                f"patient_age: {r.get('patient_age','')} | "
                f"payer: {r.get('payer','')} | "
                f"department: {r.get('department','')} | "
                f"status: {r.get('status','')} | "
                f"denial_reason: {r.get('denial_reason','')} | "
                f"amount: {r.get('amount','')} | "
                f"service_date: {r.get('service_date','')}"
            )
        return out

    # ---------------------------
    # TF-IDF index with caching
    # ---------------------------
    def _load_or_fit_tfidf(self) -> Tuple[TfidfVectorizer, scipy_sparse.spmatrix]:
        vec_path = self.cache_dir / "tfidf_vectorizer.pkl"
        mat_path = self.cache_dir / "tfidf_matrix.npz"

        if vec_path.exists() and mat_path.exists():
            try:
                import pickle

                with open(vec_path, "rb") as f:
                    vect = pickle.load(f)
                X = scipy_sparse.load_npz(mat_path)
                return vect, X
            except Exception as e:  # pragma: no cover - best effort cache load
                LOGGER.warning("Failed to load TF-IDF cache (%s). Rebuilding.", e)

        vect = TfidfVectorizer(
            ngram_range=(1, 2),
            min_df=1,
            lowercase=True,
            token_pattern=r"(?u)\b[\w\-]+\b",
        )
        X = vect.fit_transform(self.texts)

        try:
            import pickle

            with open(vec_path, "wb") as f:
                pickle.dump(vect, f)
            scipy_sparse.save_npz(mat_path, X)
        except Exception as e:  # pragma: no cover - best effort cache save
            LOGGER.warning("Failed to save TF-IDF cache: %s", e)

        return vect, X

    # ---------------------------
    # Dense embeddings with caching
    # ---------------------------
    def _load_or_build_embeddings(self) -> Optional[np.ndarray]:
        emb_path = self.cache_dir / "embeddings.npy"
        if emb_path.exists():
            try:
                return np.load(emb_path)
            except Exception as e:  # pragma: no cover - best effort cache load
                LOGGER.warning("Failed to load embeddings cache (%s). Rebuilding.", e)

        if SentenceTransformer is None:
            LOGGER.warning(
                "sentence-transformers not installed; running in lexical-only mode."
            )
            return None

        self.dense_model = SentenceTransformer(self.dense_model_name)
        embs = self.dense_model.encode(
            self.texts,
            normalize_embeddings=True,
            show_progress_bar=False,
        ).astype(np.float32)

        try:
            np.save(emb_path, embs)
        except Exception as e:  # pragma: no cover - best effort cache save
            LOGGER.warning("Failed to save embeddings cache: %s", e)

        return embs

    def _ensure_dense_model(self) -> bool:
        if self.embeddings is None:
            return False
        if self.dense_model is None:
            if SentenceTransformer is None:
                return False
            self.dense_model = SentenceTransformer(self.dense_model_name)
        return True

    # ---------------------------
    # Query helpers
    # ---------------------------
    def extract_constraints(self, question: str) -> Dict[str, Optional[str]]:
        q = question.lower()

        def exact_match(values: List[str]) -> Optional[str]:
            for v in sorted(values, key=lambda x: len(x), reverse=True):
                if v.lower() in q:
                    return v
            return None

        department = exact_match(self.departments)
        payer = exact_match(self.payers)

        status = None
        if re.search(r"\bdenied\b", q) or re.search(r"\bdenials\b", q) or "claims denied" in q:
            status = "Denied"
        elif re.search(r"\bpaid\b", q):
            status = "Paid"
        elif re.search(r"\bpending\b", q):
            status = "Pending"
        elif "appeal" in q:
            status = "Appealed"

        claim_id = None
        m = re.search(r"\bC\d{6}\b", question)
        if m:
            claim_id = m.group(0)

        denial_reason = None
        reason_cues = ["denied for", "due to", "because", "reason", "denial reason", "causes"]
        if any(c in q for c in reason_cues):
            denial_reason = self._soft_match_value(question, self.denial_reasons, min_score=0.22)
        else:
            # allow broader matching for common queries like "expired coverage denials"
            denial_reason = self._soft_match_value(question, self.denial_reasons, min_score=0.34)

        constraints = {
            "department": department,
            "payer": payer,
            "status": status,
            "claim_id": claim_id,
            "denial_reason": denial_reason,
        }
        LOGGER.debug("Constraints: %s", constraints)
        return constraints

    def _soft_match_value(self, query: str, values: List[str], min_score: float = 0.25) -> Optional[str]:
        if not values:
            return None
        v = TfidfVectorizer(ngram_range=(1, 2), lowercase=True)
        X = v.fit_transform(values)
        qv = v.transform([query])
        sims = cosine_similarity(qv, X).flatten()
        best_i = int(np.argmax(sims))
        best = float(sims[best_i])
        if best < min_score:
            return None
        return values[best_i]

    def should_diversify(self, question: str) -> bool:
        q = question.lower()
        return any(
            m in q
            for m in [
                "common",
                "most",
                "top",
                "often",
                "breakdown",
                "distribution",
                "frequent",
                "reasons",
            ]
        )

    # ---------------------------
    # Scoring + fusion
    # ---------------------------
    def _dense_rank(self, question: str, top_n: int) -> List[int]:
        if self.embeddings is None or not self._ensure_dense_model():
            return []
        q_emb = self.dense_model.encode(
            [question], normalize_embeddings=True, show_progress_bar=False
        ).astype(np.float32)
        sims = (self.embeddings @ q_emb[0]).astype(np.float32)
        return np.argsort(sims)[::-1][:top_n].tolist()

    def _lexical_rank(self, question: str, top_n: int) -> List[int]:
        qv = self.tfidf.transform([question])
        sims = cosine_similarity(qv, self.tfidf_matrix).flatten()
        return np.argsort(sims)[::-1][:top_n].tolist()

    def _rrf_fuse(self, dense_rank: List[int], lex_rank: List[int], k: int = 60) -> Dict[int, float]:
        scores: Dict[int, float] = {}
        for rank, idx in enumerate(dense_rank, start=1):
            scores[idx] = scores.get(idx, 0.0) + 1.0 / (k + rank)
        for rank, idx in enumerate(lex_rank, start=1):
            scores[idx] = scores.get(idx, 0.0) + 1.0 / (k + rank)
        return scores

    def _apply_boosts(self, fused: Dict[int, float], constraints: Dict[str, Optional[str]]) -> Dict[int, float]:
        if not fused:
            return fused

        boosted = dict(fused)
        for idx in list(boosted.keys()):
            row = self.df.iloc[idx]
            if constraints.get("department") and str(row.get("department", "")).lower() == str(
                constraints["department"]
            ).lower():
                boosted[idx] += 0.020
            if constraints.get("payer") and str(row.get("payer", "")).lower() == str(constraints["payer"]).lower():
                boosted[idx] += 0.020
            if constraints.get("status") and str(row.get("status", "")).lower() == str(constraints["status"]).lower():
                boosted[idx] += 0.015
            if constraints.get("denial_reason") and str(row.get("denial_reason", "")).lower() == str(
                constraints["denial_reason"]
            ).lower():
                boosted[idx] += 0.022
        return boosted

    # ---------------------------
    # Public API
    # ---------------------------
    def search(
        self,
        question: str,
        top_k: int = 10,
        candidate_n: int = 80,
        diversify: Optional[bool] = None,
    ) -> List[RetrievedRow]:
        if diversify is None:
            diversify = self.should_diversify(question)

        constraints = self.extract_constraints(question)

        if constraints.get("claim_id"):
            cid = constraints["claim_id"]
            hits = self.df.index[self.df["claim_id"].astype(str) == cid].tolist()
            if hits:
                idx = hits[0]
                return [RetrievedRow(idx=idx, score=1.0, row=self.df.iloc[idx].to_dict())]

        dense = self._dense_rank(question, top_n=candidate_n)
        lex = self._lexical_rank(question, top_n=candidate_n)
        fused = self._rrf_fuse(dense, lex, k=60)
        fused = self._apply_boosts(fused, constraints)
        ranked = sorted(fused.items(), key=lambda kv: kv[1], reverse=True)

        results: List[RetrievedRow] = []
        seen = set()
        for idx, score in ranked:
            row = self.df.iloc[idx].to_dict()
            if diversify:
                key = str(row.get("denial_reason", "")).lower().strip()
                if key in seen:
                    continue
                seen.add(key)
            results.append(RetrievedRow(idx=idx, score=float(score), row=row))
            if len(results) >= top_k:
                break
        return results

    def search_with_diagnostics(
        self,
        question: str,
        top_k: int = 10,
        candidate_n: int = 80,
        diversify: Optional[bool] = None,
    ) -> SearchDiagnostics:
        hits = self.search(question, top_k=top_k, candidate_n=candidate_n, diversify=diversify)
        top_score = float(hits[0].score) if hits else 0.0
        mean_score = float(np.mean([h.score for h in hits])) if hits else 0.0
        return SearchDiagnostics(
            question=question,
            top_score=top_score,
            mean_score=mean_score,
            used_dense=self.embeddings is not None,
            constraints=self.extract_constraints(question),
            hits=hits,
        )

    def is_low_confidence(self, diagnostics: SearchDiagnostics, threshold: float = 0.0275) -> bool:
        if not diagnostics.hits:
            return True
        return diagnostics.top_score < threshold

    def rewrite_query(self, question: str) -> str:
        constraints = self.extract_constraints(question)
        hints: List[str] = []
        if constraints.get("department"):
            hints.append(f"department {constraints['department']}")
        if constraints.get("payer"):
            hints.append(f"payer {constraints['payer']}")
        if constraints.get("status"):
            hints.append(f"status {constraints['status']}")
        if constraints.get("denial_reason"):
            hints.append(f"denial reason {constraints['denial_reason']}")

        if hints:
            return f"{question.strip()} | focus on {'; '.join(hints)}"
        return question.strip()
