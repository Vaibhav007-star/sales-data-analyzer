import { SalesMatrix3D } from "/static/sales3d.js";

const ORDER_COLUMNS = [
  "order_id",
  "order_date",
  "year",
  "month",
  "region",
  "segment",
  "category",
  "sub_category",
  "quantity",
  "discount_pct",
  "revenue",
  "profit",
  "margin_pct",
];

const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

const state = {
  year: "",
  region: "",
  segment: "",
  spin: !motionQuery.matches,
  viewMode: "3d",
  lastSqlResult: null,
};

const charts = {};
let matrix = null;

const qs = (id) => document.getElementById(id);

function buildParams(extra = {}) {
  const p = new URLSearchParams();
  ["year", "region", "segment"].forEach((k) => {
    if (state[k]) p.set(k, state[k]);
  });
  Object.entries(extra).forEach(([k, v]) => {
    if (v) p.set(k, v);
  });
  const s = p.toString();
  return s ? `?${s}` : "";
}

async function fetchJSON(url, opts = {}) {
  const res = await fetch(url, opts);
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || "Request failed");
  return data;
}

function announceStatus(message) {
  qs("liveStatus").textContent = message;
}

function getHealthTier(marginPct) {
  if (marginPct >= 25) return { label: "Strong", badgeClass: "badge-emerald" };
  if (marginPct >= 15) return { label: "Steady", badgeClass: "badge-blue" };
  return { label: "Low", badgeClass: "badge-amber" };
}

function renderCell(c) {
  const tier = getHealthTier(c.margin_pct);
  const textEl = qs("cellInspectorText");
  textEl.textContent = `${c.region} · ${c.category} — ${c.orders.toLocaleString()} orders · Sales $${c.revenue_k}K · Profit $${c.profit_k}K · Margin ${c.margin_pct}% (${tier.label})`;

  const filterBtn = qs("inspectFilterBtn");
  if (state.region === c.region) {
    filterBtn.textContent = "Clear region filter";
  } else {
    filterBtn.textContent = `Filter by ${c.region}`;
  }
  filterBtn.dataset.region = c.region;
  filterBtn.classList.remove("hidden");
}

function syncSpinButton(enabled) {
  state.spin = enabled;
  const btn = qs("btnSpin");
  btn.classList.toggle("is-active", enabled);
  btn.setAttribute("aria-pressed", String(enabled));
  btn.textContent = enabled ? "Pause Spin" : "Auto-Spin";
}

function renderActiveFilters() {
  const container = qs("activeFilters");
  const row = qs("activeFiltersRow");
  container.replaceChildren();

  const entries = [
    { key: "year", label: "Time Period", value: state.year, elId: "yearFilter" },
    { key: "region", label: "Region", value: state.region, elId: "regionFilter" },
    { key: "segment", label: "Customer Type", value: state.segment, elId: "segmentFilter" },
  ].filter((e) => Boolean(e.value));

  if (entries.length === 0) {
    row.classList.add("hidden");
  } else {
    row.classList.remove("hidden");
    entries.forEach((entry) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "filter-chip";
      btn.setAttribute("aria-label", `Remove ${entry.label} ${entry.value} filter`);
      btn.textContent = `${entry.label}: ${entry.value} ×`;
      btn.addEventListener("click", () => {
        state[entry.key] = "";
        qs(entry.elId).value = "";
        refreshAll();
      });
      container.appendChild(btn);
    });
  }

  const matrixNotice = qs("matrixFilterNotice");
  if (state.region) {
    matrixNotice.textContent = `Comparing all regions (${state.region} highlighted)`;
    matrixNotice.classList.remove("hidden");
  } else {
    matrixNotice.classList.add("hidden");
  }

  const segNotice = qs("segmentFilterNotice");
  segNotice.classList.toggle("hidden", !state.segment);
}

async function loadFilters() {
  const d = await fetchJSON("/api/filters");
  d.years.forEach((y) => {
    const o = document.createElement("option");
    o.value = y;
    o.textContent = y;
    qs("yearFilter").appendChild(o);
  });
  d.regions.forEach((r) => {
    const o = document.createElement("option");
    o.value = r;
    o.textContent = r;
    qs("regionFilter").appendChild(o);
  });
  d.segments.forEach((s) => {
    const o = document.createElement("option");
    o.value = s;
    o.textContent = s;
    qs("segmentFilter").appendChild(o);
  });
}

