<div align="center">

# ClaimsRAG Pro
### Agentic, Offline-First QA Pipeline for Healthcare Denials

<p>
  <strong>Harsh Mehta </strong> Harsh Mehta<br/>
  Production-oriented Retrieval-Augmented Generation over structured healthcare claims data.
</p>

<p>
  <a href="#quickstart"><img alt="Quickstart" src="https://img.shields.io/badge/Quickstart-Ready-blue"></a>
  <a href="#core-features"><img alt="Features" src="https://img.shields.io/badge/Features-5%20Major%20Upgrades-success"></a>
  <a href="#architecture"><img alt="Architecture" src="https://img.shields.io/badge/Architecture-GraphRAG%20%2B%20HybridRAG-purple"></a>
  <a href="#owner"><img alt="Owner" src="https://img.shields.io/badge/Owner-Harsh%20Mehta-black"></a>
</p>

![ClaimsRAG Pro Hero](docs/assets/claimsrag-hero.png)

### Live interactive demo: **[claimsrag-pro.vercel.app](https://claimsrag-pro.vercel.app)**

<a href="https://claimsrag-pro.vercel.app"><img alt="Live Demo" src="https://img.shields.io/badge/Live_demo-claimsrag--pro.vercel.app-14b8a6?style=for-the-badge&logo=vercel"></a>

An interactive, offline-first simulation of this pipeline: a live claims pipeline, a 3D denial-embedding vector search, a GraphRAG payer explorer, a claims terminal, and a security / governance panel, all running on the real dataset.

</div>

---

## Interactive walkthrough

