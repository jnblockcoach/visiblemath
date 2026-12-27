import { compileEquationSet } from "./math.js?v=1.1.0";
import { Plot } from "./plot.js?v=1.1.0";
import { createKeyboard } from "./keyboard.js?v=1.1.0";
import { analyzeFunction } from "./analysis.js?v=1.1.0";
import { renderLatexInto } from "../shared/latex.js?v=1.1.0";
import { bindThemeStorage, updateThemeColor } from "../shared/theme.js?v=1.1.0";
import {
  isPluginEnabled,
  pluginPreferenceKey,
} from "../shared/plugin-settings.js?v=1.1.0";
import {
  isGreekSymbol,
  isParameterSymbol,
  symbolName,
} from "./symbols.js?v=1.1.0";

const LEGACY_STORAGE_KEYS = ["functiondraw:v1", "visiblemath:3d:v1"];

for (const key of LEGACY_STORAGE_KEYS) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}
const PALETTE = [
  "#2563eb",
  "#e11d48",
  "#059669",
  "#d97706",
  "#7c3aed",
  "#0891b2",
  "#db2777",
  "#4f46e5",
];

const DEFAULT_PARAMETER = () => ({
  value: 1,
  min: -5,
  max: 5,
  step: 0.1,
});

const ICONS = {
  eye: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.75"/></svg>`,
  eyeOff: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m3 3 18 18"/><path d="M10.6 6.1A10.4 10.4 0 0 1 12 6c6 0 9.5 6 9.5 6a18 18 0 0 1-3.2 3.9"/><path d="M6.2 7.5C3.9 9.2 2.5 12 2.5 12S6 18 12 18c1.4 0 2.7-.3 3.8-.8"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>`,
  trash: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6.5 7l.8 12.5h9.4L17.5 7"/><path d="M9.5 7V4.5h5V7"/></svg>`,
  pencil: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>`,
  analysis: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19V5M4 19h16"/><path d="M7 15.5l3.2-4.8 2.8 3.2 3.5-6.1"/><circle cx="7" cy="15.5" r="1" fill="currentColor" stroke="none"/><circle cx="17.5" cy="7.8" r="1" fill="currentColor" stroke="none"/></svg>`,
  keyboard: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="5.5" width="19" height="13" rx="2.5"/><path d="M6 9h.01M9.5 9h.01M13 9h.01M16.5 9h.01M20 9h.01M6 12.5h.01M9.5 12.5h.01M13 12.5h.01M16.5 12.5h.01M20 12.5h.01M7.5 16h9"/></svg>`,
  moon: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.3 15.4A8.6 8.6 0 0 1 8.6 3.7a8.6 8.6 0 1 0 11.7 11.7Z"/></svg>`,
  sun: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`,
};

const elements = {
  addForm: document.getElementById("addForm"),
  newExpr: document.getElementById("newExpr"),
  keyboardTrigger: document.getElementById("keyboardTrigger"),
  funcList: document.getElementById("funcList"),
  funcCount: document.getElementById("funcCount"),
  themeBtn: document.getElementById("themeBtn"),
  helpBtn: document.getElementById("helpBtn"),
  helpDialog: document.getElementById("helpDialog"),
  resetBtn: document.getElementById("resetBtn"),
  gridModeBtn: document.getElementById("gridModeBtn"),
  zoomIn: document.getElementById("zoomIn"),
  zoomOut: document.getElementById("zoomOut"),
  canvas: document.getElementById("plot"),
  readout: document.getElementById("readout"),
  plotHint: document.getElementById("plotHint"),
  paramPanel: document.getElementById("paramPanel"),
  paramCount: document.getElementById("paramCount"),
  paramList: document.getElementById("paramList"),
  analysisDialog: document.getElementById("analysisDialog"),
  analysisFormula: document.getElementById("analysisFormula"),
  analysisNote: document.getElementById("analysisNote"),
  analysisGrid: document.getElementById("analysisGrid"),
};

let idCounter = 0;
function newId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  idCounter += 1;
  return `f${Date.now().toString(36)}${idCounter.toString(36)}`;
}

function initialState() {
  return {
    functions: [],
    parameters: {},
  };
}

const state = initialState();
const compiled = new Map();
let theme =
  document.documentElement.dataset.theme === "dark" ? "dark" : "light";
let hintHidden = false;
let gridMode = "cartesian";
let featureHintTimer = null;

const FEATURE_SOURCE = "2d";
const FEATURE_LABELS = {
  explicit: "显式函数",
  implicit: "隐式方程",
  inequality: "不等式与区域填充",
  system: "方程组",
  polar: "极坐标曲线",
  parametric: "参数方程",
  parameters: "参数滑动条",
  analysis: "函数分析",
  "polar-grid": "极坐标网格",
  "display-bounds": "显示区间",
};

function featureEnabled(id) {
  return isPluginEnabled(pluginPreferenceKey(FEATURE_SOURCE, id), true);
}

function featureIdForResult(result) {
  if (!result || result.empty || result.error) return null;
  if (result.system) return "system";
  switch (result.mode) {
    case "explicit":
      return "explicit";
    case "implicit":
      return "implicit";
    case "inequality":
      return "inequality";
    case "polar":
      return "polar";
    case "parametric":
      return "parametric";
    default:
      return null;
  }
}

function showFeatureNotice(message) {
  elements.plotHint.textContent = message;
  elements.plotHint.classList.remove("is-hidden");
  hintHidden = false;
  clearTimeout(featureHintTimer);
  featureHintTimer = setTimeout(() => {
    hideHint();
  }, 2600);
}

function checkCompiledFeature(result) {
  const id = featureIdForResult(result);
  if (id && !featureEnabled(id)) {
    showFeatureNotice(`插件「${FEATURE_LABELS[id]}」已停用`);
    return false;
  }
  return true;
}

const parameterValues = Object.create(null);
let activeParameterSymbols = [];
let parameterSignature = null;

function compileAll() {
  compiled.clear();
  for (const func of state.functions) {
    compiled.set(func.id, compileEquationSet(func.expr));
  }
}

function defaultBounds() {
  return { xMin: null, xMax: null, yMin: null, yMax: null };
}

function normalizeBounds(bounds) {
  if (!bounds) return null;
  const result = {};
  let hasBound = false;
  for (const key of ["xMin", "xMax", "yMin", "yMax"]) {
    const value = bounds[key];
    if (value === null || value === undefined || value === "") {
      result[key] = null;
    } else {
      const number = Number(value);
      if (!Number.isFinite(number)) return null;
      result[key] = number;
      hasBound = true;
    }
  }
  if (
    result.xMin !== null &&
    result.xMax !== null &&
    result.xMin >= result.xMax
  ) {
    return null;
  }
  if (
    result.yMin !== null &&
    result.yMax !== null &&
    result.yMin >= result.yMax
  ) {
    return null;
  }
  return hasBound ? result : null;
}

function ensureFunctionRange(func, result) {
  if (result.mode !== "polar" && result.mode !== "parametric") {
    return null;
  }

  const defaultRange = result.defaultRange || {
    min: 0,
    max: Math.PI * 2,
  };
  if (
    !func.range ||
    !Number.isFinite(func.range.min) ||
    !Number.isFinite(func.range.max) ||
    func.range.min >= func.range.max
  ) {
    func.range = {
      min: defaultRange.min,
      max: defaultRange.max,
    };
  }
  return func.range;
}

function formatRangeValue(value) {
  if (!Number.isFinite(value)) return "0";
  return String(Number(value.toPrecision(10)));
}

function buildPlotFunction(func, result, id) {
  const evaluate = result.fn;
  const evaluateX = result.fnX;
  const evaluateY = result.fnY;
  return {
    id,
    color: func.color,
    visible: func.visible,
    fn: evaluate
      ? (x, y) => evaluate(x, y, parameterValues)
      : null,
    fnX: evaluateX
      ? (x, y) => evaluateX(x, y, parameterValues)
      : null,
    fnY: evaluateY
      ? (x, y) => evaluateY(x, y, parameterValues)
      : null,
    mode: result.mode || "explicit",
    range: ensureFunctionRange(func, result),
    rangeVariable: result.rangeVariable || null,
    operator: result.operator || null,
    strict: Boolean(result.strict),
    bounds: normalizeBounds(func.bounds),
  };
}

function syncPlot() {
  const functions = [];
  for (const func of state.functions) {
    const result = compiled.get(func.id) || compileEquationSet(func.expr);
    if (result.system) {
      if (result.error) continue;
      const residuals = (result.parts || [])
        .map((part) => part.residual)
        .filter((residual) => typeof residual === "function");
      if (!residuals.length) continue;
      functions.push({
        id: func.id,
        color: func.color,
        visible: func.visible,
        mode: "system",
        fn: null,
        residuals: residuals.map(
          (residual) => (x, y) => residual(x, y, parameterValues),
        ),
        bounds: normalizeBounds(func.bounds),
      });
      continue;
    }
    functions.push(buildPlotFunction(func, result, func.id));
  }
  plot.setFunctions(functions);
}

/* -------------------------------- 绘图区 -------------------------------- */

const plot = new Plot(elements.canvas, {
  onViewChange: () => {
    hideHint();
  },
  onPointerMove: (point) => {
    setReadout(point);
  },
});

const keyboard = createKeyboard();

compileAll();
refreshParameters();
syncPlot();

/* --------------------------------- 主题 --------------------------------- */

function applyTheme(next, persist = true) {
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
  plot.requestRender();
}

/* ------------------------------- 读数显示 ------------------------------- */

function formatCoord(value) {
  if (!Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  if (abs >= 1e6 || (abs > 0 && abs < 1e-3)) {
    return value.toExponential(2).replace("e+", "e");
  }
  return (
    value
      .toFixed(3)
      .replace(/\.?0+$/, "")
      .replace(/^-0$/, "0") || "0"
  );
}

function setReadout(point) {
  if (!point) {
    elements.readout.textContent = "x —   y —";
    elements.readout.classList.add("is-idle");
    return;
  }
  elements.readout.classList.remove("is-idle");
  elements.readout.textContent = `x ${formatCoord(point.x)}   y ${formatCoord(
    point.y,
  )}`;
}

function hideHint() {
  if (hintHidden) return;
  hintHidden = true;
  elements.plotHint.classList.add("is-hidden");
}

/* -------------------------------- 参数面板 ------------------------------- */

function formatParameterValue(value) {
  if (!Number.isFinite(value)) return "0";
  return String(Number(value.toPrecision(12)));
}

function ensureParameter(symbol) {
  if (!state.parameters[symbol]) {
    state.parameters[symbol] = DEFAULT_PARAMETER();
  }
  return state.parameters[symbol];
}

function setParameterValue(symbol, value) {
  const parameter = state.parameters[symbol];
  if (!parameter || !Number.isFinite(value)) return;

  parameter.value = value;
  parameterValues[symbol] = value;
  plot.requestRender();
}

function createNumberInput(className, value, label, onChange) {
  const input = document.createElement("input");
  input.type = "number";
  input.step = "any";
  input.className = className;
  input.value = formatParameterValue(value);
  input.setAttribute("aria-label", label);
  input.addEventListener("change", onChange);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      input.blur();
    }
  });
  return input;
}

function createParameterControl(symbol) {
  const parameter = ensureParameter(symbol);

  const item = document.createElement("div");
  item.className = "param-item";
  item.dataset.symbol = symbol;

  const top = document.createElement("div");
  top.className = "param-top";

  const symbolElement = document.createElement("span");
  symbolElement.className = "param-symbol";
  symbolElement.textContent = symbol;
  symbolElement.title = `参数 ${symbolName(symbol)}`;

  const nameElement = document.createElement("span");
  nameElement.className = "param-name";
  if (isGreekSymbol(symbol)) {
    nameElement.textContent = symbolName(symbol);
  } else {
    nameElement.hidden = true;
  }

  const slider = document.createElement("input");
  slider.type = "range";
  slider.className = "param-slider";
  slider.setAttribute("aria-label", `参数 ${symbolName(symbol)} 滑块`);

  const valueInput = createNumberInput(
    "param-value",
    parameter.value,
    `参数 ${symbolName(symbol)} 的值`,
  );

  const settings = document.createElement("div");
  settings.className = "param-settings";

  const minInput = createNumberInput(
    "param-range-input",
    parameter.min,
    `参数 ${symbolName(symbol)} 的最小值`,
  );
  const maxInput = createNumberInput(
    "param-range-input",
    parameter.max,
    `参数 ${symbolName(symbol)} 的最大值`,
  );
  const stepInput = createNumberInput(
    "param-range-input",
    parameter.step,
    `参数 ${symbolName(symbol)} 的步长`,
  );

  const makeSetting = (labelText, field) => {
    const label = document.createElement("label");
    const labelSpan = document.createElement("span");
    labelSpan.textContent = labelText;
    label.append(labelSpan, field);
    return label;
  };

  settings.append(
    makeSetting("最小", minInput),
    makeSetting("最大", maxInput),
    makeSetting("步长", stepInput),
  );

  const syncSlider = () => {
    slider.min = String(parameter.min);
    slider.max = String(parameter.max);
    slider.step = String(parameter.step);
    slider.value = String(parameter.value);
  };

  const syncFields = () => {
    valueInput.value = formatParameterValue(parameter.value);
    minInput.value = formatParameterValue(parameter.min);
    maxInput.value = formatParameterValue(parameter.max);
    stepInput.value = formatParameterValue(parameter.step);
  };

  const commitValue = () => {
    if (!valueInput.value.trim()) {
      syncFields();
      syncSlider();
      return;
    }

    const value = Number(valueInput.value);
    if (!Number.isFinite(value)) {
      syncFields();
      syncSlider();
      return;
    }

    if (value < parameter.min) parameter.min = value;
    if (value > parameter.max) parameter.max = value;

    setParameterValue(symbol, value);
    syncSlider();
    syncFields();
  };

  const commitRange = () => {
    if (
      !minInput.value.trim() ||
      !maxInput.value.trim() ||
      !stepInput.value.trim()
    ) {
      syncFields();
      syncSlider();
      return;
    }

    const min = Number(minInput.value);
    const max = Number(maxInput.value);
    const step = Number(stepInput.value);

    if (
      !Number.isFinite(min) ||
      !Number.isFinite(max) ||
      !Number.isFinite(step) ||
      min >= max ||
      step <= 0
    ) {
      syncFields();
      syncSlider();
      return;
    }

    parameter.min = min;
    parameter.max = max;
    parameter.step = step;

    if (parameter.value < min) {
      setParameterValue(symbol, min);
    } else if (parameter.value > max) {
      setParameterValue(symbol, max);
    }

    syncSlider();
    syncFields();
  };

  slider.addEventListener("input", () => {
    const value = Number(slider.value);
    setParameterValue(symbol, value);
    valueInput.value = formatParameterValue(value);
  });

  valueInput.addEventListener("change", commitValue);
  minInput.addEventListener("change", commitRange);
  maxInput.addEventListener("change", commitRange);
  stepInput.addEventListener("change", commitRange);

  top.append(symbolElement, nameElement, valueInput);
  item.append(top, slider, settings);

  syncSlider();

  return item;
}

function renderParameterPanel() {
  const hasParameters =
    featureEnabled("parameters") && activeParameterSymbols.length > 0;
  document.body.classList.toggle("has-parameters", hasParameters);
  elements.paramPanel.hidden = !hasParameters;
  elements.paramCount.textContent = String(activeParameterSymbols.length);
  elements.paramList.replaceChildren();

  if (!hasParameters) return;

  for (const symbol of activeParameterSymbols) {
    elements.paramList.append(createParameterControl(symbol));
  }
}

function refreshParameters() {
  const symbols = [];
  const seen = new Set();

  for (const func of state.functions) {
    const result = compiled.get(func.id);
    if (!result?.parameters) continue;

    for (const symbol of result.parameters) {
      if (!isParameterSymbol(symbol) || seen.has(symbol)) continue;
      seen.add(symbol);
      symbols.push(symbol);
    }
  }

  activeParameterSymbols = symbols;

  for (const symbol of symbols) ensureParameter(symbol);

  for (const symbol of Object.keys(parameterValues)) {
    if (!seen.has(symbol)) delete parameterValues[symbol];
  }
  for (const symbol of symbols) {
    parameterValues[symbol] = state.parameters[symbol].value;
  }

  const signature = symbols.join("\u0001");
  if (signature !== parameterSignature) {
    parameterSignature = signature;
    renderParameterPanel();
  }
}

/* ------------------------------- 函数列表 ------------------------------- */

function pickColor() {
  const used = new Set(
    state.functions.map((func) => func.color.toLowerCase()),
  );
  return (
    PALETTE.find((color) => !used.has(color.toLowerCase())) ||
    PALETTE[state.functions.length % PALETTE.length]
  );
}

function openKeyboardForEdit(func) {
  keyboard.open({
    value: func.expr,
    title: "编辑方程",
    applyLabel: "保存",
    onSubmit: (expr) => {
      const nextResult = compileEquationSet(expr);
      if (!checkCompiledFeature(nextResult)) return false;
      func.expr = expr;
      compiled.set(func.id, nextResult);
      refreshParameters();
      renderList();
      syncPlot();
      return true;
    },
  });
}

const ANALYSIS_WIDE_ITEMS = new Set([
  "domain",
  "range",
  "sign",
  "asymptote-vertical",
  "asymptote-horizontal",
  "asymptote-slant",
  "discontinuities",
  "monotonicity",
  "convexity",
]);

function renderAnalysisResult(analysis) {
  elements.analysisGrid.replaceChildren();

  for (const item of analysis.items) {
    const card = document.createElement("section");
    card.className = "analysis-item";
    if (item.hard) card.classList.add("is-hard");
    if (ANALYSIS_WIDE_ITEMS.has(item.key)) card.classList.add("is-wide");

    const heading = document.createElement("h3");
    heading.textContent = item.label;

    const value = document.createElement("div");
    value.className = "analysis-value";
    value.textContent = item.value;

    card.append(heading, value);
    elements.analysisGrid.append(card);
  }
}

function openAnalysis(func) {
  if (!featureEnabled("analysis")) {
    showFeatureNotice("插件「函数分析」已停用");
    return;
  }
  const result = compiled.get(func.id);
  if (
    !result ||
    result.error ||
    result.mode !== "explicit" ||
    !result.fn ||
    !result.expressionAst
  ) {
    return;
  }

  renderLatexInto(elements.analysisFormula, result.latex, func.expr);

  const parameterText =
    result.parameters.length > 0
      ? `当前参数：${result.parameters
          .map(
            (symbol) =>
              `${symbol} = ${formatParameterValue(parameterValues[symbol])}`,
          )
          .join("，")}`
      : "";

  elements.analysisNote.textContent = `数值分析区间：[-10, 10]。${
    parameterText ? `
${parameterText}` : ""
  }`;
  elements.analysisGrid.replaceChildren();

  const loading = document.createElement("div");
  loading.className = "analysis-loading";
  loading.textContent = "正在分析…";
  elements.analysisGrid.append(loading);

  if (!elements.analysisDialog.open) {
    elements.analysisDialog.showModal();
  }

  const evaluate = (x) => result.fn(x, undefined, parameterValues);

  requestAnimationFrame(() => {
    if (!elements.analysisDialog.open) return;

    try {
      const analysis = analyzeFunction({
        fn: evaluate,
        ast: result.expressionAst,
        parameters: parameterValues,
      });
      elements.analysisNote.textContent = `${analysis.note}${
        parameterText ? `
${parameterText}` : ""
      }`;
      renderAnalysisResult(analysis);
    } catch {
      elements.analysisGrid.replaceChildren();
      const failure = document.createElement("section");
      failure.className = "analysis-item is-hard is-wide";
      const heading = document.createElement("h3");
      heading.textContent = "分析失败";
      const value = document.createElement("div");
      value.className = "analysis-value";
      value.textContent =
        "由于太过困难，这项分析使计算机无能为力。";
      failure.append(heading, value);
      elements.analysisGrid.append(failure);
    }
  });
}

function createRangeEditor(func, result) {
  const range = ensureFunctionRange(func, result);
  if (!range || result.error || result.empty) return null;

  const wrapper = document.createElement("div");
  wrapper.className = "func-range";

  const label = document.createElement("span");
  label.className = "func-range-label";
  label.textContent = `${result.rangeVariable || "t"} ∈`;

  const makeRangeInput = (value, ariaLabel) => {
    const input = document.createElement("input");
    input.type = "number";
    input.step = "any";
    input.className = "range-input";
    input.value = formatRangeValue(value);
    input.title = "曲线参数范围（弧度，默认 0 到 2π）";
    input.setAttribute("aria-label", ariaLabel);
    input.addEventListener("change", () => {
      const next = Number(input.value);
      if (!Number.isFinite(next)) {
        input.value = formatRangeValue(
          input === minInput ? range.min : range.max,
        );
        return;
      }
      if (input === minInput) {
        if (next >= range.max) {
          input.value = formatRangeValue(range.min);
          return;
        }
        range.min = next;
      } else {
        if (next <= range.min) {
          input.value = formatRangeValue(range.max);
          return;
        }
        range.max = next;
      }
      func.range = range;
      syncPlot();
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        input.blur();
      }
    });
    return input;
  };

  const minInput = makeRangeInput(
    range.min,
    `${result.rangeVariable || "t"} 范围起点`,
  );
  const maxInput = makeRangeInput(
    range.max,
    `${result.rangeVariable || "t"} 范围终点`,
  );

  const bracketOpen = document.createElement("span");
  bracketOpen.className = "func-range-bracket";
  bracketOpen.textContent = "[";
  const bracketClose = document.createElement("span");
  bracketClose.className = "func-range-bracket";
  bracketClose.textContent = "]";
  const dash = document.createElement("span");
  dash.className = "func-range-dash";
  dash.textContent = ",";

  wrapper.append(
    label,
    bracketOpen,
    minInput,
    dash,
    maxInput,
    bracketClose,
  );
  return wrapper;
}

function createBoundsEditor(func) {
  const bounds = { ...defaultBounds(), ...(func.bounds || {}) };
  const wrapper = document.createElement("div");
  wrapper.className = "func-bounds";

  const title = document.createElement("div");
  title.className = "func-bounds-title";
  title.textContent = "显示区间（留空不限）";
  wrapper.append(title);

  const inputs = {};
  const formatBound = (value) =>
    Number.isFinite(value)
      ? String(Number(value.toPrecision(10)))
      : "";

  const syncFields = () => {
    for (const key of ["xMin", "xMax", "yMin", "yMax"]) {
      inputs[key].value = formatBound(func.bounds?.[key]);
    }
  };

  const commit = () => {
    const next = defaultBounds();
    for (const key of ["xMin", "xMax", "yMin", "yMax"]) {
      const raw = inputs[key].value.trim();
      if (!raw) {
        next[key] = null;
        continue;
      }
      const value = Number(raw);
      if (!Number.isFinite(value)) {
        syncFields();
        return;
      }
      next[key] = value;
    }
    if (
      (next.xMin !== null &&
        next.xMax !== null &&
        next.xMin >= next.xMax) ||
      (next.yMin !== null && next.yMax !== null && next.yMin >= next.yMax)
    ) {
      syncFields();
      return;
    }
    func.bounds = next;
    syncFields();
    syncPlot();
  };

  const makeInput = (key, label) => {
    const input = document.createElement("input");
    input.type = "number";
    input.step = "any";
    input.className = "range-input";
    input.title = "限定曲线的显示区间，留空表示不限制";
    input.setAttribute("aria-label", label);
    input.addEventListener("change", commit);
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        input.blur();
      }
    });
    inputs[key] = input;
    return input;
  };

  const makeRow = (axis, minKey, maxKey) => {
    const row = document.createElement("div");
    row.className = "func-bounds-row";
    const label = document.createElement("span");
    label.className = "func-bounds-label";
    label.textContent = axis;
    const open = document.createElement("span");
    open.className = "func-range-bracket";
    open.textContent = "[";
    const minInput = makeInput(minKey, `${axis} 最小值（留空不限）`);
    const comma = document.createElement("span");
    comma.className = "func-range-dash";
    comma.textContent = ",";
    const maxInput = makeInput(maxKey, `${axis} 最大值（留空不限）`);
    const close = document.createElement("span");
    close.className = "func-range-bracket";
    close.textContent = "]";
    row.append(label, open, minInput, comma, maxInput, close);
    return row;
  };

  wrapper.append(
    makeRow("x ∈", "xMin", "xMax"),
    makeRow("y ∈", "yMin", "yMax"),
  );
  syncFields();
  return wrapper;
}

function createFunctionRow(func, index) {
  const li = document.createElement("li");
  li.className = "func-item";
  li.dataset.id = func.id;
  li.classList.toggle("is-hidden", !func.visible);

  const row = document.createElement("div");
  row.className = "func-row";

  const colorInput = document.createElement("input");
  colorInput.type = "color";
  colorInput.className = "color-dot";
  colorInput.value = func.color;
  colorInput.title = "图像颜色";
  colorInput.setAttribute("aria-label", "图像颜色");
  colorInput.addEventListener("input", () => {
    func.color = colorInput.value;
    syncPlot();
  });

  const result = compiled.get(func.id) || compileEquationSet(func.expr);

  const display = document.createElement("button");
  display.type = "button";
  display.className = "equation-display";
  display.title = "点击编辑方程";
  display.setAttribute(
    "aria-label",
    `编辑图像 ${index + 1}：${func.expr || "空表达式"}`,
  );

  if (result.error) {
    display.classList.add("has-error");
    display.textContent = func.expr || "空表达式";
    li.classList.add("has-error");
  } else if (result.empty) {
    display.classList.add("is-empty");
    display.textContent = "空表达式";
  } else {
    renderLatexInto(display, result.latex, func.expr);
  }

  display.addEventListener("click", () => openKeyboardForEdit(func));

  let analysisBtn = null;
  if (
    featureEnabled("analysis") &&
    !result.system &&
    !result.error &&
    result.fn &&
    result.mode === "explicit" &&
    result.expressionAst
  ) {
    analysisBtn = document.createElement("button");
    analysisBtn.type = "button";
    analysisBtn.className = "icon-btn action-btn analysis-btn";
    analysisBtn.innerHTML = ICONS.analysis;
    analysisBtn.title = "函数分析";
    analysisBtn.setAttribute("aria-label", "函数分析");
    analysisBtn.addEventListener("click", () => openAnalysis(func));
  }

  const eyeBtn = document.createElement("button");
  eyeBtn.type = "button";
  eyeBtn.className = "icon-btn action-btn";
  eyeBtn.innerHTML = func.visible ? ICONS.eye : ICONS.eyeOff;
  eyeBtn.title = func.visible ? "隐藏图像" : "显示图像";
  eyeBtn.setAttribute("aria-label", eyeBtn.title);
  eyeBtn.addEventListener("click", () => {
    func.visible = !func.visible;
    li.classList.toggle("is-hidden", !func.visible);
    eyeBtn.innerHTML = func.visible ? ICONS.eye : ICONS.eyeOff;
    eyeBtn.title = func.visible ? "隐藏图像" : "显示图像";
    eyeBtn.setAttribute("aria-label", eyeBtn.title);
    syncPlot();
  });

  const editBtn = document.createElement("button");
  editBtn.type = "button";
  editBtn.className = "icon-btn action-btn";
  editBtn.innerHTML = ICONS.pencil;
  editBtn.title = "编辑方程";
  editBtn.setAttribute("aria-label", "编辑方程");
  editBtn.addEventListener("click", () => openKeyboardForEdit(func));

  const deleteBtn = document.createElement("button");
  deleteBtn.type = "button";
  deleteBtn.className = "icon-btn action-btn delete-btn";
  deleteBtn.innerHTML = ICONS.trash;
  deleteBtn.title = "删除图像";
  deleteBtn.setAttribute("aria-label", "删除图像");
  deleteBtn.addEventListener("click", () => {
    const position = state.functions.findIndex((item) => item.id === func.id);
    if (position === -1) return;
    state.functions.splice(position, 1);
    compiled.delete(func.id);
    refreshParameters();
    renderList();
    syncPlot();
  });

  row.append(
    colorInput,
    display,
    ...(analysisBtn ? [analysisBtn] : []),
    eyeBtn,
    editBtn,
    deleteBtn,
  );

  const errorElement = document.createElement("div");
  errorElement.className = "func-error";
  errorElement.hidden = !result.error;
  errorElement.setAttribute("role", "status");
  if (result.error) errorElement.textContent = result.error;

  const rangeEditor = result.system ? null : createRangeEditor(func, result);
  const boundsEditor =
    result.empty || !featureEnabled("display-bounds")
      ? null
      : createBoundsEditor(func);
  li.append(
    row,
    ...(rangeEditor ? [rangeEditor] : []),
    ...(boundsEditor ? [boundsEditor] : []),
    errorElement,
  );
  return li;
}

function renderList() {
  const scrollTop = elements.funcList.scrollTop;
  elements.funcList.replaceChildren();
  elements.funcCount.textContent = String(state.functions.length);

  if (state.functions.length === 0) {
    const empty = document.createElement("li");
    empty.className = "empty-state";

    const icon = document.createElement("div");
    icon.className = "empty-icon";
    icon.textContent = "ƒ";

    const title = document.createElement("p");
    title.textContent = "还没有图像";

    const hint = document.createElement("span");
    hint.textContent = "点击上方输入框或数学键盘开始绘制";

    const openButton = document.createElement("button");
    openButton.type = "button";
    openButton.className = "text-btn empty-action";
    openButton.textContent = "打开数学键盘";
    openButton.addEventListener("click", openKeyboardForNew);

    empty.append(icon, title, hint, openButton);
    elements.funcList.append(empty);
    elements.funcList.scrollTop = scrollTop;
    return;
  }

  state.functions.forEach((func, index) => {
    elements.funcList.append(createFunctionRow(func, index));
  });

  elements.funcList.scrollTop = scrollTop;
}

function addFunction(expr) {
  const trimmed = expr.trim();
  if (!trimmed) return false;
  const result = compileEquationSet(trimmed);
  if (!checkCompiledFeature(result)) return false;

  const func = {
    id: newId(),
    expr: trimmed,
    color: pickColor(),
    visible: true,
    bounds: defaultBounds(),
  };

  state.functions.push(func);
  compiled.set(func.id, result);
  refreshParameters();
  renderList();
  syncPlot();
  elements.funcList.scrollTop = elements.funcList.scrollHeight;
  return true;
}

function addFunctionFromInput() {
  const expr = elements.newExpr.value;
  if (!expr.trim()) {
    elements.newExpr.focus();
    return;
  }

  if (addFunction(expr)) {
    elements.newExpr.value = "";
  }
}

function openKeyboardForNew() {
  keyboard.open({
    value: elements.newExpr.value.trim(),
    title: "数学键盘",
    applyLabel: "添加图像",
    onSubmit: (expr) => {
      if (!addFunction(expr)) return false;
      elements.newExpr.value = "";
      return true;
    },
  });
}

/* -------------------------------- 事件绑定 ------------------------------- */

elements.addForm.addEventListener("submit", (event) => {
  event.preventDefault();
  addFunctionFromInput();
});

elements.keyboardTrigger.addEventListener("click", openKeyboardForNew);

elements.themeBtn.addEventListener("click", () => {
  applyTheme(theme === "dark" ? "light" : "dark");
});

elements.zoomIn.addEventListener("click", () => plot.zoomAtCenter(1 / 1.4));
elements.zoomOut.addEventListener("click", () => plot.zoomAtCenter(1.4));

elements.resetBtn.addEventListener("click", () => {
  plot.resetView();
});

function updateGridModeButton() {
  if (!elements.gridModeBtn) return;
  const polar = gridMode === "polar";
  elements.gridModeBtn.textContent = polar ? "网格：极坐标" : "网格：直角坐标";
  elements.gridModeBtn.title = polar
    ? "点击切换为平面直角坐标网格"
    : "点击切换为极坐标网格";
  elements.gridModeBtn.setAttribute(
    "aria-label",
    `切换网格类型（当前：${polar ? "极坐标网格" : "直角坐标网格"}）`,
  );
  elements.gridModeBtn.classList.toggle("is-active", polar);
}

if (elements.gridModeBtn && featureEnabled("polar-grid")) {
  elements.gridModeBtn.addEventListener("click", () => {
    gridMode = gridMode === "polar" ? "cartesian" : "polar";
    plot.setGridMode(gridMode);
    updateGridModeButton();
  });
  updateGridModeButton();
} else if (elements.gridModeBtn) {
  elements.gridModeBtn.hidden = true;
  elements.gridModeBtn.style.display = "none";
  gridMode = "cartesian";
  plot.setGridMode("cartesian");
}

elements.helpBtn.addEventListener("click", () => {
  elements.helpDialog.showModal();
});

elements.helpDialog.addEventListener("click", (event) => {
  if (event.target === elements.helpDialog) {
    elements.helpDialog.close();
  }
});

elements.analysisDialog.addEventListener("click", (event) => {
  if (event.target === elements.analysisDialog) {
    elements.analysisDialog.close();
  }
});

/* --------------------------------- 启动 --------------------------------- */

applyTheme(theme, false);
bindThemeStorage(applyTheme);
renderList();
setReadout(null);

if (window.matchMedia?.("(pointer: coarse)").matches) {
  elements.plotHint.textContent = "双指缩放 · 拖拽平移";
}

setTimeout(hideHint, 8000);
