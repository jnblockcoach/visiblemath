import { compileEquationSet } from "./math.js";
import { Plot3D } from "./plot.js";
import { createKeyboard } from "./keyboard.js";
import { renderLatexInto } from "../shared/latex.js";
import { bindThemeStorage, updateThemeColor } from "../shared/theme.js";
import {
  isPluginEnabled,
  pluginPreferenceKey,
} from "../shared/plugin-settings.js";
import {
  isGreekSymbol,
  isParameterSymbol,
  symbolName,
} from "./symbols.js";

const LEGACY_STORAGE_KEYS = ["functiondraw:v1", "visiblemath:3d:v1"];

for (const key of LEGACY_STORAGE_KEYS) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}
const DEFAULT_RANGE = Object.freeze({
  xMin: -6,
  xMax: 6,
  yMin: -6,
  yMax: 6,
  zMin: -6,
  zMax: 6,
});
const RANGE_PRESETS = [6, 10, 20];
const GRID_MODES = new Set(["cartesian", "cylindrical", "spherical"]);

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
  coordSystemSelect: document.getElementById("coordSystemSelect"),
  gridModeSelect: document.getElementById("gridModeSelect"),
  rangePresetSelect: document.getElementById("rangePresetSelect"),
  zoomIn: document.getElementById("zoomIn"),
  zoomOut: document.getElementById("zoomOut"),
  canvas: document.getElementById("plot3d"),
  plotHint: document.getElementById("plotHint"),
  rangeNote: document.getElementById("rangeNote"),
  rangeBtn: document.getElementById("rangeBtn"),
  rangeDialog: document.getElementById("rangeDialog"),
  rangeForm: document.getElementById("rangeForm"),
  rangeError: document.getElementById("rangeError"),
  rangeXMin: document.getElementById("rangeXMin"),
  rangeXMax: document.getElementById("rangeXMax"),
  rangeYMin: document.getElementById("rangeYMin"),
  rangeYMax: document.getElementById("rangeYMax"),
  rangeZMin: document.getElementById("rangeZMin"),
  rangeZMax: document.getElementById("rangeZMax"),
  rangeDefault: document.getElementById("rangeDefault"),
  rangeCancel: document.getElementById("rangeCancel"),
  paramPanel: document.getElementById("paramPanel"),
  paramCount: document.getElementById("paramCount"),
  paramList: document.getElementById("paramList"),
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
let keyboardCoordinateSystem = "cartesian";

const COORD_LABELS = {
  cartesian: "直角坐标",
  cylindrical: "柱坐标",
  spherical: "球坐标",
};
const COORD_SHORT = {
  cartesian: "直",
  cylindrical: "柱",
  spherical: "球",
};
const COORD_ORDER = ["cartesian", "cylindrical", "spherical"];
const FEATURE_SOURCE = "3d";
const COORD_FEATURE_IDS = {
  cartesian: "coord-cartesian",
  cylindrical: "coord-cylindrical",
  spherical: "coord-spherical",
};
const GRID_FEATURE_IDS = {
  cartesian: "grid-cartesian",
  cylindrical: "grid-cylindrical",
  spherical: "grid-spherical",
};
const FEATURE_LABELS = {
  surface: "显式曲面",
  implicit: "隐式曲面",
  system: "方程组",
  "coord-cartesian": "直角坐标",
  "coord-cylindrical": "柱坐标",
  "coord-spherical": "球坐标",
  "grid-cartesian": "直角坐标网格",
  "grid-cylindrical": "柱坐标网格",
  "grid-spherical": "球坐标 / 极坐标网格",
  parameters: "参数滑动条",
  "display-bounds": "显示区间",
  "display-range": "显示范围",
};
let featureHintTimer = null;

function featureEnabled(id) {
  return isPluginEnabled(pluginPreferenceKey(FEATURE_SOURCE, id), true);
}

function enabledCoordinateSystems() {
  return COORD_ORDER.filter((system) =>
    featureEnabled(COORD_FEATURE_IDS[system]),
  );
}

function featureIdForResult(result) {
  if (!result || result.empty || result.error) return null;
  if (result.system) return "system";
  if (result.mode === "implicit") return "implicit";
  if (result.mode === "surface") return "surface";
  return null;
}

function showFeatureNotice(message) {
  elements.plotHint.textContent = message;
  elements.plotHint.classList.remove("is-hidden");
  hintHidden = false;
  clearTimeout(featureHintTimer);
  featureHintTimer = setTimeout(() => hideHint(), 2600);
}

