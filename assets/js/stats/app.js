import {
  DataSet,
  buildBoxPlot,
  buildHistogram,
  calculateStatistics,
  computeGrowthSeries,
  fitTrend,
  pearsonCorrelation,
  tryNumber,
} from "./data.js";
import {
  DISTRIBUTIONS,
  chartRangeFor,
  defaultParams,
  getDistribution,
  intervalProbability,
  leftProbability,
  probabilityAtPoint,
  rightProbability,
  strictLeftProbability,
  strictRightProbability,
  validateParams,
} from "./distributions.js";
import { StatsChart } from "./charts.js";
import { bindThemeStorage, updateThemeColor } from "../shared/theme.js";
import {
  isPluginEnabled,
  pluginPreferenceKey,
} from "../shared/plugin-settings.js";

const ICONS = {
  trash: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6.5 7l.8 12.5h9.4L17.5 7"/><path d="M9.5 7V4.5h5V7"/></svg>`,
  moon: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.3 15.4A8.6 8.6 0 0 1 8.6 3.7a8.6 8.6 0 1 0 11.7 11.7Z"/></svg>`,
  sun: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`,
};

const elements = {
  themeBtn: document.getElementById("themeBtn"),
  dataModeBtn: document.getElementById("dataModeBtn"),
  probModeBtn: document.getElementById("probModeBtn"),
  dataControls: document.getElementById("dataControls"),
  probabilityControls: document.getElementById("probabilityControls"),
  viewTitle: document.getElementById("viewTitle"),
  viewSubtitle: document.getElementById("viewSubtitle"),
  datasetBadge: document.getElementById("datasetBadge"),
  dataView: document.getElementById("dataView"),
  probabilityView: document.getElementById("probabilityView"),
  dataChartTabs: document.getElementById("dataChartTabs"),
  probChartTabs: document.getElementById("probChartTabs"),
  dataTable: document.getElementById("dataTable"),
  tableSummary: document.getElementById("tableSummary"),
  addRowBtn: document.getElementById("addRowBtn"),
  addColumnBtn: document.getElementById("addColumnBtn"),
  importCsvBtn: document.getElementById("importCsvBtn"),
  exportCsvBtn: document.getElementById("exportCsvBtn"),
  demoDataBtn: document.getElementById("demoDataBtn"),
  clearDataBtn: document.getElementById("clearDataBtn"),
  csvFile: document.getElementById("csvFile"),
  valueColumn: document.getElementById("valueColumn"),
  weightColumn: document.getElementById("weightColumn"),
  xColumn: document.getElementById("xColumn"),
  yColumn: document.getElementById("yColumn"),
  labelColumn: document.getElementById("labelColumn"),
  percentileInput: document.getElementById("percentileInput"),
  binCountInput: document.getElementById("binCountInput"),
  varianceMode: document.getElementById("varianceMode"),
  fitType: document.getElementById("fitType"),
  statsCards: document.getElementById("statsCards"),
  growthSection: document.getElementById("growthSection"),
  growthTable: document.getElementById("growthTable"),
  dataChart: document.getElementById("dataChart"),
  dataChartMessage: document.getElementById("dataChartMessage"),
  distributionSelect: document.getElementById("distributionSelect"),
  distributionParams: document.getElementById("distributionParams"),
  distributionParamErrors: document.getElementById(
    "distributionParamErrors",
  ),
  probCalcType: document.getElementById("probCalcType"),
  probXField: document.getElementById("probXField"),
  probXLabel: document.getElementById("probXLabel"),
  probX: document.getElementById("probX"),
  probRangeFields: document.getElementById("probRangeFields"),
  probA: document.getElementById("probA"),
  probB: document.getElementById("probB"),
  probCalcHint: document.getElementById("probCalcHint"),
  distInfo: document.getElementById("distInfo"),
  probChart: document.getElementById("probChart"),
  probResults: document.getElementById("probResults"),
  exportPngBtn: document.getElementById("exportPngBtn"),
  helpBtn: document.getElementById("helpBtn"),
  helpDialog: document.getElementById("helpDialog"),
  toast: document.getElementById("toast"),
};

const state = {
  mode: "data",
  dataChartType: "bar",
  probChartMode: "density",
  dataset: DataSet.demo(),
  mapping: {
    value: null,
    weight: null,
    x: null,
    y: null,
    label: null,
  },
  mappingInitialized: false,
  percentile: 90,
  binCount: 8,
  varianceMode: "sample",
  fitType: "linear",
  distributionId: "normal",
  distributionParams: defaultParams(getDistribution("normal")),
  probCalcType: "left",
  probX: 0,
  probA: -1,
  probB: 1,
};

const FEATURE_SOURCE = "stats";
const CHART_FEATURE_IDS = {
  bar: "chart-bar",
  line: "chart-line",
  pie: "chart-pie",
  histogram: "chart-histogram",
  box: "chart-box",
  scatter: "chart-scatter",
  trend: "chart-trend",
};
const FIT_FEATURE_IDS = {
  linear: "fit-linear",
  quadratic: "fit-quadratic",
  cubic: "fit-cubic",
  exponential: "fit-exponential",
  logarithmic: "fit-logarithmic",
};
const PROB_CHART_FEATURE_IDS = {
  density: "prob-density",
  cdf: "prob-cdf",
};
const DISTRIBUTION_FEATURE_IDS = {
  bernoulli: "dist-bernoulli",
  binomial: "dist-binomial",
  poisson: "dist-poisson",
  geometric: "dist-geometric",
  hypergeometric: "dist-hypergeometric",
  uniform: "dist-uniform",
  normal: "dist-normal",
  exponential: "dist-exponential",
  "chi-square": "dist-chi-square",
  "student-t": "dist-student-t",
  f: "dist-f",
};

function featureEnabled(id) {
  return isPluginEnabled(pluginPreferenceKey(FEATURE_SOURCE, id), true);
}

function availableDistributions() {
  return DISTRIBUTIONS.filter(
    (distribution) =>
      !DISTRIBUTION_FEATURE_IDS[distribution.id] ||
      featureEnabled(DISTRIBUTION_FEATURE_IDS[distribution.id]),
  );
}

function setVisible(element, visible) {
  if (!element) return;
  element.hidden = !visible;
  element.style.display = visible ? "" : "none";
}

let theme =
  document.documentElement.dataset.theme === "dark" ? "dark" : "light";
let updateFrame = null;
let toastTimer = null;

const dataChart = new StatsChart(elements.dataChart);
const probChart = new StatsChart(elements.probChart);

/* -------------------------------- 基础工具 -------------------------------- */

function showToast(message, tone = "info") {
  elements.toast.textContent = message;
  elements.toast.dataset.tone = tone;
  elements.toast.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    elements.toast.classList.remove("is-visible");
  }, 2600);
}

function setTheme(next, persist = true) {
  theme = next === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = theme;
  if (persist) {
    try {
      localStorage.setItem("visiblemath:theme", theme);
    } catch {
      /* ignore */
    }
  }
  const isDark = theme === "dark";
  updateThemeColor(theme);
  elements.themeBtn.innerHTML = isDark ? ICONS.sun : ICONS.moon;
  const label = isDark ? "切换为浅色主题" : "切换为深色主题";
  elements.themeBtn.setAttribute("aria-label", label);
  elements.themeBtn.title = label;
  renderActiveView();
}

function makeElement(tag, props = {}, children = []) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "className") element.className = value;
    else if (key === "textContent") element.textContent = value;
    else if (key === "dataset") Object.assign(element.dataset, value);
    else if (key.startsWith("on") && typeof value === "function") {
      element.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (value !== undefined && value !== null) {
      element.setAttribute(key, value);
    }
  }
  for (const child of children) {
    if (child === null || child === undefined) continue;
    element.append(
      typeof child === "string" ? document.createTextNode(child) : child,
    );
  }
  return element;
}

function iconButton(icon, label, onClick, className = "") {
  const button = makeElement("button", {
    type: "button",
    className: `icon-btn ${className}`.trim(),
    title: label,
    "aria-label": label,
  });
  button.innerHTML = ICONS[icon] || "";
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    onClick();
  });
  return button;
}

function formatNumber(value, digits = 4) {
  if (value === null || value === undefined) return "—";
  if (value === Infinity) return "+∞";
  if (value === -Infinity) return "−∞";
  if (!Number.isFinite(value)) return "—";
  if (Math.abs(value) < 1e-10) return "0";
  const rounded = Number(value.toFixed(digits));
  if (Math.abs(rounded) >= 1e6 || (rounded !== 0 && Math.abs(rounded) < 1e-4)) {
    return rounded.toExponential(3).replace("e+", "e");
  }
  return String(rounded);
}

function formatPercent(value, digits = 3) {
  if (!Number.isFinite(value)) return "—";
  return `${formatNumber(value * 100, digits)}%`;
}

function formatGrowth(value) {
  if (!Number.isFinite(value)) return "—";
  return `${value >= 0 ? "+" : ""}${formatNumber(value, 2)}%`;
}

function downloadFile(filename, content, mime = "text/plain") {
  const blob =
    content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function scheduleUpdate() {
  if (updateFrame !== null) return;
  updateFrame = requestAnimationFrame(() => {
    updateFrame = null;
    refreshDataSelects();
    renderDataView();
  });
}

function applyFeatureConfiguration() {
  const dataMode = featureEnabled("data-mode");
  const probMode = featureEnabled("prob-mode");
  setVisible(elements.dataModeBtn, dataMode);
  setVisible(elements.probModeBtn, probMode);

  setVisible(elements.importCsvBtn, featureEnabled("csv-import"));
  setVisible(elements.exportCsvBtn, featureEnabled("csv-export"));

  const tableEnabled = featureEnabled("data-table");
  const tablePanel = elements.dataTable?.closest(".stats-table-panel");
  if (tablePanel) {
    setVisible(tablePanel, tableEnabled);
    if (tablePanel.parentElement) {
      tablePanel.parentElement.style.gridTemplateColumns = tableEnabled
        ? ""
        : "minmax(0, 1fr)";
    }
  }

  const percentileField = elements.percentileInput?.closest(".stats-field");
  const varianceField = elements.varianceMode?.closest(".stats-field");
  const binField = elements.binCountInput?.closest(".stats-field");
  if (percentileField) {
    setVisible(percentileField, featureEnabled("descriptive"));
  }
  if (varianceField) {
    setVisible(varianceField, featureEnabled("descriptive"));
  }
  if (binField) {
    setVisible(binField, featureEnabled("chart-histogram"));
  }

  const chartButtons = [
    ...elements.dataChartTabs.querySelectorAll(".stats-chart-tab"),
  ];
  const visibleCharts = [];
  for (const button of chartButtons) {
    const enabled = featureEnabled(CHART_FEATURE_IDS[button.dataset.chart]);
    setVisible(button, enabled);
    if (enabled) visibleCharts.push(button.dataset.chart);
  }
  if (!visibleCharts.includes(state.dataChartType)) {
    state.dataChartType = visibleCharts[0] || null;
  }
  for (const button of chartButtons) {
    const active = button.dataset.chart === state.dataChartType;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-selected", String(active));
  }
  elements.dataChartTabs.style.display =
    visibleCharts.length > 0 ? "" : "none";

  const fitSelect = elements.fitType;
  const visibleFits = [];
  for (const option of fitSelect.options) {
    const enabled = featureEnabled(FIT_FEATURE_IDS[option.value]);
    option.hidden = !enabled;
    option.disabled = !enabled;
    option.style.display = enabled ? "" : "none";
    if (enabled) visibleFits.push(option.value);
  }
  if (!visibleFits.includes(state.fitType)) {
    state.fitType = visibleFits[0] || null;
  }
  fitSelect.disabled = visibleFits.length === 0;
  if (state.fitType) fitSelect.value = state.fitType;
  const fitField = fitSelect.closest(".stats-field");
  if (fitField) setVisible(fitField, visibleFits.length > 0);

  const probButtons = [
    ...elements.probChartTabs.querySelectorAll(".stats-chart-tab"),
  ];
  const visibleProbCharts = [];
  for (const button of probButtons) {
    const enabled = featureEnabled(
      PROB_CHART_FEATURE_IDS[button.dataset.probChart],
    );
    setVisible(button, enabled);
    if (enabled) visibleProbCharts.push(button.dataset.probChart);
  }
  if (!visibleProbCharts.includes(state.probChartMode)) {
    state.probChartMode = visibleProbCharts[0] || null;
  }
  for (const button of probButtons) {
    const active = button.dataset.probChart === state.probChartMode;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-selected", String(active));
  }
  elements.probChartTabs.style.display =
    visibleProbCharts.length > 0 ? "" : "none";

  const distributions = availableDistributions();
  if (
    !distributions.some(
      (distribution) => distribution.id === state.distributionId,
    )
  ) {
    state.distributionId = distributions[0]?.id || null;
  }
  state.mode = dataMode
    ? "data"
    : probMode
      ? "probability"
      : "none";
}

/* --------------------------------- 模式切换 -------------------------------- */

function setMode(mode) {
  let next = mode === "probability" ? "probability" : "data";
  const available = (candidate) =>
    featureEnabled(candidate === "data" ? "data-mode" : "prob-mode");
  if (!available(next)) {
    next = available("data")
      ? "data"
      : available("probability")
        ? "probability"
        : "none";
  }
  state.mode = next;
  const data = state.mode === "data";
  const probability = state.mode === "probability";
  elements.dataModeBtn.classList.toggle("is-active", data);
  elements.probModeBtn.classList.toggle("is-active", probability);
  elements.dataModeBtn.setAttribute("aria-selected", String(data));
  elements.probModeBtn.setAttribute("aria-selected", String(probability));
  elements.dataControls.hidden = !data;
  elements.probabilityControls.hidden = !probability;
  elements.dataView.hidden = !data;
  elements.probabilityView.hidden = !probability;
  if (data) dataChart.resize();
  if (probability) probChart.resize();
  if (data) {
    elements.viewTitle.textContent = "数据分析";
    elements.viewSubtitle.textContent =
      "编辑数据表，查看统计指标并绘制统计图";
    elements.datasetBadge.textContent = `${state.dataset.rowCount} 行 · ${state.dataset.columnCount} 列`;
  } else if (probability) {
    elements.viewTitle.textContent = "概率分布";
    elements.viewSubtitle.textContent =
      "选择随机变量分布，计算概率并查看分布图";
    elements.datasetBadge.textContent = distribution()?.name || "—";
  } else {
    elements.viewTitle.textContent = "无可用功能";
    elements.viewSubtitle.textContent =
      "请在主页「插件」管理中启用至少一个功能";
    elements.datasetBadge.textContent = "—";
  }
  renderActiveView();
}

function renderActiveView() {
  if (state.mode === "data") renderDataView();
  else if (state.mode === "probability") renderProbabilityView();
}

/* --------------------------------- 数据表格 -------------------------------- */

function currentMappingNames() {
  return {
    value: state.dataset.columns[state.mapping.value] ?? null,
    weight: state.dataset.columns[state.mapping.weight] ?? null,
    x: state.dataset.columns[state.mapping.x] ?? null,
    y: state.dataset.columns[state.mapping.y] ?? null,
    label: state.dataset.columns[state.mapping.label] ?? null,
  };
}

function initializeMapping() {
  const numeric = state.dataset.numericColumnIndexes();
  state.mapping.value = numeric[0] ?? null;
  state.mapping.x = numeric[0] ?? null;
  state.mapping.y = numeric[1] ?? numeric[0] ?? null;
  state.mapping.weight =
    numeric.find((index) => /权重|weight/i.test(state.dataset.columns[index])) ??
    null;
  state.mapping.label =
    state.dataset.columns.findIndex(
      (_, index) => !numeric.includes(index),
    ) ?? null;
  if (state.mapping.label < 0) state.mapping.label = null;
  state.mappingInitialized = true;
}

function findColumnByName(name, allowed = null) {
  if (!name) return null;
  const index = state.dataset.columns.indexOf(name);
  if (index === -1) return null;
  if (allowed && !allowed.includes(index)) return null;
  return index;
}

function fillSelect(select, options, selectedValue) {
  select.replaceChildren();
  for (const option of options) {
    select.append(
      makeElement("option", {
        value: option.value,
        textContent: option.label,
      }),
    );
  }
  const values = options.map((option) => String(option.value));
  select.value = values.includes(String(selectedValue))
    ? String(selectedValue)
    : values[0] || "";
  select.disabled = options.length <= 1 && options[0]?.value === "";
}

function refreshDataSelects({ reset = false, preferredNames = null } = {}) {
  if (reset || !state.mappingInitialized) {
    initializeMapping();
    preferredNames = currentMappingNames();
  }

  const names = preferredNames || currentMappingNames();
  const numeric = state.dataset.numericColumnIndexes();
  const numericOptions = numeric.map((index) => ({
    value: index,
    label: state.dataset.columns[index],
  }));
  const noneOption = { value: "", label: "无（等权）" };
  const rowOption = { value: "", label: "行号" };

  const prevValue = findColumnByName(names.value, numeric);
  const prevWeight = findColumnByName(names.weight, numeric);
  const prevX = findColumnByName(names.x, numeric);
  const prevY = findColumnByName(names.y, numeric);
  const prevLabel = findColumnByName(names.label);

  fillSelect(
    elements.valueColumn,
    numericOptions.length
      ? numericOptions
      : [{ value: "", label: "无数值列" }],
    prevValue ?? numeric[0] ?? "",
  );
  fillSelect(
    elements.weightColumn,
    [noneOption, ...numericOptions],
    prevWeight ?? "",
  );
  fillSelect(
    elements.xColumn,
    numericOptions.length
      ? numericOptions
      : [{ value: "", label: "无数值列" }],
    prevX ?? numeric[0] ?? "",
  );
  fillSelect(
    elements.yColumn,
    numericOptions.length
      ? numericOptions
      : [{ value: "", label: "无数值列" }],
    prevY ?? numeric[1] ?? numeric[0] ?? "",
  );
  fillSelect(
    elements.labelColumn,
    [
      rowOption,
      ...state.dataset.columns.map((name, index) => ({
        value: index,
        label: name,
      })),
    ],
    prevLabel ?? "",
  );

  state.mapping.value = elements.valueColumn.value === ""
    ? null
    : Number(elements.valueColumn.value);
  state.mapping.weight = elements.weightColumn.value === ""
    ? null
    : Number(elements.weightColumn.value);
  state.mapping.x = elements.xColumn.value === ""
    ? null
    : Number(elements.xColumn.value);
  state.mapping.y = elements.yColumn.value === ""
    ? null
    : Number(elements.yColumn.value);
  state.mapping.label = elements.labelColumn.value === ""
    ? null
    : Number(elements.labelColumn.value);
  state.mappingInitialized = true;

  updateDatasetBadge();
}

function readMappingFromSelects() {
  state.mapping.value =
    elements.valueColumn.value === "" ? null : Number(elements.valueColumn.value);
  state.mapping.weight =
    elements.weightColumn.value === "" ? null : Number(elements.weightColumn.value);
  state.mapping.x =
    elements.xColumn.value === "" ? null : Number(elements.xColumn.value);
  state.mapping.y =
    elements.yColumn.value === "" ? null : Number(elements.yColumn.value);
  state.mapping.label =
    elements.labelColumn.value === "" ? null : Number(elements.labelColumn.value);
}

function updateDatasetBadge() {
  elements.datasetBadge.textContent =
    state.mode === "data"
      ? `${state.dataset.rowCount} 行 · ${state.dataset.columnCount} 列`
      : state.mode === "probability"
        ? distribution()?.name || "—"
        : "—";
  elements.tableSummary.textContent = `${state.dataset.rowCount} 行 × ${state.dataset.columnCount} 列`;
}

function renderTable() {
  const table = elements.dataTable;
  table.replaceChildren();
  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");

  const indexHead = document.createElement("th");
  indexHead.className = "stats-row-number";
  indexHead.textContent = "#";
  headRow.append(indexHead);

  state.dataset.columns.forEach((name, columnIndex) => {
    const th = document.createElement("th");
    const wrapper = document.createElement("div");
    wrapper.className = "stats-table-head-cell";
    const input = makeElement("input", {
      type: "text",
      value: name,
      "aria-label": `第 ${columnIndex + 1} 列名称`,
    });
    input.addEventListener("change", () => {
      state.dataset.renameColumn(columnIndex, input.value);
      input.value = state.dataset.columns[columnIndex];
      refreshDataSelects({ preferredNames: currentMappingNames() });
      renderDataView();
    });
    const remove = iconButton("trash", "删除列", () => {
      const names = currentMappingNames();
      state.dataset.removeColumn(columnIndex);
      refreshDataSelects({ preferredNames: names });
      renderTable();
      renderDataView();
    });
    wrapper.append(input, remove);
    th.append(wrapper);
    headRow.append(th);
  });
  thead.append(headRow);
  table.append(thead);

  const tbody = document.createElement("tbody");
  state.dataset.rows.forEach((row, rowIndex) => {
    const tr = document.createElement("tr");
    const numberCell = document.createElement("td");
    numberCell.className = "stats-row-number";
    numberCell.append(
      makeElement("span", { textContent: String(rowIndex + 1) }),
      iconButton("trash", "删除行", () => {
        state.dataset.removeRow(rowIndex);
        renderTable();
        refreshDataSelects({ preferredNames: currentMappingNames() });
        renderDataView();
      }, "stats-row-delete"),
    );
    tr.append(numberCell);

    state.dataset.columns.forEach((_, columnIndex) => {
      const td = document.createElement("td");
      const input = makeElement("input", {
        type: "text",
        className: "stats-table-cell",
        value: row[columnIndex] ?? "",
        spellcheck: "false",
        autocomplete: "off",
        "aria-label": `第 ${rowIndex + 1} 行，${state.dataset.columns[columnIndex]}`,
      });
      input.addEventListener("input", () => {
        state.dataset.setCell(rowIndex, columnIndex, input.value);
        scheduleUpdate();
      });
      td.append(input);
      tr.append(td);
    });
    tbody.append(tr);
  });
  table.append(tbody);
  updateDatasetBadge();
}

function addRow() {
  state.dataset.addRow();
  renderTable();
  refreshDataSelects({ preferredNames: currentMappingNames() });
  renderDataView();
}

function nextColumnName() {
  let index = state.dataset.columnCount + 1;
  let name = `列${index}`;
  const used = new Set(state.dataset.columns);
  while (used.has(name)) {
    index += 1;
    name = `列${index}`;
  }
  return name;
}

function addColumn() {
  const names = currentMappingNames();
  state.dataset.addColumn(nextColumnName());
  refreshDataSelects({ preferredNames: names });
  renderTable();
  renderDataView();
}

function replaceDataset(dataset, message) {
  state.dataset = dataset;
  state.mappingInitialized = false;
  refreshDataSelects({ reset: true });
  renderTable();
  renderDataView();
  if (message) showToast(message);
}

/* --------------------------------- 数据分析 -------------------------------- */

function getDataSeries() {
  const values = [];
  const weights = [];
  if (state.mapping.value !== null) {
    for (const row of state.dataset.rows) {
      const value = tryNumber(row[state.mapping.value]);
      if (value === null) continue;
      values.push(value);
      weights.push(
        state.mapping.weight !== null
          ? tryNumber(row[state.mapping.weight])
          : null,
      );
    }
  }
  return { values, weights };
}

function renderDataView() {
  updateDatasetBadge();
  const { values, weights } = getDataSeries();
  const stats = calculateStatistics(
    values,
    state.mapping.weight !== null ? weights : null,
    {
      percentile: state.percentile,
      varianceMode: state.varianceMode,
    },
  );
  const paired =
    state.mapping.x !== null && state.mapping.y !== null
      ? state.dataset.getPairedValues(state.mapping.x, state.mapping.y)
      : [];
  const correlation = featureEnabled("correlation")
    ? pearsonCorrelation(paired)
    : { r: null, n: paired.length, covariance: null };
  const growth =
    featureEnabled("growth") && state.mapping.value !== null
      ? computeGrowthSeries(
          state.dataset,
          state.mapping.value,
          state.mapping.label,
        )
      : { series: [], latest: null, hasYearOverYear: false };
  renderStatsCards(stats, correlation, growth);
  renderGrowth(growth);
  renderDataChart(stats, correlation, paired);
}

function statCard(label, value, options = {}) {
  const card = makeElement("div", {
    className: `stats-card ${options.wide ? "is-wide" : ""} ${
      options.highlight ? "is-highlight" : ""
    }`.trim(),
  });
  card.append(makeElement("span", { textContent: label }));
  card.append(makeElement("strong", { textContent: value }));
  if (options.small) {
    card.append(makeElement("small", { textContent: options.small }));
  }
  return card;
}

function renderStatsCards(stats, correlation, growth) {
  elements.statsCards.replaceChildren();
  const descriptiveEnabled = featureEnabled("descriptive");
  const correlationEnabled = featureEnabled("correlation");
  const growthEnabled = featureEnabled("growth");
  if (stats.count === 0) {
    if (descriptiveEnabled || correlationEnabled || growthEnabled) {
      elements.statsCards.append(
        statCard("提示", "请选择数值列并输入数据", { wide: true }),
      );
    }
    return;
  }

  const cards = [];
  if (descriptiveEnabled) {
  cards.push(statCard("样本数 n", String(stats.count)));
  cards.push(statCard("平均值", formatNumber(stats.mean)));
  if (stats.weightedMean !== null) {
    cards.push(
      statCard("加权平均数", formatNumber(stats.weightedMean), {
        small: `权重和 ${formatNumber(stats.weightSum, 2)}`,
      }),
    );
  }
  cards.push(statCard("中位数", formatNumber(stats.median)));
  cards.push(
    statCard(
      "众数",
      stats.modes.length ? stats.modes.map((value) => formatNumber(value, 3)).join(", ") : "无",
      { wide: stats.modes.length > 2 },
    ),
  );
  cards.push(statCard("最小值", formatNumber(stats.min)));
  cards.push(statCard("最大值", formatNumber(stats.max)));
  cards.push(statCard("极差", formatNumber(stats.range)));
  cards.push(
    statCard(
      state.varianceMode === "population" ? "总体方差" : "样本方差",
      formatNumber(stats.variance),
    ),
  );
  cards.push(
    statCard(
      "标准差",
      formatNumber(stats.standardDeviation),
      { small: state.varianceMode === "population" ? "总体" : "样本" },
    ),
  );
  cards.push(statCard("Q1", formatNumber(stats.q1)));
  cards.push(statCard("Q3", formatNumber(stats.q3)));
  cards.push(statCard("四分位距 IQR", formatNumber(stats.iqr)));
  cards.push(
    statCard(`P${stats.percentileLabel}`, formatNumber(stats.percentile)),
  );
  cards.push(
    statCard("平均绝对离差", formatNumber(stats.meanAbsoluteDeviation)),
  );
  cards.push(
    statCard("离差平方和", formatNumber(stats.sumSquaredDeviations)),
  );
  if (stats.weightedVariance !== null) {
    cards.push(
      statCard("加权方差", formatNumber(stats.weightedVariance), {
        small: "以权重为频率",
      }),
    );
  }
  }
  if (correlationEnabled) {
  cards.push(
    statCard(
      "相关系数 r",
      correlation.r === null ? "—" : formatNumber(correlation.r, 4),
      {
        wide: true,
        small:
          correlation.r === null
            ? "需要两个数值列且各自有变化"
            : `n = ${correlation.n}，协方差 ${formatNumber(correlation.covariance, 4)}`,
        highlight: correlation.r !== null && Math.abs(correlation.r) > 0.7,
      },
    ),
  );
  }
  if (growthEnabled && growth.latest) {
    cards.push(
      statCard(
        "最近环比",
        formatGrowth(growth.latest.monthOverMonth),
        { small: growth.latest.label },
      ),
    );
    cards.push(
      statCard(
        "最近同比",
        formatGrowth(growth.latest.yearOverYear),
        { small: growth.latest.label },
      ),
    );
  }
  if (cards.length === 0) {
    cards.push(
      statCard("提示", "请在主页「插件」管理中启用统计分析插件", {
        wide: true,
      }),
    );
  }
  elements.statsCards.append(...cards);
}

function renderGrowth(growth) {
  if (!featureEnabled("growth")) {
    elements.growthSection.hidden = true;
    return;
  }
  const rows = growth.series || [];
  const hasGrowth = rows.some(
    (row) =>
      row.monthOverMonth !== null || row.yearOverYear !== null,
  );
  elements.growthSection.hidden = !hasGrowth;
  if (!hasGrowth) return;

  const wasOpen = elements.growthSection.open;
  elements.growthTable.replaceChildren();
  const header = makeElement("div", {
    className: "stats-growth-row is-head",
  });
  header.append(
    makeElement("span", { textContent: "期间" }),
    makeElement("span", { textContent: "数值" }),
    makeElement("span", { textContent: "环比" }),
    makeElement("span", { textContent: "同比" }),
  );
  elements.growthTable.append(header);

  for (const row of rows.slice(-12)) {
    const line = makeElement("div", { className: "stats-growth-row" });
    line.append(
      makeElement("span", { textContent: row.label }),
      makeElement("span", { textContent: formatNumber(row.value, 3) }),
      makeElement("span", { textContent: formatGrowth(row.monthOverMonth) }),
      makeElement("span", { textContent: formatGrowth(row.yearOverYear) }),
    );
    elements.growthTable.append(line);
  }
  elements.growthSection.open = wasOpen;
}

function dataCategories() {
  const categories = [];
  if (state.mapping.value === null) return categories;
  state.dataset.rows.forEach((row, index) => {
    const value = tryNumber(row[state.mapping.value]);
    if (value === null) return;
    const label =
      state.mapping.label !== null
        ? String(row[state.mapping.label] ?? "").trim()
        : "";
    categories.push({
      label: label || String(index + 1),
      value,
    });
  });
  return categories;
}

function setDataChartMessage(message) {
  elements.dataChartMessage.hidden = !message;
  elements.dataChartMessage.textContent = message || "";
}

function renderDataChart(stats, correlation, paired) {
  setDataChartMessage("");
  const type = state.dataChartType;
  if (!type || !featureEnabled(CHART_FEATURE_IDS[type])) {
    dataChart.renderEmpty("所有统计图插件均已停用");
    return;
  }
  const valueName =
    state.mapping.value !== null
      ? state.dataset.columns[state.mapping.value]
      : "数值";
  const xName =
    state.mapping.x !== null ? state.dataset.columns[state.mapping.x] : "X";
  const yName =
    state.mapping.y !== null ? state.dataset.columns[state.mapping.y] : "Y";

  if (type === "bar" || type === "line" || type === "pie") {
    if (stats.count === 0) {
      dataChart.renderEmpty("暂无可用于绘图的数据");
      return;
    }
    const categories = dataCategories();
    if (categories.length === 0) {
      dataChart.renderEmpty("暂无可用于绘图的数据");
      return;
    }
    if (type === "pie" && categories.some((item) => item.value <= 0)) {
      dataChart.renderEmpty("扇形图需要所有数值大于 0");
      return;
    }
    dataChart.renderData({
      type,
      categories,
      title: `${valueName} · ${
        type === "bar" ? "条形图" : type === "line" ? "折线图" : "扇形图"
      }`,
      yLabel: valueName,
    });
    return;
  }

  if (type === "histogram") {
    if (stats.count === 0) {
      dataChart.renderEmpty("暂无可用于绘图的数据");
      return;
    }
    const { values } = getDataSeries();
    dataChart.renderData({
      type,
      bins: buildHistogram(values, state.binCount),
      title: `${valueName} · 直方图`,
      xLabel: valueName,
    });
    return;
  }

  if (type === "box") {
    if (stats.count === 0) {
      dataChart.renderEmpty("暂无可用于绘图的数据");
      return;
    }
    const { values } = getDataSeries();
    dataChart.renderData({
      type,
      box: buildBoxPlot(values),
      title: `${valueName} · 箱线图`,
      yLabel: valueName,
    });
    return;
  }

  if (type === "scatter" || type === "trend") {
    if (paired.length === 0) {
      dataChart.renderEmpty("需要两个数值列并至少有一个完整数据点");
      return;
    }
    if (type === "scatter") {
      dataChart.renderData({
        type,
        points: paired,
        title: `${xName} 与 ${yName} · 散点图`,
        xLabel: xName,
        yLabel: yName,
      });
      return;
    }

    const fit =
      state.fitType && featureEnabled(FIT_FEATURE_IDS[state.fitType])
        ? fitTrend(paired, state.fitType)
        : null;
    dataChart.renderData({
      type: "trend",
      points: paired,
      fit: fit?.ok ? fit : null,
      title: `${xName} 与 ${yName} · 趋势图`,
      xLabel: xName,
      yLabel: yName,
    });
    if (!fit) {
      setDataChartMessage("趋势拟合插件均已停用，仅显示散点。");
    } else if (!fit.ok) {
      setDataChartMessage(fit.message);
    }
  }
}

/* -------------------------------- 概率分布 -------------------------------- */

function buildDistributionSelect() {
  elements.distributionSelect.replaceChildren();
  const distributions = availableDistributions();
  if (distributions.length === 0) {
    elements.distributionSelect.append(
      makeElement("option", {
        value: "",
        textContent: "未启用概率分布插件",
      }),
    );
    elements.distributionSelect.disabled = true;
    return;
  }
  elements.distributionSelect.disabled = false;
  for (const distribution of distributions) {
    elements.distributionSelect.append(
      makeElement("option", {
        value: distribution.id,
        textContent: distribution.name,
      }),
    );
  }
  elements.distributionSelect.value = state.distributionId;
}

function distribution() {
  return state.distributionId
    ? getDistribution(state.distributionId) || null
    : null;
}

function buildDistributionParams() {
  const dist = distribution();
  elements.distributionParams.replaceChildren();
  if (!dist) return;
  for (const definition of dist.params) {
    const input = makeElement("input", {
      type: "number",
      step: definition.step ?? "any",
      min: definition.min,
      max: definition.max,
      value: String(state.distributionParams[definition.key] ?? definition.default),
      "aria-label": definition.label,
      "data-param": definition.key,
    });
    input.addEventListener("input", () => {
      state.distributionParams[definition.key] =
        input.value.trim() === "" ? NaN : Number(input.value);
      renderProbabilityView();
    });
    elements.distributionParams.append(
      makeElement("label", { className: "stats-field" }, [
        makeElement("span", { textContent: definition.label }),
        input,
      ]),
    );
  }
}

function defaultCalculationInputs(dist, params) {
  const support = dist.support(params);
  const mean = dist.mean(params);
  const variance = dist.variance(params);
  const deviation =
    Number.isFinite(variance) && variance >= 0 ? Math.sqrt(variance) : 1;
  const center = Number.isFinite(mean) ? mean : 0;
  let x = center;
  if (dist.type === "discrete") {
    x = Number.isFinite(mean) ? Math.round(mean) : 0;
    if (Number.isFinite(support.min)) x = Math.max(support.min, x);
    if (Number.isFinite(support.max)) x = Math.min(support.max, x);
  }
  let a = center - deviation;
  let b = center + deviation;
  if (Number.isFinite(support.min)) a = Math.max(support.min, a);
  if (Number.isFinite(support.max)) b = Math.min(support.max, b);
  if (!(a < b)) {
    a = Number.isFinite(support.min) ? support.min : center - 1;
    b = Number.isFinite(support.max) ? support.max : center + 1;
  }
  if (!(a < b)) {
    a = center - 1;
    b = center + 1;
  }
  state.probX = x;
  state.probA = a;
  state.probB = b;
  elements.probX.value = String(Number(x.toFixed(6)));
  elements.probA.value = String(Number(a.toFixed(6)));
  elements.probB.value = String(Number(b.toFixed(6)));
}

function buildProbCalcTypes({ reset = false } = {}) {
  const dist = distribution();
  const options =
    dist.type === "discrete"
      ? [
          ["point", "点概率 P(X = k)"],
          ["left", "左尾 P(X ≤ x)"],
          ["right", "右尾 P(X ≥ x)"],
          ["interval", "区间 P(a ≤ X ≤ b)"],
        ]
      : [
          ["point", "概率密度 f(x)"],
          ["left", "左尾 P(X ≤ x)"],
          ["right", "右尾 P(X ≥ x)"],
          ["interval", "区间 P(a ≤ X ≤ b)"],
        ];
  const previous = state.probCalcType;
  elements.probCalcType.replaceChildren();
  for (const [value, label] of options) {
    elements.probCalcType.append(
      makeElement("option", { value, textContent: label }),
    );
  }
  const values = options.map(([value]) => value);
  if (!reset && values.includes(previous)) {
    elements.probCalcType.value = previous;
  } else {
    elements.probCalcType.value =
      dist.type === "discrete" ? "point" : "left";
  }
  state.probCalcType = elements.probCalcType.value;
  updateProbCalcFields();
}

function updateProbCalcFields() {
  const type = state.probCalcType;
  const dist = distribution();
  if (!dist) return;
  const isInterval = type === "interval";
  elements.probXField.hidden = isInterval;
  elements.probRangeFields.hidden = !isInterval;
  elements.probXLabel.textContent =
    dist.type === "discrete" ? "k" : "x";
  elements.probCalcHint.textContent = isInterval
    ? dist.type === "discrete"
      ? "离散分布按整数端点计算，包含两端。"
      : "连续分布计算 P(a ≤ X ≤ b)。"
    : type === "point"
      ? dist.type === "discrete"
        ? "计算点概率 P(X = k)。"
        : "连续分布在单点的概率为 0，这里显示概率密度 f(x)。"
      : type === "left"
        ? "计算左尾概率 P(X ≤ x)。"
        : "计算右尾概率 P(X ≥ x)。";
}

function setDistribution(id, { reset = true } = {}) {
  let next = getDistribution(id);
  if (
    !next ||
    !featureEnabled(DISTRIBUTION_FEATURE_IDS[next.id] || "")
  ) {
    next = availableDistributions()[0] || null;
  }
  if (!next) {
    state.distributionId = null;
    buildDistributionParams();
    renderProbabilityView();
    return;
  }
  id = next.id;
  state.distributionId = id;
  if (reset) {
    state.distributionParams = defaultParams(next);
    state.probCalcType = next.type === "discrete" ? "point" : "left";
    defaultCalculationInputs(next, state.distributionParams);
  }
  elements.distributionSelect.value = id;
  buildDistributionParams();
  buildProbCalcTypes({ reset });
  updateProbCalcFields();
  renderProbabilityView();
}

function distributionParamErrors(validation) {
  elements.distributionParamErrors.replaceChildren();
  for (const error of validation.errors) {
    elements.distributionParamErrors.append(
      makeElement("div", { textContent: error.message }),
    );
  }
  for (const input of elements.distributionParams.querySelectorAll("input")) {
    const key = input.dataset.param;
    input.classList.toggle(
      "is-invalid",
      validation.errors.some((error) => error.key === key),
    );
  }
}

function renderDistributionInfo(dist, params, validation) {
  elements.distInfo.replaceChildren();
  if (!validation.ok) return;
  const supportText = dist.supportText(params);
  const mean = dist.mean(params);
  const variance = dist.variance(params);
  const items = [
    ["类型", dist.type === "discrete" ? "离散型" : "连续型"],
    ["参数", Object.entries(params).map(([key, value]) => `${key} = ${formatNumber(value, 4)}`).join("，")],
    ["支撑集", supportText],
    ["均值", formatNumber(mean)],
    ["方差", formatNumber(variance)],
    ["标准差", Number.isFinite(variance) ? formatNumber(Math.sqrt(Math.max(0, variance))) : "—"],
  ];
  for (const [label, value] of items) {
    elements.distInfo.append(
      makeElement("div", {
        className: `stats-info-item ${label === "支撑集" || label === "参数" ? "is-wide" : ""}`.trim(),
      }, [
        makeElement("span", { textContent: label }),
        makeElement("strong", { textContent: value }),
      ]),
    );
  }
}

function currentProbInputs() {
  const read = (input) =>
    input.value.trim() === "" ? NaN : Number(input.value);
  return {
    x: read(elements.probX),
    a: read(elements.probA),
    b: read(elements.probB),
  };
}

function probabilityHighlight() {
  if (state.probCalcType === "interval") {
    return { type: "range", a: state.probA, b: state.probB };
  }
  if (["point", "left", "right"].includes(state.probCalcType)) {
    return { type: state.probCalcType, x: state.probX };
  }
  return null;
}

function renderProbabilityView() {
  const dist = distribution();
  if (!dist) {
    elements.distributionParamErrors.replaceChildren();
    elements.distInfo.replaceChildren();
    elements.probResults.replaceChildren(
      makeElement("div", {
        className: "stats-prob-error",
        textContent:
          "所有概率分布插件均已停用，请在主页「插件」管理中启用。",
      }),
    );
    probChart.renderEmpty("所有概率分布插件均已停用");
    return;
  }
  const validation = validateParams(dist, state.distributionParams);
  distributionParamErrors(validation);
  renderDistributionInfo(dist, state.distributionParams, validation);

  if (!validation.ok) {
    probChart.renderEmpty("请修正分布参数");
    elements.probResults.replaceChildren(
      makeElement("div", {
        className: "stats-prob-error",
        textContent: validation.errors.map((error) => error.message).join("；"),
      }),
    );
    return;
  }

  const params = validation.params;
  const inputs = currentProbInputs();
  let inputError = "";
  if (state.probCalcType === "interval") {
    if (!Number.isFinite(inputs.a) || !Number.isFinite(inputs.b)) {
      inputError = "请输入有效的区间端点。";
    } else if (inputs.a > inputs.b) {
      inputError = "需要满足 a ≤ b。";
    }
  } else if (!Number.isFinite(inputs.x)) {
    inputError = "请输入有效的 x / k 值。";
  }

  const range = chartRangeFor(dist, params);
  const chartFeatureId = state.probChartMode
    ? PROB_CHART_FEATURE_IDS[state.probChartMode]
    : null;
  if (chartFeatureId && featureEnabled(chartFeatureId)) {
    probChart.renderDistribution({
      distribution: dist,
      params,
      range,
      mode: state.probChartMode,
      highlight: inputError ? null : probabilityHighlight(),
      title: `${dist.name} · ${state.probChartMode === "cdf" ? "累积分布" : "概率 / 密度"}`,
    });
  } else {
    probChart.renderEmpty("概率图插件均已停用");
  }

  if (inputError) {
    elements.probResults.replaceChildren(
      makeElement("div", {
        className: "stats-prob-error",
        textContent: inputError,
      }),
    );
    return;
  }

  renderProbabilityResult(dist, params, inputs);
}

function resultCard(title, value, subtitle, rows = []) {
  const card = makeElement("div", { className: "stats-result-card" }, [
    makeElement("h3", { textContent: title }),
    makeElement("div", { className: "stats-result-main" }, [
      makeElement("strong", { textContent: value }),
      subtitle
        ? makeElement("span", { textContent: subtitle })
        : null,
    ]),
  ]);
  for (const [label, rowValue] of rows) {
    card.append(
      makeElement("div", { className: "stats-result-row" }, [
        makeElement("span", { textContent: label }),
        makeElement("span", { textContent: rowValue }),
      ]),
    );
  }
  return card;
}

function renderProbabilityResult(dist, params, inputs) {
  const type = state.probCalcType;
  const rows = [];
  let title;
  let value;
  let subtitle;
  let complement = null;

  if (type === "point") {
    const raw = probabilityAtPoint(dist, inputs.x, params);
    if (dist.type === "discrete") {
      title = `P(X = ${formatNumber(inputs.x, 4)})`;
      value = formatPercent(raw, 5);
      subtitle = `小数：${formatNumber(raw, 8)}`;
      rows.push(["概率（小数）", formatNumber(raw, 8)]);
      rows.push(["百分比", formatPercent(raw, 5)]);
      rows.push(["互补概率", formatPercent(1 - raw, 5)]);
    } else {
      title = `概率密度 f(${formatNumber(inputs.x, 4)})`;
      value = formatNumber(raw, 6);
      subtitle = "连续分布在单点的概率为 0";
      rows.push(["概率密度", formatNumber(raw, 8)]);
      rows.push(["P(X = x)", "0"]);
    }
  } else if (type === "left") {
    const p = leftProbability(dist, inputs.x, params);
    title = `P(X ≤ ${formatNumber(inputs.x, 4)})`;
    value = formatPercent(p, 5);
    subtitle = `小数：${formatNumber(p, 8)}`;
    complement = strictRightProbability(dist, inputs.x, params);
    rows.push(["左尾概率", formatNumber(p, 8)]);
    rows.push(["百分比", formatPercent(p, 5)]);
    rows.push([
      "P(X > x)",
      formatPercent(complement, 5),
    ]);
  } else if (type === "right") {
    const p = rightProbability(dist, inputs.x, params);
    title = `P(X ≥ ${formatNumber(inputs.x, 4)})`;
    value = formatPercent(p, 5);
    subtitle = `小数：${formatNumber(p, 8)}`;
    complement = strictLeftProbability(dist, inputs.x, params);
    rows.push(["右尾概率", formatNumber(p, 8)]);
    rows.push(["百分比", formatPercent(p, 5)]);
    rows.push(["P(X < x)", formatPercent(complement, 5)]);
  } else {
    const p = intervalProbability(dist, inputs.a, inputs.b, params);
    title = `P(${formatNumber(inputs.a, 4)} ≤ X ≤ ${formatNumber(inputs.b, 4)})`;
    value = p === null ? "—" : formatPercent(p, 5);
    subtitle =
      p === null ? "区间无效" : `小数：${formatNumber(p, 8)}`;
    if (p !== null) {
      rows.push(["区间概率", formatNumber(p, 8)]);
      rows.push(["百分比", formatPercent(p, 5)]);
    }
  }

  rows.push([
    "分布",
    dist.name,
  ]);
  rows.push([
    "参数",
    Object.entries(params).map(([key, paramValue]) => `${key} = ${formatNumber(paramValue, 4)}`).join("，"),
  ]);

  elements.probResults.replaceChildren(
    resultCard(title, value, subtitle, rows),
    makeElement("div", { className: "stats-result-card" }, [
      makeElement("h3", { textContent: "提示" }),
      makeElement("p", {
        className: "stats-hint",
        textContent:
          dist.type === "discrete"
            ? "离散分布的概率质量函数给出 P(X = k)。区间概率包含两端整数。"
            : "连续分布使用概率密度函数；区间概率等于密度曲线下的面积。",
      }),
    ]),
  );
}

/* --------------------------------- 事件绑定 -------------------------------- */

function bindEvents() {
  elements.themeBtn.addEventListener("click", () => {
    setTheme(theme === "dark" ? "light" : "dark");
  });
  elements.dataModeBtn.addEventListener("click", () => setMode("data"));
  elements.probModeBtn.addEventListener("click", () =>
    setMode("probability"),
  );

  elements.addRowBtn.addEventListener("click", addRow);
  elements.addColumnBtn.addEventListener("click", addColumn);
  elements.importCsvBtn.addEventListener("click", () => elements.csvFile.click());
  elements.csvFile.addEventListener("change", () => {
    const file = elements.csvFile.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      try {
        replaceDataset(
          DataSet.fromCsv(String(reader.result)),
          "CSV 已导入。",
        );
      } catch (error) {
        showToast(`CSV 导入失败：${error.message || "文件格式无效"}`, "error");
      }
    });
    reader.readAsText(file);
    elements.csvFile.value = "";
  });
  elements.exportCsvBtn.addEventListener("click", () => {
    downloadFile(
      "visiblemath-data.csv",
      state.dataset.toCsv(),
      "text/csv",
    );
  });
  elements.demoDataBtn.addEventListener("click", () => {
    replaceDataset(DataSet.demo(), "已载入示例数据。");
  });
  elements.clearDataBtn.addEventListener("click", () => {
    replaceDataset(new DataSet(state.dataset.columns, []), "数据已清空。");
  });

  const mappingSelects = [
    elements.valueColumn,
    elements.weightColumn,
    elements.xColumn,
    elements.yColumn,
    elements.labelColumn,
  ];
  for (const select of mappingSelects) {
    select.addEventListener("change", () => {
      readMappingFromSelects();
      renderDataView();
    });
  }

  elements.percentileInput.addEventListener("change", () => {
    state.percentile = Math.max(
      0,
      Math.min(100, Math.round(Number(elements.percentileInput.value) || 0)),
    );
    elements.percentileInput.value = String(state.percentile);
    renderDataView();
  });
  elements.binCountInput.addEventListener("change", () => {
    state.binCount = Math.max(
      1,
      Math.min(50, Math.round(Number(elements.binCountInput.value) || 8)),
    );
    elements.binCountInput.value = String(state.binCount);
    renderDataView();
  });
  elements.varianceMode.addEventListener("change", () => {
    state.varianceMode = elements.varianceMode.value;
    renderDataView();
  });
  elements.fitType.addEventListener("change", () => {
    state.fitType = elements.fitType.value;
    renderDataView();
  });

  for (const button of elements.dataChartTabs.querySelectorAll(
    ".stats-chart-tab",
  )) {
    button.addEventListener("click", () => {
      state.dataChartType = button.dataset.chart;
      for (const item of elements.dataChartTabs.children) {
        const active = item === button;
        item.classList.toggle("is-active", active);
        item.setAttribute("aria-selected", String(active));
      }
      renderDataView();
    });
  }

  elements.distributionSelect.addEventListener("change", () => {
    setDistribution(elements.distributionSelect.value, { reset: true });
  });
  elements.probCalcType.addEventListener("change", () => {
    state.probCalcType = elements.probCalcType.value;
    updateProbCalcFields();
    renderProbabilityView();
  });
  elements.probX.addEventListener("input", () => {
    const raw = elements.probX.value.trim();
    state.probX = raw === "" ? NaN : Number(raw);
    renderProbabilityView();
  });
  elements.probA.addEventListener("input", () => {
    const raw = elements.probA.value.trim();
    state.probA = raw === "" ? NaN : Number(raw);
    renderProbabilityView();
  });
  elements.probB.addEventListener("input", () => {
    const raw = elements.probB.value.trim();
    state.probB = raw === "" ? NaN : Number(raw);
    renderProbabilityView();
  });
  for (const button of elements.probChartTabs.querySelectorAll(
    ".stats-chart-tab",
  )) {
    button.addEventListener("click", () => {
      state.probChartMode = button.dataset.probChart;
      for (const item of elements.probChartTabs.children) {
        const active = item === button;
        item.classList.toggle("is-active", active);
        item.setAttribute("aria-selected", String(active));
      }
      renderProbabilityView();
    });
  }

  elements.exportPngBtn.addEventListener("click", () => {
    const canvas =
      state.mode === "data" ? elements.dataChart : elements.probChart;
    const anchor = document.createElement("a");
    anchor.href = canvas.toDataURL("image/png");
    anchor.download = `visiblemath-${state.mode === "data" ? "statistics" : "distribution"}.png`;
    anchor.click();
    showToast("PNG 已导出。");
  });

  elements.helpBtn.addEventListener("click", () => {
    elements.helpDialog.showModal();
  });
  elements.helpDialog.addEventListener("click", (event) => {
    if (event.target === elements.helpDialog) elements.helpDialog.close();
  });
}

/* --------------------------------- 初始化 -------------------------------- */

function init() {
  setTheme(theme, false);
  bindThemeStorage(setTheme);
  applyFeatureConfiguration();
  buildDistributionSelect();
  setDistribution(state.distributionId, { reset: true });
  refreshDataSelects({ reset: true });
  renderTable();
  bindEvents();
  setMode(state.mode);
  elements.percentileInput.value = String(state.percentile);
  elements.binCountInput.value = String(state.binCount);
  elements.varianceMode.value = state.varianceMode;
  if (state.fitType) elements.fitType.value = state.fitType;
}

init();