async function loadKpis() {
  const d = await fetchJSON(`/api/kpis${buildParams()}`);
  qs("kpiOrders").textContent = d.orders.toLocaleString();
  qs("kpiRev").textContent = `$${d.revenue_k}K`;
  qs("kpiProf").textContent = `$${d.profit_k}K`;
  qs("kpiMargin").textContent = `${d.margin_pct}%`;
  qs("kpiAov").textContent = `$${d.aov}`;
  qs("kpiTopCat").textContent = d.top_category;

  const badge = qs("kpiMarginBadge");
  const tier = getHealthTier(d.margin_pct);
  badge.textContent = tier.label;
  badge.className = `badge ${tier.badgeClass}`;

  if (!state.year && !state.region && !state.segment && d.orders) {
    qs("heroOrderCount").textContent = `${d.orders.toLocaleString()} Orders`;
  }

  const sliceParts = [state.year, state.region, state.segment].filter(Boolean);
  const sliceLabel = sliceParts.length ? sliceParts.join(" · ") : "all data";
  announceStatus(`Showing ${sliceLabel}: ${d.orders.toLocaleString()} orders, $${d.revenue_k}K sales, ${d.margin_pct}% profit margin.`);
}

function upsertChart(key, id, cfg) {
  if (charts[key]) charts[key].destroy();
  charts[key] = new Chart(qs(id).getContext("2d"), cfg);
}

function renderMatrixTable(cells) {
  const tbody = qs("matrixTableBody");
  tbody.replaceChildren();

  cells.forEach((c) => {
    const tr = document.createElement("tr");
    const tier = getHealthTier(c.margin_pct);

    const tdRegion = document.createElement("th");
    tdRegion.scope = "row";
    tdRegion.textContent = c.region;

    const tdCat = document.createElement("td");
    tdCat.textContent = c.category;

    const tdOrders = document.createElement("td");
    tdOrders.textContent = c.orders.toLocaleString();

    const tdRev = document.createElement("td");
    tdRev.textContent = `$${c.revenue_k}K`;

    const tdProf = document.createElement("td");
    tdProf.textContent = `$${c.profit_k}K`;

    const tdMargin = document.createElement("td");
    tdMargin.textContent = `${c.margin_pct}%`;

    const tdHealth = document.createElement("td");
    const badge = document.createElement("span");
    badge.className = `badge ${tier.badgeClass}`;
    badge.textContent = tier.label;
    tdHealth.appendChild(badge);

    const tdAction = document.createElement("td");
    const inspectBtn = document.createElement("button");
    inspectBtn.type = "button";
    inspectBtn.className = "btn btn-secondary btn-sm";
    inspectBtn.textContent = "Inspect";
    inspectBtn.addEventListener("click", () => renderCell(c));
    tdAction.appendChild(inspectBtn);

    tr.append(tdRegion, tdCat, tdOrders, tdRev, tdProf, tdMargin, tdHealth, tdAction);
    tbody.appendChild(tr);
  });
}

