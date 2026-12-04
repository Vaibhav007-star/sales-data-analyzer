"""FastAPI server for Sales Data Analyzer."""

from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from analytics.sales_bi import (
    get_3d_matrix,
    get_filters,
    get_kpis,
    get_monthly_trend,
    get_segment_breakdown,
    run_sql,
)
from data.generate_sales_data import build_database

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    build_database(force=False)
    yield


app = FastAPI(title="Sales Data Analyzer", version="1.0.0", lifespan=lifespan)


class SQLRequest(BaseModel):
    query: str


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/filters")
def api_filters():
    return get_filters()


@app.get("/api/kpis")
def api_kpis(
    year: Optional[int] = Query(default=None),
    region: Optional[str] = Query(default=None),
    segment: Optional[str] = Query(default=None),
):
    return get_kpis(year=year, region=region, segment=segment)


@app.get("/api/monthly")
def api_monthly(
    year: Optional[int] = Query(default=None),
    region: Optional[str] = Query(default=None),
    segment: Optional[str] = Query(default=None),
):
    return {"monthly": get_monthly_trend(year=year, region=region, segment=segment)}


@app.get("/api/matrix-3d")
def api_matrix_3d(
    year: Optional[int] = Query(default=None),
    segment: Optional[str] = Query(default=None),
):
    return {"cells": get_3d_matrix(year=year, segment=segment)}


@app.get("/api/segments")
def api_segments(
    year: Optional[int] = Query(default=None),
    region: Optional[str] = Query(default=None),
):
    return {"segments": get_segment_breakdown(year=year, region=region)}


@app.post("/api/sql")
def api_sql(payload: SQLRequest):
    try:
        return run_sql(payload.query)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"SQL Error: {exc}") from exc


app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


@app.get("/")
def index() -> FileResponse:
    return FileResponse(str(STATIC_DIR / "index.html"))


if __name__ == "__main__":
    import uvicorn

    build_database(force=False)
    uvicorn.run("app:app", host="127.0.0.1", port=8000, reload=False)