function validateFunctionExpression(expr, coordinateSystem) {
  if (!featureEnabled(COORD_FEATURE_IDS[coordinateSystem])) {
    showFeatureNotice(
      `插件「${COORD_LABELS[coordinateSystem] || coordinateSystem}」已停用`,
    );
    return null;
  }
  const result = compileEquationSet(expr, { coordinateSystem });
  const id = featureIdForResult(result);
  if (id && !featureEnabled(id)) {
    showFeatureNotice(`插件「${FEATURE_LABELS[id]}」已停用`);
    return null;
  }
  return result;
}

function setOptionVisible(option, visible) {
  option.hidden = !visible;
  option.disabled = !visible;
  option.style.display = visible ? "" : "none";
}

function applyFeatureControls() {
  const coordinates = enabledCoordinateSystems();
  if (elements.coordSystemSelect) {
    for (const option of elements.coordSystemSelect.options) {
      setOptionVisible(
        option,
        featureEnabled(COORD_FEATURE_IDS[option.value]),
      );
    }
    const row = elements.coordSystemSelect.closest(".add-coord-row");
    if (coordinates.length === 0) {
      elements.coordSystemSelect.disabled = true;
      if (row) row.style.display = "none";
    } else if (!coordinates.includes(elements.coordSystemSelect.value)) {
      elements.coordSystemSelect.value = coordinates[0];
    }
  }

  const grids = COORD_ORDER.filter((mode) =>
    featureEnabled(GRID_FEATURE_IDS[mode]),
  );
  if (elements.gridModeSelect) {
    for (const option of elements.gridModeSelect.options) {
      setOptionVisible(
        option,
        featureEnabled(GRID_FEATURE_IDS[option.value]),
      );
    }
    const row = elements.gridModeSelect.closest(".add-coord-row");
    if (grids.length === 0) {
      elements.gridModeSelect.disabled = true;
      if (row) row.style.display = "none";
      plot.setGridMode("none");
    } else {
      const preferred = grids.includes(elements.gridModeSelect.value)
        ? elements.gridModeSelect.value
        : grids[0];
      elements.gridModeSelect.value = preferred;
      plot.setGridMode(preferred);
    }
  }

  if (!featureEnabled("display-range")) {
    if (elements.rangePresetSelect) {
      const row = elements.rangePresetSelect.closest(".add-coord-row");
      if (row) row.style.display = "none";
    }
    if (elements.rangeBtn) {
      elements.rangeBtn.hidden = true;
      elements.rangeBtn.style.display = "none";
    }
  }
}

function defaultBounds() {
  return {
    xMin: null,
    xMax: null,
    yMin: null,
    yMax: null,
    zMin: null,
    zMax: null,
  };
}

function normalizeBounds(bounds) {
  if (!bounds) return null;
  const result = {};
  let hasBound = false;
  for (const key of ["xMin", "xMax", "yMin", "yMax", "zMin", "zMax"]) {
    const value = bounds[key];
    if (value === null || value === undefined || value === "") {
      result[key] = null;
      continue;
    }
    const number = Number(value);
    if (!Number.isFinite(number)) return null;
    result[key] = number;
    hasBound = true;
  }
  for (const axis of ["x", "y", "z"]) {
    const min = result[`${axis}Min`];
    const max = result[`${axis}Max`];
    if (min !== null && max !== null && min >= max) return null;
  }
  return hasBound ? result : null;
}

function currentCoordinateSystem() {
  const value = elements.coordSystemSelect?.value;
  return COORD_LABELS[value] ? value : "cartesian";
}

function compileForFunction(func) {
  const coordinateSystem = COORD_LABELS[func.coordinateSystem]
    ? func.coordinateSystem
    : "cartesian";
  return compileEquationSet(func.expr, { coordinateSystem });
}

const parameterValues = Object.create(null);
let activeParameterSymbols = [];
let parameterSignature = null;

function compileAll() {
  compiled.clear();
  for (const func of state.functions) {
    compiled.set(func.id, compileForFunction(func));
  }
}

function functionSignature(result, func) {
  const parts = (result.parameters || []).map(
    (symbol) => `${symbol}\u0001${parameterValues[symbol] ?? ""}`,
  );
  const bounds = normalizeBounds(func.bounds);
  const boundsKey = bounds
    ? `bounds:${bounds.xMin},${bounds.xMax},${bounds.yMin},${bounds.yMax},${bounds.zMin},${bounds.zMax}`
    : "bounds:all";
  return `${result.mode}\u0002${result.source}\u0002${
    func.coordinateSystem || "cartesian"
  }\u0002${boundsKey}\u0002${parts.join("\u0003")}`;
}

