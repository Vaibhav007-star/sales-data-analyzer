"""Unit and API tests for Sales Data Analyzer."""

from __future__ import annotations

import sqlite3
import pytest
from fastapi.testclient import TestClient

from analytics.sales_bi import get_3d_matrix, get_kpis, get_monthly_trend, get_segment_breakdown, run_sql
from app import app
from data.generate_sales_data import DB_PATH, build_database


@pytest.fixture(scope="session", autouse=True)
def ensure_db():
    build_database(force=False)


def test_sqlite_orders():
    with sqlite3.connect(DB_PATH) as conn:
        cnt = conn.execute("SELECT COUNT(*) FROM orders").fetchone()[0]
    assert cnt == 1500


def test_bi_aggregations():
    kpis = get_kpis()
    assert kpis["orders"] == 1500
    assert kpis["revenue_k"] > 0

    cells = get_3d_matrix()
    assert len(cells) == 20
    assert len(get_monthly_trend()) == 36
    assert len(get_segment_breakdown()) == 3


def test_sql_guardrails_and_api():
    with pytest.raises(ValueError):
        run_sql("DROP TABLE orders")

    client = TestClient(app)
    assert client.get("/").status_code == 200
    assert client.get("/api/health").json() == {"status": "ok"}
    assert client.get("/api/filters").status_code == 200
    assert client.get("/api/kpis?region=North").status_code == 200
    assert client.get("/api/monthly").status_code == 200
    assert client.get("/api/matrix-3d").status_code == 200
    assert client.get("/api/segments").status_code == 200
    assert client.post("/api/sql", json={"query": "SELECT COUNT(*) AS n FROM orders"}).json()["rows"][0]["n"] == 1500
    assert client.post("/api/sql", json={"query": "DELETE FROM orders"}).status_code == 400
