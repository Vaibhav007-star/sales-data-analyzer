import { SalesMatrix3D } from "/static/sales3d.js";

const state = { year: "", region: "", segment: "", spin: true };
const charts = {};
let matrix = null;

const qs = (id) => document.getElementById(id);

function buildParams(extra = {}) {
  const p = new URLSearchParams();
  ["year", "region", "segment"].forEach((k) => { if (state[k]) p.set(k, state[k]); });
  Object.entries(extra).forEach(([k, v]) => { if (v) p.set(k, v); });
  const s = p.toString();
  return s ? `?${s}` : "";
}

async function fetchJSON(url, opts = {}) {
  const res = await fetch(url, opts);
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || "Request failed");
  return data;
}

function renderCell(c) {
  qs("cellInspector").innerHTML = `<b>${c.region} · ${c.category}</b> — ${c.orders} orders · Revenue <b>$${c.revenue_k}K</b> · Profit <b>$${c.profit_k}K</b> · Margin <b>${c.margin_pct}%</b>`;
}

async function loadFilters() {
  const d = await fetchJSON("/api/filters");
  d.years.forEach((y) => { const o = document.createElement("option"); o.value = y; o.textContent = y; qs("yearFilter").appendChild(o); });
  d.regions.forEach((r) => { const o = document.createElement("option"); o.value = r; o.textContent = r; qs("regionFilter").appendChild(o); });
  d.segments.forEach((s) => { const o = document.createElement("option"); o.value = s; o.textContent = s; qs("segmentFilter").appendChild(o); });
}

async function loadKpis() {
  const d = await fetchJSON(`/api/kpis${buildParams()}`);
  qs("kpiOrders").textContent = d.orders.toLocaleString();
  qs("kpiRev").textContent = `$${d.revenue_k}K`;
  qs("kpiProf").textContent = `$${d.profit_k}K`;
  qs("kpiMargin").textContent = `${d.margin_pct}%`;
  qs("kpiAov").textContent = `$${d.aov}`;
  qs("kpiTopCat").textContent = d.top_category;
}

function upsertChart(key, id, cfg) {
  if (charts[key]) charts[key].destroy();
  charts[key] = new Chart(qs(id).getContext("2d"), cfg);
}

async function loadChartsAndMatrix() {
  const [mRes, matRes, segRes] = await Promise.all([
    fetchJSON(`/api/monthly${buildParams()}`),
    fetchJSON(`/api/matrix-3d${buildParams()}`),
    fetchJSON(`/api/segments${buildParams()}`),
  ]);

  const m = mRes.monthly;
  upsertChart("monthly", "monthlyChart", {
    type: "line",
    data: {
      labels: m.map((r) => r.month),
      datasets: [
        { label: "Revenue", data: m.map((r) => r.revenue), borderColor: "#122920", backgroundColor: "rgba(18, 41, 32, 0.12)", fill: true, tension: 0.35 },
        { label: "Profit", data: m.map((r) => r.profit), borderColor: "#c86d32", tension: 0.35 },
      ],
    },
    options: { responsive: true, maintainAspectRatio: false, scales: { x: { ticks: { maxTicksLimit: 9 } } } },
  });

  matrix?.setCells(matRes.cells);

  const segs = segRes.segments;
  upsertChart("segment", "segmentChart", {
    type: "bar",
    data: {
      labels: segs.map((s) => s.segment),
      datasets: [
        { label: "Revenue ($K)", data: segs.map((s) => s.revenue_k), backgroundColor: "#122920", borderRadius: 6 },
        { label: "Profit ($K)", data: segs.map((s) => s.profit_k), backgroundColor: "#c86d32", borderRadius: 6 },
      ],
    },
    options: { responsive: true, maintainAspectRatio: false },
  });
}

async function runSql() {
  const err = qs("sqlErr");
  err.classList.add("hidden");
  try {
    const res = await fetchJSON("/api/sql", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: qs("sqlInput").value }),
    });
    qs("sqlHead").innerHTML = `<tr>${res.columns.map((c) => `<th>${c}</th>`).join("")}</tr>`;
    qs("sqlBody").innerHTML = res.rows.map((r) => `<tr>${res.columns.map((c) => `<td>${r[c]}</td>`).join("")}</tr>`).join("");
  } catch (e) {
    err.textContent = e.message;
    err.classList.remove("hidden");
  }
}

async function refreshAll() {
  await Promise.all([loadKpis(), loadChartsAndMatrix()]);
}

function bindUI() {
  qs("yearFilter").addEventListener("change", (e) => { state.year = e.target.value; refreshAll(); });
  qs("regionFilter").addEventListener("change", (e) => { state.region = e.target.value; refreshAll(); });
  qs("segmentFilter").addEventListener("change", (e) => { state.segment = e.target.value; refreshAll(); });
  qs("resetBtn").addEventListener("click", () => {
    state.year = ""; state.region = ""; state.segment = "";
    qs("yearFilter").value = ""; qs("regionFilter").value = ""; qs("segmentFilter").value = "";
    refreshAll();
  });
  qs("btnSpin").addEventListener("click", (e) => {
    state.spin = !state.spin;
    e.target.classList.toggle("active", state.spin);
    matrix?.setAutoRotate(state.spin);
  });
  qs("runSqlBtn").addEventListener("click", runSql);
  document.querySelectorAll(".btn-preset").forEach((b) => {
    b.addEventListener("click", () => { qs("sqlInput").value = b.dataset.sql; runSql(); });
  });
}

async function init() {
  matrix = new SalesMatrix3D(qs("sales3dCanvas"), qs("cellTooltip"), renderCell);
  bindUI();
  await loadFilters();
  await Promise.all([refreshAll(), runSql()]);
}

init();
