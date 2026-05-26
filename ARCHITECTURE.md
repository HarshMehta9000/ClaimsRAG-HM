# ARCHITECTURE.md

## Goal

Evolve the original quality-assurance RAG script into a **production-oriented, offline-first healthcare claims QA system** that supports:

- deterministic and grounded answers,
- relationship reasoning via GraphRAG,
- continuous ingestion,
- self-reflective fallback behavior,
- and asynchronous batch execution.

---

## System Overview

### End-to-end lifecycle

1. **Ingestion**
   - New CSV arrives in `data/`
   - Schema is validated
   - Rows are merged into canonical `denials.csv`
   - Duplicate `claim_id` values are resolved
   - Vector and graph indexes are rebuilt

2. **Question Answering**
   - User question enters `baseline_agent.py`
   - Agentic router selects **vector** or **graph** route
   - If vector confidence is low, the system self-reflects, rewrites the query, and attempts graph retrieval
   - Answer is synthesized from grounded evidence

3. **Batch Mode**
   - `batch_processor.py` reads large question files
   - Answers are processed concurrently using `asyncio`
   - Results are exported with latency metadata

---

## Key Components

### 1) `retriever.py`
Implements the **HybridRRFSearcher**.

#### Responsibilities
- loads the structured claims dataset,
- builds canonical retrieval text per row,
- computes TF-IDF lexical retrieval,
- optionally computes Sentence Transformer embeddings,
- fuses rankings with **Reciprocal Rank Fusion (RRF)**,
- exposes retrieval diagnostics and confidence scoring,
- extracts structured constraints from natural-language questions.

#### Why it matters
Healthcare denials include both exact phrases and semantic variants. Hybrid retrieval improves robustness without requiring a heavy serving stack.

---

### 2) `graph_index.py`
Implements the local **GraphRAG** layer using `networkx`.

#### Graph schema
- `PAYER -> CLAIM`
- `CLAIM -> DEPARTMENT`
- `CLAIM -> STATUS`
- `CLAIM -> DENIAL_REASON`
- aggregated edges such as:
  - `PAYER -> DENIED_FOR -> DENIAL_REASON`
  - `PAYER -> SEES_DENIALS_IN -> DEPARTMENT`

#### Responsibilities
- build and cache the local graph,
- answer connection-style questions,
- summarize relationship patterns in a specific scope,
- support fallback behavior from low-confidence vector retrieval.

#### Why it matters
This enables a multi-hop reasoning layer for questions like *“How are Aetna and Humana connected to Cardiology denials?”*

---

### 3) `router.py`
Provides **agentic query routing**.

#### Responsibilities
- route questions to `graph` or `vector`,
- default to heuristic routing for offline-safe behavior,
- optionally support an LLM-based router when enabled.

#### Why it matters
Different question types benefit from different retrieval engines. Connection and comparison questions are not best served by plain vector similarity alone.

---

### 4) `baseline_agent.py`
Coordinates the whole pipeline.

#### Responsibilities
- initializes the vector retriever, graph index, and router,
- applies route selection,
- checks retrieval confidence,
- triggers self-reflective fallback when necessary,
- returns final grounded answers.

#### Self-reflective flow
If top vector retrieval score is below threshold:
- rewrite the query using extracted constraints,
- try graph retrieval,
- explain the fallback in the final answer.

---

### 5) `ingestion_pipeline.py`
Implements the **continuous ingestion core**.

#### Responsibilities
- validate incoming CSVs,
- merge them into the canonical dataset,
- de-duplicate on `claim_id`,
- rebuild vector and graph indexes,
- append ingestion metadata to a manifest.

#### Why it matters
This transforms the project from a static demo into an operational pipeline that can accept new claim files over time.

---

### 6) `ingestion_daemon.py`
Implements the **watchdog-based background service**.

#### Responsibilities
- monitor the `data/` directory,
- detect new `.csv` files,
- trigger ingestion automatically.

#### Why it matters
This introduces a production-like data ingestion behavior with minimal operational complexity.

---

### 7) `batch_processor.py`
Implements **asynchronous batch QA**.

#### Responsibilities
- read large lists of questions,
- process them concurrently using `asyncio`,
- output machine-readable results JSON.

#### Why it matters
This allows high-throughput offline processing and makes the system more useful for bulk analytics and QA operations.

---

### 8) `synthesizer.py`
Provides deterministic answer synthesis with optional OpenAI phrasing.

#### Responsibilities
- detect enumeration, analytics, lookup, and retrieval intents,
- aggregate structured evidence,
- format grounded answers,
- optionally improve phrasing with OpenAI while preserving grounded evidence.

#### Why it matters
This keeps answers readable without outsourcing the core reasoning or data selection logic.

---

## Retrieval Strategy

### Hybrid retrieval
The retriever combines:
- **lexical retrieval** for exact healthcare terminology,
- **dense retrieval** for semantic similarity,
- **RRF** for robust rank fusion.

### Graph retrieval
Graph retrieval is used for:
- multi-entity comparisons,
- connected-entity questions,
- relationship explanations,
- fallback after low-confidence vector search.

---

## Design Principles

### Offline-first
Core functionality must work without paid APIs or hosted vector stores.

### Deterministic when possible
Facts come from the dataset and computed evidence, not from free-form model speculation.

### Operationally useful
The repo is not just designed to pass an evaluation script; it is structured like a miniature data platform.

### Transparent fallback behavior
When the system has low confidence, it says so implicitly via the self-reflective routing path instead of pretending certainty.

---

## Caching and Persistence

Artifacts are stored under `data/.cache/`:
- TF-IDF vectorizer
- TF-IDF matrix
- embedding array
- graph cache
- graph stats

This keeps repeated runs faster and more stable.

---

## Trade-offs

### Why `networkx` instead of a graph database?
- Simpler setup
- Fully local
- Sufficient for a small to medium demo dataset
- Easy to understand in an interview or assessment context

### Why heuristic routing by default?
- Zero external dependencies
- Predictable behavior
- Still extensible via optional LLM routing

### Why `asyncio.to_thread(...)` for batch processing?
- Minimal code complexity
- Compatible with synchronous answer logic
- Good enough for local concurrent throughput

---

## Recommended next steps

For a future production-ready version, consider:
- a FastAPI service layer,
- a persistent vector database,
- richer graph path explanations,
- structured observability / tracing,
- automated tests for ingestion and routing,
- CI/CD for deployment.