function syncPlot() {
  const functions = [];
  for (const func of state.functions) {
    const result = compiled.get(func.id) || compileForFunction(func);
    const bounds = normalizeBounds(func.bounds);
    const coordinateSystem = COORD_LABELS[func.coordinateSystem]
      ? func.coordinateSystem
      : "cartesian";
    const pushResult = (partResult, id) => {
      functions.push({
        id,
        color: func.color,
        visible: func.visible,
        mode: partResult.mode === "implicit" ? "implicit" : "surface",
        fn: partResult.fn
          ? (x, y, z) => partResult.fn(x, y, z, parameterValues)
          : null,
        signature: partResult.fn
          ? functionSignature(partResult, func)
          : partResult.source,
        bounds,
        coordinateSystem,
      });
    };
    if (result.system) {
      if (result.error) continue;
      const residuals = (result.parts || [])
        .map((part) => part.residual)
        .filter((residual) => typeof residual === "function");
      if (residuals.length < 2) continue;
      functions.push({
        id: func.id,
        color: func.color,
        visible: func.visible,
        mode: "system",
        fn: null,
        residuals: residuals.map(
          (residual) => (x, y, z) => residual(x, y, z, parameterValues),
        ),
        signature: functionSignature(result, func),
        bounds,
        coordinateSystem,
      });
      continue;
    }
    pushResult(result, func.id);
  }
  plot.setFunctions(functions);
}

/* -------------------------------- 绘图区 -------------------------------- */

const plot = new Plot3D(elements.canvas, {
  onViewChange: () => {
    hideHint();
  },
});

applyFeatureControls();
compileAll();
refreshParameters();
syncPlot();
updateRangeNote(plot.getRange?.() || DEFAULT_RANGE);

/* -------------------------------- 显示范围 ------------------------------- */

const RANGE_FIELDS = [
  ["xMin", "x 最小值"],
  ["xMax", "x 最大值"],
  ["yMin", "y 最小值"],
  ["yMax", "y 最大值"],
  ["zMin", "z 最小值"],
  ["zMax", "z 最大值"],
];

function formatRangeNumber(value) {
  if (!Number.isFinite(value)) return "0";
  return String(Number(value.toPrecision(10)));
}

function symmetricRange(limit) {
  return {
    xMin: -limit,
    xMax: limit,
    yMin: -limit,
    yMax: limit,
    zMin: -limit,
    zMax: limit,
  };
}

function rangePresetValue(range) {
  const preset = RANGE_PRESETS.find((limit) =>
    ["xMin", "xMax", "yMin", "yMax", "zMin", "zMax"].every((key) => {
      const expected =
        key.endsWith("Min") ? -limit : limit;
      return Math.abs(range[key] - expected) < 1e-9;
    }),
  );
  return preset ? String(preset) : "custom";
}

function syncRangePresetSelect(range) {
  if (!elements.rangePresetSelect) return;
  elements.rangePresetSelect.value = rangePresetValue(range);
}

function updateRangeNote(range) {
  elements.rangeNote.textContent =
    `x ∈ [${formatRangeNumber(range.xMin)}, ${formatRangeNumber(range.xMax)}] · ` +
    `y ∈ [${formatRangeNumber(range.yMin)}, ${formatRangeNumber(range.yMax)}] · ` +
    `z ∈ [${formatRangeNumber(range.zMin)}, ${formatRangeNumber(range.zMax)}]`;
  syncRangePresetSelect(range);
}

function fillRangeFields(range) {
  for (const [key] of RANGE_FIELDS) {
    const input = elements[`range${key[0].toUpperCase()}${key.slice(1)}`];
    if (input) input.value = formatRangeNumber(range[key]);
  }
}

function readRangeFields() {
  const range = {};
  for (const [key, label] of RANGE_FIELDS) {
    const input = elements[`range${key[0].toUpperCase()}${key.slice(1)}`];
    const raw = String(input?.value ?? "").trim();
    const value = raw === "" ? NaN : Number(raw);
    if (!Number.isFinite(value)) {
      return { error: `${label}需要是数值` };
    }
    range[key] = value;
  }
  for (const axis of ["x", "y", "z"]) {
    if (range[`${axis}Min`] >= range[`${axis}Max`]) {
      return {
        error: `${axis} 的最小值必须小于最大值`,
      };
    }
  }
  return { range };
}

function openRangeDialog() {
  fillRangeFields(plot.getRange?.() || DEFAULT_RANGE);
  elements.rangeError.hidden = true;
  elements.rangeError.textContent = "";
  elements.rangeDialog.showModal();
  requestAnimationFrame(() => {
    elements.rangeXMin.focus({ preventScroll: true });
  });
}

