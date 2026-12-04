# Sales Data Analyzer — SQLite BI & 3D Revenue Matrix

An interactive **Python + SQLite + Pandas + Three.js + Chart.js** general sales analytics & profitability platform.

## Features
- **SQLite + Pandas BI Pipeline**: 1,500 orders across 4 regions, 5 product categories, and 3 customer segments (2023–2025) stored in `data/sales_analytics.db`.
- **3D Revenue & Profit Matrix (Three.js)**: Interactive 3D bar matrix mapping `(Region × Category)` revenue towers color-coded by profit margin.
- **Read-Only SQL Query Runner**: Execute live `SELECT` queries directly against the `orders` table with one-click BI presets.

## Quick Start
```bash
pip install -r requirements.txt
python app.py
```
Open `http://127.0.0.1:8000` in your browser.

## Run Tests
```bash
pytest -v
```
