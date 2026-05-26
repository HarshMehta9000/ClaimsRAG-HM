import argparse
import asyncio
import json
import time
from pathlib import Path
from typing import Dict, List

from baseline_agent import answer


async def _answer_one(question: str, semaphore: asyncio.Semaphore) -> Dict:
    async with semaphore:
        started = time.perf_counter()
        response = await asyncio.to_thread(answer, question)
        elapsed = round(time.perf_counter() - started, 4)
        return {
            "question": question,
            "answer": response,
            "latency_seconds": elapsed,
        }


async def run_batch(questions: List[str], concurrency: int = 20) -> List[Dict]:
    semaphore = asyncio.Semaphore(concurrency)
    tasks = [_answer_one(q, semaphore) for q in questions if q.strip()]
    return await asyncio.gather(*tasks)


def load_questions(input_path: Path) -> List[str]:
    text = input_path.read_text().strip()
    if not text:
        return []
    return [line.strip() for line in text.splitlines() if line.strip()]


def main() -> None:
    parser = argparse.ArgumentParser(description="Asynchronously process a batch of claims questions.")
    parser.add_argument("--input", required=True, help="Path to a text file containing one question per line.")
    parser.add_argument("--output", required=True, help="Path to the output JSON file.")
    parser.add_argument("--concurrency", type=int, default=20)
    args = parser.parse_args()

    input_path = Path(args.input)
    output_path = Path(args.output)

    questions = load_questions(input_path)
    results = asyncio.run(run_batch(questions, concurrency=args.concurrency))
    output_path.write_text(json.dumps(results, indent=2))

    print(f"Processed {len(results)} questions -> {output_path}")


if __name__ == "__main__":
    main()