function closeRangeDialog() {
  if (elements.rangeDialog.open) elements.rangeDialog.close();
}

function applyRangeFields() {
  const result = readRangeFields();
  if (result.error) {
    elements.rangeError.textContent = result.error;
    elements.rangeError.hidden = false;
    return;
  }
  applyRange(result.range);
  closeRangeDialog();
}

function applyRange(range) {
  const next = plot.setRange(range, { fit: true });
  updateRangeNote(next);
  return next;
}

function applyRangePreset(value) {
  if (value === "custom") {
    openRangeDialog();
    return;
  }
  const limit = Number(value);
  if (!Number.isFinite(limit) || limit <= 0) return;
  applyRange(symmetricRange(limit));
}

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
  plot.setTheme(theme);
}

/* -------------------------------- 视图提示 ------------------------------- */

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
  syncPlot();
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
  keyboardCoordinateSystem = COORD_LABELS[func.coordinateSystem]
    ? func.coordinateSystem
    : "cartesian";
  keyboard.open({
    value: func.expr,
    title: `编辑方程（${COORD_LABELS[keyboardCoordinateSystem]}）`,
    applyLabel: "保存",
    onSubmit: (expr) => {
      const nextResult = validateFunctionExpression(
        expr,
        keyboardCoordinateSystem,
      );
      if (!nextResult) return false;
      func.expr = expr;
      compiled.set(func.id, nextResult);
      refreshParameters();
      renderList();
      syncPlot();
      return true;
    },
  });
}

