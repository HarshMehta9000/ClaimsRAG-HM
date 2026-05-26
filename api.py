import asyncio
import logging
import time
from pathlib import Path
from typing import List, Optional

from fastapi import FastAPI, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from baseline_agent import DATA_PATH, answer
from graph_index import ClaimsGraphIndex
from ingestion_pipeline import ClaimsIngestionPipeline

LOGGER = logging.getLogger("claims_rag.api")

app = FastAPI(
    title="ClaimsRAG Pro API",
    description="Deployable API for Harsh Mehta's agentic healthcare denials QA pipeline.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class QueryRequest(BaseModel):
    question: str = Field(..., min_length=1, description="Claims-denial question to answer.")


class QueryResponse(BaseModel):
    question: str
    answer: str
    latency_seconds: float


class BatchRequest(BaseModel):
    questions: List[str] = Field(..., min_length=1)
    concurrency: int = Field(default=10, ge=1, le=100)


class BatchResponse(BaseModel):
    count: int
    latency_seconds: float
    results: List[QueryResponse]


class HealthResponse(BaseModel):
    status: str
    owner: str
    dataset_path: str
    dataset_exists: bool
    graph_nodes: Optional[int] = None
    graph_edges: Optional[int] = None


@app.get("/", tags=["metadata"])
def root():
    return {
        "name": "ClaimsRAG Pro",
        "owner": "Harsh Mehta",
        "docs": "/docs",
        "health": "/health",
    }


@app.get("/health", response_model=HealthResponse, tags=["health"])
def health():
    graph_nodes = None
    graph_edges = None
    if DATA_PATH.exists():
        try:
            graph = ClaimsGraphIndex(DATA_PATH)
            graph_nodes = graph.graph.number_of_nodes()
            graph_edges = graph.graph.number_of_edges()
        except Exception as exc:  # health still returns if graph cache fails
            LOGGER.warning("Graph health check failed: %s", exc)
    return HealthResponse(
        status="ok" if DATA_PATH.exists() else "missing_dataset",
        owner="Harsh Mehta",
        dataset_path=str(DATA_PATH),
        dataset_exists=DATA_PATH.exists(),
        graph_nodes=graph_nodes,
        graph_edges=graph_edges,
    )


@app.post("/query", response_model=QueryResponse, tags=["qa"])
def query(payload: QueryRequest):
    started = time.perf_counter()
    try:
        result = answer(payload.question)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    return QueryResponse(
        question=payload.question,
        answer=result,
        latency_seconds=round(time.perf_counter() - started, 4),
    )


async def _answer_one(question: str, semaphore: asyncio.Semaphore) -> QueryResponse:
    async with semaphore:
        started = time.perf_counter()
        result = await asyncio.to_thread(answer, question)
        return QueryResponse(
            question=question,
            answer=result,
            latency_seconds=round(time.perf_counter() - started, 4),
        )


@app.post("/batch", response_model=BatchResponse, tags=["qa"])
async def batch(payload: BatchRequest):
    started = time.perf_counter()
    questions = [q.strip() for q in payload.questions if q.strip()]
    if not questions:
        raise HTTPException(status_code=400, detail="At least one non-empty question is required.")
    semaphore = asyncio.Semaphore(payload.concurrency)
    results = await asyncio.gather(*[_answer_one(q, semaphore) for q in questions])
    return BatchResponse(
        count=len(results),
        latency_seconds=round(time.perf_counter() - started, 4),
        results=results,
    )


@app.post("/ingest", tags=["ingestion"])
async def ingest(file: UploadFile = File(...)):
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Upload a .csv file.")

    data_dir = DATA_PATH.parent
    incoming_dir = data_dir / "incoming"
    incoming_dir.mkdir(parents=True, exist_ok=True)
    destination = incoming_dir / Path(file.filename).name

    content = await file.read()
    destination.write_bytes(content)

    try:
        pipeline = ClaimsIngestionPipeline(data_dir)
        result = pipeline.ingest_file(destination)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return {
        "status": "ingested",
        "owner": "Harsh Mehta",
        "file": file.filename,
        "result": result,
    }
