"""Generate deterministic retail & B2B sales orders and load into SQLite."""

from __future__ import annotations

import sqlite3
from pathlib import Path
import numpy as np
import pandas as pd

DATA_DIR = Path(__file__).resolve().parent
CSV_PATH = DATA_DIR / "sales.csv"
DB_PATH = DATA_DIR / "sales_analytics.db"

REGIONS = ["North", "South", "East", "West"]
SEGMENTS = ["Consumer", "Corporate", "Enterprise"]
CATEGORIES = {
    "Cloud & SaaS": (420, 1800, 0.36),
    "Electronics": (180, 950, 0.18),
    "Office Tech": (90, 460, 0.24),
    "Furniture": (140, 780, 0.14),
    "Accessories": (25, 160, 0.31),
}


def generate_sales(n_orders: int = 1500, seed: int = 555) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    dates = pd.date_range("2023-01-01", "2025-12-31", freq="D")
    rows = []

    cat_names = list(CATEGORIES.keys())
    for idx in range(n_orders):
        order_id = f"ORD-{10001 + idx}"
        dt = pd.Timestamp(rng.choice(dates))
        region = str(rng.choice(REGIONS, p=[0.28, 0.24, 0.22, 0.26]))
        segment = str(rng.choice(SEGMENTS, p=[0.48, 0.32, 0.20]))
        category = str(rng.choice(cat_names, p=[0.18, 0.26, 0.20, 0.16, 0.20]))

        low, high, base_margin = CATEGORIES[category]
        qty = int(rng.integers(1, 7))
        unit_price = float(rng.uniform(low, high))
        discount = float(rng.choice([0.0, 0.05, 0.10, 0.15, 0.20], p=[0.42, 0.24, 0.18, 0.10, 0.06]))
        revenue = round(unit_price * qty * (1.0 - discount), 2)
        margin_adj = max(0.04, base_margin - discount * 0.65 + float(rng.normal(0, 0.03)))
        profit = round(revenue * margin_adj, 2)

        rows.append(
            {
                "order_id": order_id,
                "order_date": dt.strftime("%Y-%m-%d"),
                "year": int(dt.year),
                "month": dt.strftime("%Y-%m"),
                "region": region,
                "segment": segment,
                "category": category,
                "quantity": qty,
                "discount_pct": round(discount * 100, 1),
                "revenue": revenue,
                "profit": profit,
                "margin_pct": round((profit / max(revenue, 1.0)) * 100, 1),
            }
        )

    return pd.DataFrame(rows)


def build_database(force: bool = False) -> Path:
    if DB_PATH.exists() and not force:
        return DB_PATH
    df = generate_sales()
    df.to_csv(CSV_PATH, index=False)
    with sqlite3.connect(DB_PATH) as conn:
        df.to_sql("orders", conn, if_exists="replace", index=False)
        conn.execute("CREATE INDEX IF NOT EXISTS idx_orders_year ON orders(year)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_orders_region ON orders(region)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_orders_cat ON orders(category)")
        conn.commit()
    return DB_PATH


if __name__ == "__main__":
    p = build_database(force=True)
    with sqlite3.connect(p) as conn:
        cnt = conn.execute("SELECT COUNT(*) FROM orders").fetchone()[0]
    print(f"Built {p} -> orders={cnt}")