async function loadChartsAndMatrix() {
  const [mRes, matRes, segRes] = await Promise.all([
    fetchJSON(`/api/monthly${buildParams()}`),
    fetchJSON(`/api/matrix-3d${buildParams()}`),
    fetchJSON(`/api/segments${buildParams()}`),
  ]);

  const anim = motionQuery.matches ? false : { duration: 350 };
  const fontFamily = "Inter, system-ui, sans-serif";
  const m = mRes.monthly;

  upsertChart("monthly", "monthlyChart", {
    type: "line",
    data: {
      labels: m.map((r) => r.month),
      datasets: [
        {
          label: "Sales ($)",
          data: m.map((r) => r.revenue),
          borderColor: "#2563eb",
          backgroundColor: "rgba(37, 99, 235, 0.1)",
          fill: true,
          tension: 0.3,
          pointStyle: "circle",
          pointRadius: 3,
        },
        {
          label: "Profit ($)",
          data: m.map((r) => r.profit),
          borderColor: "#059669",
          backgroundColor: "transparent",
          borderDash: [6, 4],
          tension: 0.3,
          pointStyle: "rectRot",
          pointRadius: 4,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: anim,
      plugins: {
        legend: { labels: { font: { family }, usePointStyle: true } },
      },
      scales: {
        x: { grid: { display: false }, ticks: { maxTicksLimit: 9, font: { family } } },
        y: {
          grid: { color: "#e2e8f0" },
          ticks: {
            font: { family },
            callback: (val) => `$${Math.round(val / 1000)}K`,
          },
        },
      },
    },
  });

  matrix?.setCells(matRes.cells, state.region);
  renderMatrixTable(matRes.cells);

  const segs = segRes.segments;
  upsertChart("segment", "segmentChart", {
    type: "bar",
    data: {
      labels: segs.map((s) => s.segment),
      datasets: [
        {
          label: "Sales ($K)",
          data: segs.map((s) => s.revenue_k),
          backgroundColor: "#2563eb",
          borderRadius: 6,
        },
        {
          label: "Profit ($K)",
          data: segs.map((s) => s.profit_k),
          backgroundColor: "#10b981",
          borderColor: "#047857",
          borderWidth: 1.5,
          borderRadius: 6,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: anim,
      plugins: {
        legend: { labels: { font: { family } } },
      },
      scales: {
        x: { grid: { display: false }, ticks: { font: { family } } },
        y: {
          grid: { color: "#e2e8f0" },
          ticks: {
            font: { family },
            callback: (val) => `$${val}K`,
          },
        },
      },
    },
  });
}

function sanitizeSqlError(msg) {
  return String(msg || "Query failed")
    .replace(/SELECT \* FROM \(|\) LIMIT \d+/gi, "")
    .trim();
}

function renderSqlTable(columns, rows) {
  const head = qs("sqlHead");
  const body = qs("sqlBody");
  head.replaceChildren();
  body.replaceChildren();

  const headerRow = document.createElement("tr");
  columns.forEach((col) => {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = col;
    headerRow.appendChild(th);
  });
  head.appendChild(headerRow);

  rows.forEach((row) => {
    const tr = document.createElement("tr");
    columns.forEach((col) => {
      const td = document.createElement("td");
      const val = row[col];
      td.textContent = val === null || val === undefined ? "—" : String(val);
      tr.appendChild(td);
    });
    body.appendChild(tr);
  });
}

async function runSql() {
  const errBox = qs("sqlErr");
  const emptyBox = qs("sqlEmpty");
  const tableWrap = qs("sqlTableWrap");
  const statusEl = qs("sqlStatus");
  const exportBtn = qs("exportCsvBtn");
  const runBtn = qs("runSqlBtn");

  errBox.classList.add("hidden");
  emptyBox.classList.add("hidden");
  runBtn.disabled = true;
  statusEl.textContent = "Running question…";

  try {
    const res = await fetchJSON("/api/sql", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: qs("sqlInput").value }),
    });

    state.lastSqlResult = res;
    if (!res.rows || res.rows.length === 0) {
      qs("sqlHead").replaceChildren();
      qs("sqlBody").replaceChildren();
      tableWrap.classList.add("hidden");
      emptyBox.classList.remove("hidden");
      exportBtn.disabled = true;
      statusEl.textContent = "0 rows matched";
      return;
    }

    tableWrap.classList.remove("hidden");
    renderSqlTable(res.columns, res.rows);
    exportBtn.disabled = false;
    statusEl.textContent = `Showing ${res.rows.length} ${res.rows.length === 1 ? "row" : "rows"}`;
  } catch (e) {
    state.lastSqlResult = null;
    exportBtn.disabled = true;
    tableWrap.classList.add("hidden");
    qs("sqlErrMsg").textContent = sanitizeSqlError(e.message);
    errBox.classList.remove("hidden");
    statusEl.textContent = "Could not run query";
  } finally {
    runBtn.disabled = false;
  }
}

function exportSqlCsv() {
  const res = state.lastSqlResult;
  if (!res || !res.rows || !res.rows.length) return;

  const escapeCsv = (v) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const lines = [
    res.columns.map(escapeCsv).join(","),
    ...res.rows.map((r) => res.columns.map((c) => escapeCsv(r[c])).join(",")),
  ];

  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "sales_query_results.csv";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function renderSchemaChips() {
  const container = qs("schemaChips");
  ORDER_COLUMNS.forEach((col) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "schema-chip";
    btn.textContent = col;
    btn.addEventListener("click", () => {
      const textarea = qs("sqlInput");
      const start = textarea.selectionStart ?? textarea.value.length;
      const end = textarea.selectionEnd ?? textarea.value.length;
      textarea.value = `${textarea.value.slice(0, start)}${col}${textarea.value.slice(end)}`;
      textarea.focus();
      textarea.setSelectionRange(start + col.length, start + col.length);
    });
    container.appendChild(btn);
  });
}

function setViewMode(mode) {
  state.viewMode = mode;
  const is3D = mode === "3d";
  qs("matrix3dPanel").classList.toggle("hidden", !is3D);
  qs("matrixTablePanel").classList.toggle("hidden", is3D);
  qs("btnView3D").classList.toggle("is-active", is3D);
  qs("btnView3D").setAttribute("aria-pressed", String(is3D));
  qs("btnViewTable").classList.toggle("is-active", !is3D);
  qs("btnViewTable").setAttribute("aria-pressed", String(!is3D));
}

function resetAllFilters() {
  state.year = "";
  state.region = "";
  state.segment = "";
  qs("yearFilter").value = "";
  qs("regionFilter").value = "";
  qs("segmentFilter").value = "";
  refreshAll();
}

async function refreshAll() {
  const errBanner = qs("dashboardError");
  errBanner.classList.add("hidden");
  renderActiveFilters();
  try {
    await Promise.all([loadKpis(), loadChartsAndMatrix()]);
  } catch (e) {
    qs("dashboardErrorText").textContent = `Could not refresh dashboard: ${e.message}`;
    errBanner.classList.remove("hidden");
  }
}

function bindUI() {
  const navBtn = qs("navToggleBtn");
  const navEl = qs("primaryNav");
  navBtn.addEventListener("click", () => {
    const open = navEl.classList.toggle("is-open");
    navBtn.setAttribute("aria-expanded", String(open));
  });
  navEl.querySelectorAll(".nav-link").forEach((link) => {
    link.addEventListener("click", () => {
      navEl.classList.remove("is-open");
      navBtn.setAttribute("aria-expanded", "false");
    });
  });

  qs("yearFilter").addEventListener("change", (e) => {
    state.year = e.target.value;
    refreshAll();
  });
  qs("regionFilter").addEventListener("change", (e) => {
    state.region = e.target.value;
    refreshAll();
  });
  qs("segmentFilter").addEventListener("change", (e) => {
    state.segment = e.target.value;
    refreshAll();
  });

  qs("resetBtn").addEventListener("click", resetAllFilters);
  qs("headerResetBtn").addEventListener("click", resetAllFilters);
  qs("footerResetBtn").addEventListener("click", resetAllFilters);
  qs("retryLoadBtn").addEventListener("click", refreshAll);

  qs("btnView3D").addEventListener("click", () => setViewMode("3d"));
  qs("btnViewTable").addEventListener("click", () => setViewMode("table"));

  qs("btnSpin").addEventListener("click", () => {
    const next = !state.spin;
    syncSpinButton(next);
    matrix?.setAutoRotate(next);
  });
  qs("btnResetView").addEventListener("click", () => matrix?.resetCamera());
  qs("btnZoomIn").addEventListener("click", () => matrix?.zoomBy(0.82));
  qs("btnZoomOut").addEventListener("click", () => matrix?.zoomBy(1.22));
  qs("btnPrevTower").addEventListener("click", () => matrix?.stepSelection(-1));
  qs("btnNextTower").addEventListener("click", () => matrix?.stepSelection(1));

  qs("inspectFilterBtn").addEventListener("click", (e) => {
    const region = e.currentTarget.dataset.region || "";
    state.region = state.region === region ? "" : region;
    qs("regionFilter").value = state.region;
    refreshAll();
  });

  qs("runSqlBtn").addEventListener("click", runSql);
  qs("exportCsvBtn").addEventListener("click", exportSqlCsv);
  qs("sqlInput").addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      runSql();
    }
  });

  const presetButtons = Array.from(document.querySelectorAll(".btn-preset"));
  presetButtons.forEach((b) => {
    b.addEventListener("click", () => {
      presetButtons.forEach((other) => other.classList.remove("is-active"));
      b.classList.add("is-active");
      qs("sqlInput").value = b.dataset.sql;
      runSql();
    });
  });

  qs("recoverCatBtn").addEventListener("click", () => {
    presetButtons[0]?.click();
  });
  qs("recoverRegBtn").addEventListener("click", () => {
    qs("sqlInput").value = 'SELECT region AS "Region", COUNT(*) AS "Orders", ROUND(SUM(revenue), 0) AS "Total Sales ($)", ROUND(SUM(profit), 0) AS "Total Profit ($)" FROM orders GROUP BY region ORDER BY SUM(revenue) DESC';
    runSql();
  });
}

async function init() {
  matrix = new SalesMatrix3D(qs("sales3dCanvas"), qs("cellTooltip"), renderCell, syncSpinButton);
  syncSpinButton(state.spin);
  renderSchemaChips();
  bindUI();

  try {
    await loadFilters();
    await Promise.all([refreshAll(), runSql()]);
  } catch (e) {
    qs("dashboardErrorText").textContent = `Could not initialize dashboard: ${e.message}`;
    qs("dashboardError").classList.remove("hidden");
  }
}

init();