function createBoundsEditor(func) {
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
  const keys = ["xMin", "xMax", "yMin", "yMax", "zMin", "zMax"];
  const syncFields = () => {
    for (const key of keys) {
      inputs[key].value = formatBound(func.bounds?.[key]);
    }
  };
  const commit = () => {
    const next = defaultBounds();
    for (const key of keys) {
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
    if (!normalizeBounds(next)) {
      const hasAny = keys.some((key) => next[key] !== null);
      if (hasAny) {
        syncFields();
        return;
      }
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
    input.title = "限定曲面的显示区间，留空表示不限制";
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
    label.textContent = `${axis} ∈`;
    const open = document.createElement("span");
    open.className = "func-range-bracket";
    open.textContent = "[";
    const comma = document.createElement("span");
    comma.className = "func-range-dash";
    comma.textContent = ",";
    const close = document.createElement("span");
    close.className = "func-range-bracket";
    close.textContent = "]";
    row.append(
      label,
      open,
      makeInput(minKey, `${axis} 最小值（留空不限）`),
      comma,
      makeInput(maxKey, `${axis} 最大值（留空不限）`),
      close,
    );
    return row;
  };
  wrapper.append(
    makeRow("x", "xMin", "xMax"),
    makeRow("y", "yMin", "yMax"),
    makeRow("z", "zMin", "zMax"),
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

  const result = compiled.get(func.id) || compileForFunction(func);
  const coordSystem = COORD_LABELS[func.coordinateSystem]
    ? func.coordinateSystem
    : "cartesian";

  const display = document.createElement("button");
  display.type = "button";
  display.className = "equation-display";
  display.title = `点击编辑方程（${COORD_LABELS[coordSystem]}）`;
  display.setAttribute(
    "aria-label",
    `编辑图像 ${index + 1}（${COORD_LABELS[coordSystem]}）：${func.expr || "空表达式"}`,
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

  const coordBtn = document.createElement("button");
  coordBtn.type = "button";
  coordBtn.className = "coord-btn";
  coordBtn.textContent = COORD_SHORT[coordSystem];
  coordBtn.title = `坐标系：${COORD_LABELS[coordSystem]}（点击切换）`;
  coordBtn.setAttribute("aria-label", coordBtn.title);
  coordBtn.addEventListener("click", () => {
    const enabled = enabledCoordinateSystems();
    if (enabled.length < 2) return;
    let index = COORD_ORDER.indexOf(coordSystem);
    do {
      index = (index + 1) % COORD_ORDER.length;
    } while (!enabled.includes(COORD_ORDER[index]));
    func.coordinateSystem = COORD_ORDER[index];
    compiled.set(func.id, compileForFunction(func));
    refreshParameters();
    renderList();
    syncPlot();
  });

  row.append(colorInput, display, coordBtn, eyeBtn, editBtn, deleteBtn);

  const errorElement = document.createElement("div");
  errorElement.className = "func-error";
  errorElement.hidden = !result.error;
  errorElement.setAttribute("role", "status");
  if (result.error) errorElement.textContent = result.error;

  const boundsEditor =
    result.empty || !featureEnabled("display-bounds")
      ? null
      : createBoundsEditor(func);
  li.append(
    row,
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
    icon.textContent = "z";

    const title = document.createElement("p");
    title.textContent = "还没有 3D 图像";

    const hint = document.createElement("span");
    hint.append("点击键盘开始输入，或试试 ");
    const code = document.createElement("code");
    code.textContent = "z = sin(x)cos(y)";
    hint.append(code);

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
  const coordinateSystem = currentCoordinateSystem();
  const result = validateFunctionExpression(trimmed, coordinateSystem);
  if (!result) return false;

  const func = {
    id: newId(),
    expr: trimmed,
    color: pickColor(),
    visible: true,
    coordinateSystem,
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
  keyboardCoordinateSystem = currentCoordinateSystem();
  keyboard.open({
    value: elements.newExpr.value.trim(),
    title: `数学键盘（${COORD_LABELS[keyboardCoordinateSystem]}）`,
    applyLabel: "添加图像",
    onSubmit: (expr) => {
      if (!addFunction(expr)) return false;
      elements.newExpr.value = "";
      return true;
    },
  });
}

const keyboard = createKeyboard({
  coordinateSystem: () => keyboardCoordinateSystem,
});

/* -------------------------------- 事件绑定 ------------------------------- */

elements.addForm.addEventListener("submit", (event) => {
  event.preventDefault();
  addFunctionFromInput();
});

elements.keyboardTrigger.addEventListener("click", openKeyboardForNew);

const COORD_PLACEHOLDERS = {
  cartesian: "z = sin(x)cos(y)",
  cylindrical: "z = ρ^2 或 ρ = 2",
  spherical: "r = 2 或 r = 1 + cos(θ)",
};
function syncCoordinatePlaceholder() {
  if (!elements.newExpr) return;
  const coordinateSystem = currentCoordinateSystem();
  elements.newExpr.placeholder =
    COORD_PLACEHOLDERS[coordinateSystem] || COORD_PLACEHOLDERS.cartesian;
}
if (elements.coordSystemSelect) {
  elements.coordSystemSelect.addEventListener("change", () => {
    syncCoordinatePlaceholder();
    if (elements.gridModeSelect) {
      const mode = currentCoordinateSystem();
      if (
        GRID_MODES.has(mode) &&
        featureEnabled(GRID_FEATURE_IDS[mode])
      ) {
        elements.gridModeSelect.value = mode;
        plot.setGridMode(mode);
      }
    }
  });
}
syncCoordinatePlaceholder();

if (elements.gridModeSelect) {
  elements.gridModeSelect.addEventListener("change", () => {
    const mode = elements.gridModeSelect.value;
    if (GRID_MODES.has(mode) && featureEnabled(GRID_FEATURE_IDS[mode])) {
      plot.setGridMode(mode);
    }
  });
}

if (elements.rangePresetSelect) {
  elements.rangePresetSelect.addEventListener("change", () => {
    applyRangePreset(elements.rangePresetSelect.value);
  });
}

elements.themeBtn.addEventListener("click", () => {
  applyTheme(theme === "dark" ? "light" : "dark");
});

elements.zoomIn.addEventListener("click", () => plot.zoomAtCenter(1 / 1.35));
elements.zoomOut.addEventListener("click", () => plot.zoomAtCenter(1.35));

elements.resetBtn.addEventListener("click", () => {
  plot.resetView();
});

elements.rangeBtn.addEventListener("click", openRangeDialog);
elements.rangeForm.addEventListener("submit", (event) => {
  event.preventDefault();
  applyRangeFields();
});
elements.rangeDefault.addEventListener("click", () => {
  fillRangeFields(DEFAULT_RANGE);
  elements.rangeError.hidden = true;
  elements.rangeError.textContent = "";
});
elements.rangeCancel.addEventListener("click", closeRangeDialog);
elements.rangeDialog.addEventListener("close", () => {
  syncRangePresetSelect(plot.getRange?.() || DEFAULT_RANGE);
});
elements.rangeDialog.addEventListener("click", (event) => {
  if (event.target === elements.rangeDialog) closeRangeDialog();
});

elements.helpBtn.addEventListener("click", () => {
  elements.helpDialog.showModal();
});

elements.helpDialog.addEventListener("click", (event) => {
  if (event.target === elements.helpDialog) {
    elements.helpDialog.close();
  }
});

/* --------------------------------- 启动 --------------------------------- */

applyTheme(theme, false);
bindThemeStorage(applyTheme);
renderList();

if (window.matchMedia?.("(pointer: coarse)").matches) {
  elements.plotHint.textContent = "单指旋转 · 双指缩放 · 双指平移";
}

setTimeout(hideHint, 8000);
