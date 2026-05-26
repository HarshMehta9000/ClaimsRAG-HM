import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient
from api import app


def test_health():
    client = TestClient(app)
    resp = client.get('/health')
    assert resp.status_code == 200
    body = resp.json()
    assert body['owner'] == 'Harsh Mehta'
    assert body['dataset_exists'] is True


def test_query():
    client = TestClient(app)
    resp = client.post('/query', json={'question': 'What happened to claim C000003?'})
    assert resp.status_code == 200
    body = resp.json()
    assert 'C000003' in body['answer']


def test_batch():
    client = TestClient(app)
    resp = client.post('/batch', json={'questions': ['Why are cardiology claims denied most often?'], 'concurrency': 1})
    assert resp.status_code == 200
    assert resp.json()['count'] == 1
