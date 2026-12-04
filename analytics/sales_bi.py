"""SQL + Pandas Business Intelligence engine for Sales Data Analyzer."""

from __future__ import annotations

import re
import sqlite3
from pathlib import Path
from typing import Any

import pandas as pd

from data.generate_sales_data import DB_PATH, build_database

FORBIDDEN_SQL = re.compile(
    r"\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE|TRUNCATE|ATTACH|DETACH|PRAGMA|VACUUM)\b",
    re.IGNORECASE,
)


def _conn(db_path: Path = DB_PATH) -> sqlite3.Connection:
    if not db_path.exists():
        build_database()
    return sqlite3.connect(db_path)


def _load_df(
    year: int | None = None,
    region: str | None = None,
    segment: str | None = None,
    db_path: Path = DB_PATH,
) -> pd.DataFrame:
    clauses = []
    params: list[Any] = []
    if year is not None:
        clauses.append("year = ?")
        params.append(year)
    if region:
        clauses.append("region = ?")
        params.append(region)
    if segment:
        clauses.append("segment = ?")
        params.append(segment)
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    with _conn(db_path) as c:
        return pd.read_sql_query(f"SELECT * FROM orders {where}", c, params=params)


def get_filters(db_path: Path = DB_PATH) -> dict[str, Any]:
    with _conn(db_path) as c:
        years = [int(r[0]) for r in c.execute("SELECT DISTINCT year FROM orders ORDER BY year DESC").fetchall()]
        regions = [r[0] for r in c.execute("SELECT DISTINCT region FROM orders ORDER BY region").fetchall()]
        segments = [r[0] for r in c.execute("SELECT DISTINCT segment FROM orders ORDER BY segment").fetchall()]
    return {"years": years, "regions": regions, "segments": segments}


def get_kpis(
    year: int | None = None,
    region: str | None = None,
    segment: str | None = None,
    db_path: Path = DB_PATH,
) -> dict[str, Any]:
    df = _load_df(year=year, region=region, segment=segment, db_path=db_path)
    if df.empty:
        return {"orders": 0, "revenue_k": 0.0, "profit_k": 0.0, "margin_pct": 0.0, "aov": 0.0, "top_category": "-"}

    rev = float(df["revenue"].sum())
    prof = float(df["profit"].sum())
    top_cat = str(df.groupby("category")["revenue"].sum().sort_values(ascending=False).index[0])
    return {
        "orders": int(len(df)),
        "revenue_k": round(rev / 1000.0, 1),
        "profit_k": round(prof / 1000.0, 1),
        "margin_pct": round((prof / max(rev, 1.0)) * 100.0, 1),
        "aov": round(float(df["revenue"].mean()), 1),
        "top_category": top_cat,
    }


def get_monthly_trend(
    year: int | None = None,
    region: str | None = None,
    segment: str | None = None,
    db_path: Path = DB_PATH,
) -> list[dict[str, Any]]:
    df = _load_df(year=year, region=region, segment=segment, db_path=db_path)
    if df.empty:
        return []
    grouped = (
        df.groupby("month", as_index=False)
        .agg(revenue=("revenue", "sum"), profit=("profit", "sum"))
        .sort_values("month")
    )
    grouped["revenue"] = grouped["revenue"].round(1)
    grouped["profit"] = grouped["profit"].round(1)
    return grouped.to_dict(orient="records")


def get_3d_matrix(
    year: int | None = None,
    segment: str | None = None,
    db_path: Path = DB_PATH,
) -> list[dict[str, Any]]:
    df = _load_df(year=year, segment=segment, db_path=db_path)
    if df.empty:
        return []
    grouped = df.groupby(["region", "category"], as_index=False).agg(
        revenue=("revenue", "sum"),
        profit=("profit", "sum"),
        orders=("order_id", "count"),
    )
    grouped["margin_pct"] = (grouped["profit"] / grouped["revenue"].clip(lower=1.0) * 100).round(1)
    grouped["revenue_k"] = (grouped["revenue"] / 1000.0).round(1)
    grouped["profit_k"] = (grouped["profit"] / 1000.0).round(1)
    return grouped.to_dict(orient="records")


def get_segment_breakdown(
    year: int | None = None,
    region: str | None = None,
    db_path: Path = DB_PATH,
) -> list[dict[str, Any]]:
    df = _load_df(year=year, region=region, db_path=db_path)
    if df.empty:
        return []
    grouped = df.groupby("segment", as_index=False).agg(
        orders=("order_id", "count"),
        revenue=("revenue", "sum"),
        profit=("profit", "sum"),
    )
    grouped["revenue_k"] = (grouped["revenue"] / 1000.0).round(1)
    grouped["profit_k"] = (grouped["profit"] / 1000.0).round(1)
    return grouped.to_dict(orient="records")


def run_sql(query: str, db_path: Path = DB_PATH) -> dict[str, Any]:
    cleaned = query.strip().rstrip(";")
    if not cleaned:
        raise ValueError("SQL query cannot be empty.")
    if not re.match(r"^(SELECT|WITH)\b", cleaned, re.IGNORECASE):
        raise ValueError("Only read-only SELECT / WITH queries are allowed.")
    if FORBIDDEN_SQL.search(cleaned) or ";" in cleaned:
        raise ValueError("Mutating or multi-statement SQL is blocked.")
    with _conn(db_path) as c:
        df = pd.read_sql_query(f"SELECT * FROM ({cleaned}) LIMIT 100", c)
    return {"columns": list(df.columns), "rows": df.to_dict(orient="records"), "row_count": len(df)}
