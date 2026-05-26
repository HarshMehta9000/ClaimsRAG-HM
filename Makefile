.PHONY: setup eval api batch docker-build docker-run clean

setup:
	python -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt

eval:
	python eval.py

api:
	uvicorn api:app --host 0.0.0.0 --port 8000 --reload

batch:
	python batch_processor.py --input queries.txt --output results.json --concurrency 20

docker-build:
	docker build -t claimsrag-pro .

docker-run:
	docker run --rm -p 8000:8000 --env-file .env claimsrag-pro

clean:
	find . -type d -name __pycache__ -prune -exec rm -rf {} +
	rm -rf .pytest_cache data/.cache results.json