> **Live:** [claimsrag-pro.vercel.app](https://claimsrag-pro.vercel.app) · the interactive elements below all run on the real 300-claim dataset (nothing is invented; every figure is recomputed live).

**The live pipeline** — a question's journey: ingest, validate, dedup, route, retrieve, reflect, graph, synthesize.

![Live pipeline](docs/landing/pipeline.gif)

**3D denial-embedding vector search** — real claims cluster by department; a query fires a radar sweep and curved arcs trace the nearest neighbors.

![3D vector search](docs/landing/vector-search.gif)

**Live denial-analytics explorer** — always running: claims stream through and pulse the reason / department / payer / status bars, with cross-filtering and a human-in-the-loop review queue.

![Analytics explorer](docs/landing/analytics.gif)

**Claims terminal** — a CLI chatbot: agentic route, self-reflection, and a grounded, cited answer.

![Claims terminal](docs/landing/terminal.gif)

**GraphRAG payer explorer** — traverse `PAYER -> DEPARTMENT -> REASON`.

![GraphRAG explorer](docs/landing/graph.png)

**Security & governance** — PII/PHI redaction, input/output guardrails, evals, and VPN-gated data safety.

![Security and governance](docs/landing/security.png)

---

## Overview

**ClaimsRAG Pro** upgrades the original quality-assurance RAG pipeline into a more production-ready data engineering and retrieval system. It remains **offline-first**, **transparent**, and **evaluation-friendly**, while adding operational capabilities that make it better suited for real usage with evolving claims data.

This repository now combines:

- **Continuous Data Ingestion** with a file watcher
- **GraphRAG** for multi-hop relationship reasoning
- **Agentic Query Routing** between vector and graph retrieval
- **Self-Reflective Retrieval** with fallback behavior on low-confidence vector results
- **Asynchronous Batch Processing** for large-scale concurrent QA execution

---

## Why this repo matters

Healthcare denial analytics is rarely just about retrieving a single row. Real users ask questions like:

- *How are Aetna and Humana connected to Cardiology denials?*
- *What are the most common denial reasons for Pediatrics?*
- *Which claims were denied due to expired coverage?*
- *Can I process 500 questions overnight without manually looping over them?*

This enhanced repo is designed to answer all of those in a grounded and extensible way.

---

## Core Features

### 1) Continuous Data Ingestion
A background daemon watches the `data/` directory. When a new CSV file lands in the folder, it:

1. validates the schema,
2. merges the data into the canonical dataset,
3. de-duplicates on `claim_id`, and
4. rebuilds the vector + graph indexes.

![Continuous Ingestion](docs/assets/continuous-ingestion.png)

---

### 2) GraphRAG Integration
The ingestion pipeline builds a local **NetworkX knowledge graph** with relationships such as:

- `PAYER -> CLAIM`
- `CLAIM -> DEPARTMENT`
- `CLAIM -> STATUS`
- `CLAIM -> DENIAL_REASON`
- `PAYER -> DENIED_FOR -> DENIAL_REASON`
- `PAYER -> SEES_DENIALS_IN -> DEPARTMENT`

This enables **relationship-centric** and **multi-hop** reasoning that plain vector retrieval cannot reliably provide.

![GraphRAG Concept](docs/assets/graphrag-concept.png)

---

### 3) Agentic Query Routing
The main agent now decides which retrieval engine should answer the question:

- **Graph Route** for connection, comparison, and relationship questions
- **Vector Route** for direct retrieval, claim lookup, and standard analytics

An optional LLM router can be enabled, but the default behavior remains **offline-safe** via heuristics.

![Agentic Router](docs/assets/agentic-router.png)

---

### 4) Self-Reflective Retrieval
If the vector retriever produces low-confidence results, the agent:

- inspects retrieval confidence,
- rewrites the question using extracted structured constraints, and
- retries via the **graph index** before responding.

This creates a safer fallback path rather than returning weak or hallucinated answers.

---

### 5) Asynchronous Batch Processing
The repo now includes an `asyncio`-based batch runner that can process large question sets concurrently.

Example use case:

- input: `queries.txt` containing 500 questions
- output: `results.json` with answers and latency metrics

![Async Batch Processing](docs/assets/async-batch-processing.png)

---

## Architecture

### High-Level Flow

```mermaid
flowchart LR
    A[New CSV in data/] --> B[Ingestion Pipeline]
    B --> C[Schema Validation]
    C --> D[Canonical Dataset Update]
    D --> E[Hybrid Vector Index]
    D --> F[Graph Index]

    U[User Question] --> R[Agentic Router]
    R -->|Vector| V[HybridRRF Retriever]
    R -->|Graph| G[GraphRAG Query Engine]

    V --> S[Confidence Check]
    S -->|High confidence| T[Synthesizer]
    S -->|Low confidence| W[Rewrite Query + Try Graph]
    G --> T
    W --> T
    T --> O[Grounded Answer]
```

### Retrieval Stack

| Layer | Purpose | Library / Strategy |
|---|---|---|
| Lexical retrieval | Exact terminology matching | `TF-IDF` + cosine similarity |
| Dense retrieval | Semantic similarity | `sentence-transformers` |
| Rank fusion | Combine lexical + dense | `Reciprocal Rank Fusion (RRF)` |
| Graph retrieval | Relationship reasoning | `networkx` |
| Synthesis | Final grounded response | deterministic templates + optional OpenAI verbalization |

---

## Repository Structure

```text
.
├── ARCHITECTURE.md
├── README.md
├── baseline_agent.py
├── batch_processor.py
├── eval.py
├── graph_index.py
├── ingestion_daemon.py
├── ingestion_pipeline.py
├── retriever.py
├── router.py
├── synthesizer.py
├── requirements.txt
├── data/
│   └── denials.csv
├── docs/
│   └── assets/
└── .github/
    └── CODEOWNERS
```

---

## Quickstart

### 1) Create environment

```bash
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
```

### 2) Configure environment

```bash
cp .env.example .env
```

### 3) Ask a question

```bash
python baseline_agent.py --question "Why are cardiology claims denied most often?"
```

### 4) Run the evaluation

```bash
python eval.py
```

### 5) Start continuous ingestion

```bash
python ingestion_daemon.py --watch_dir ./data
```

### 6) Process batch questions asynchronously

```bash
python batch_processor.py --input queries.txt --output results.json --concurrency 20
```

---

## Example Questions

### Vector / hybrid retrieval
```bash
python baseline_agent.py --question "What missing info causes Pediatrics denials?"
```

### Graph / relationship reasoning
```bash
python baseline_agent.py --question "How are Aetna and Humana connected to Cardiology denials?"
```

### Claim lookup
```bash
python baseline_agent.py --question "What happened to claim C000003?"
```

---

## Implementation Notes

### Continuous ingestion design
- Implemented in `ingestion_pipeline.py`
- Watched by `ingestion_daemon.py`
- Uses a manifest log to track ingested files
- Rebuilds both vector and graph indexes after ingestion

### GraphRAG design
- Implemented in `graph_index.py`
- Builds a local graph cache under `data/.cache/`
- Supports relationship summarization for payer/department/denial patterns

### Agentic routing design
- Implemented in `router.py`
- Default router is heuristic and offline-safe
- Optional LLM routing available through environment flags

### Self-reflection design
- Implemented in `baseline_agent.py` + `retriever.py`
- Measures retrieval confidence using fused top scores
- Rewrites low-confidence questions before graph fallback

### Batch processing design
- Implemented in `batch_processor.py`
- Uses `asyncio` and `asyncio.to_thread(...)`
- Supports scalable local processing of large question sets

---

## Configuration

Environment variables are documented in `.env.example`.

Key flags:

| Variable | Meaning |
|---|---|
| `USE_OPENAI` | Use OpenAI for final phrasing only |
| `USE_OPENAI_ROUTER` | Use OpenAI as the route selector |
| `OPENAI_API_KEY` | API key for optional OpenAI usage |
| `OPENAI_MODEL` | Model used for optional OpenAI calls |
| `LOG_LEVEL` | Logging verbosity |

---

## Technical Stack

- **Python** 3.10+
- **Pandas** for tabular processing
- **Scikit-learn** for TF-IDF and similarity
- **Sentence Transformers** for dense semantic retrieval
- **NetworkX** for local GraphRAG indexing
- **Watchdog** for continuous ingestion
- **Asyncio** for concurrent batch processing
- **OpenAI (optional)** for routing and narrative verbalization

---

## References / Design Inspirations

- Retrieval-Augmented Generation (RAG)
- Reciprocal Rank Fusion (RRF)
- GraphRAG / knowledge graph reasoning
- Deterministic evidence-pack based synthesis
- Offline-first, evaluation-friendly system design

---

## Owner

This repository enhancement is owned and maintained by:

**Harsh Mehta**

To make ownership explicit inside the repo, this project includes a `CODEOWNERS` file and owner metadata.

---

## License / Usage

This repo is structured as a technical assessment / engineering artifact. Add your preferred project license if you intend to distribute it publicly.

---

## Next Recommended Enhancements

If you want to take this even further, the next logical upgrades would be:

- a FastAPI service layer,
- a Streamlit or React UI,
- persistent vector DB storage,
- better query evaluation benchmarks,
- graph path explainability visualizations,
- and CI tests for ingestion + routing + retrieval.

---

If you use this repo in demos, presentations, or interviews, the architecture images under `docs/assets/` are ready to drop into slides and documentation.

---

## Deployment

This enhanced repo is deployable as a local API service.

### Run with Uvicorn

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn api:app --host 0.0.0.0 --port 8000
```

Open the interactive API docs:

```text
http://localhost:8000/docs
```

### Run with Docker

```bash
cp .env.example .env
docker build -t claimsrag-pro .
docker run --rm -p 8000:8000 --env-file .env claimsrag-pro
```

### Run with Docker Compose

```bash
cp .env.example .env
docker compose up --build
```

### API Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/health` | Service, dataset, and graph-index health check |
| `POST` | `/query` | Answer one claims-denial question |
| `POST` | `/batch` | Answer multiple questions concurrently |
| `POST` | `/ingest` | Upload a new claims CSV and rebuild indexes |

### Example API Call

```bash
curl -X POST "http://localhost:8000/query" \
  -H "Content-Type: application/json" \
  -d '{"question":"How are Aetna and Humana connected to Cardiology denials?"}'
```

### Example Batch API Call

```bash
curl -X POST "http://localhost:8000/batch" \
  -H "Content-Type: application/json" \
  -d '{"questions":["Why are cardiology claims denied most often?","What happened to claim C000003?"],"concurrency":5}'
```

### Example Ingestion API Call

```bash
curl -X POST "http://localhost:8000/ingest" \
  -F "file=@new_claims.csv"
```

---

## Deployment Files Added

- `api.py` — FastAPI application
- `Dockerfile` — container build
- `docker-compose.yml` — one-command local deployment
- `Makefile` — convenience commands
- `.dockerignore` — clean image builds
