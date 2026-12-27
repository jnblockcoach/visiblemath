import { bindThemeStorage, updateThemeColor } from "../shared/theme.js";
import {
  Scene,
  measurementDisplay,
  objectDetail,
  objectLabel,
  objectTypeLabel,
  shapeOf,
} from "./model.js";
import {
  constraintError,
  constraintLabel,
  constraintsForObject,
  isMovablePoint,
  maxConstraintError,
  solveConstraints,
} from "./constraints.js";
import {
  angleAt,
  clamp,
  dist,
  formatNumber,
  intersectShapes,
  projectPointOnLine,
  circumcircle,
  transformKeepsCircles,
  transformModeLabel,
} from "./geometry.js";
import { GeometryRenderer } from "./render.js";
import {
  GeometryPluginRegistry,
  loadPluginManifest,
} from "./plugins.js";
import {
  PLUGIN_SOURCES,
  isPluginEnabled,
  pluginPreferenceKey,
} from "../shared/plugin-settings.js";

const ICONS = {
  eye: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.75"/></svg>`,
  eyeOff: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m3 3 18 18"/><path d="M10.6 6.1A10.4 10.4 0 0 1 12 6c6 0 9.5 6 9.5 6a18 18 0 0 1-3.2 3.9"/><path d="M6.2 7.5C3.9 9.2 2.5 12 2.5 12S6 18 12 18c1.4 0 2.7-.3 3.8-.8"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>`,
  lock: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>`,
  unlock: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 7.4-2"/></svg>`,
  trash: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6.5 7l.8 12.5h9.4L17.5 7"/><path d="M9.5 7V4.5h5V7"/></svg>`,
  undo: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 7 4 12l5 5"/><path d="M4 12h9a5 5 0 0 1 5 5v1"/></svg>`,
  redo: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m15 7 5 5-5 5"/><path d="M20 12h-9a5 5 0 0 0-5 5v1"/></svg>`,
  snap: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4v6a6 6 0 0 0 12 0V4"/><path d="M6 4h4M14 4h4M6 8h4M14 8h4"/><path d="M12 16v4"/></svg>`,
  save: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h12l2 2v14H5z"/><path d="M8 4v6h8V4M8 20v-6h8v6"/></svg>`,
  load: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h6l2 2h8v10H4z"/><path d="M12 12v5M9.5 14.5 12 12l2.5 2.5"/></svg>`,
  image: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m5 18 5.5-6 3.5 4 2.5-2.5L21 18"/></svg>`,
  fit: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>`,
  help: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9.7 9a2.4 2.4 0 1 1 3.4 2.2c-.8.4-1.1.9-1.1 1.8v.2"/><path d="M12 16.5h.01"/></svg>`,
  moon: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.3 15.4A8.6 8.6 0 0 1 8.6 3.7a8.6 8.6 0 1 0 11.7 11.7Z"/></svg>`,
  sun: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`,
};

const elements = {
  themeBtn: document.getElementById("themeBtn"),
  canvas: document.getElementById("geoCanvas"),
  objectList: document.getElementById("objectList"),
  objectCount: document.getElementById("objectCount"),
  propertyPanel: document.getElementById("propertyPanel"),
  toolTabs: document.getElementById("toolTabs"),
  toolRow: document.getElementById("toolRow"),
  toolHint: document.getElementById("toolHint"),
  constraintNotice: document.getElementById("constraintNotice"),
  toast: document.getElementById("toast"),
  undoBtn: document.getElementById("undoBtn"),
  redoBtn: document.getElementById("redoBtn"),
  snapBtn: document.getElementById("snapBtn"),
  fitBtn: document.getElementById("fitBtn"),
  saveBtn: document.getElementById("saveBtn"),
  loadBtn: document.getElementById("loadBtn"),
  exportBtn: document.getElementById("exportBtn"),
  helpBtn: document.getElementById("helpBtn"),
  resetBtn: document.getElementById("resetBtn"),
  zoomIn: document.getElementById("zoomIn"),
  zoomOut: document.getElementById("zoomOut"),
  helpDialog: document.getElementById("helpDialog"),
  valueDialog: document.getElementById("valueDialog"),
  valueTitle: document.getElementById("valueTitle"),
  valueFields: document.getElementById("valueFields"),
  valueForm: document.getElementById("valueForm"),
  valueCancel: document.getElementById("valueCancel"),
  loadFile: document.getElementById("loadFile"),
};

const scene = new Scene();
const renderer = new GeometryRenderer(elements.canvas, scene);

let theme =
  document.documentElement.dataset.theme === "dark" ? "dark" : "light";
let activeGroup = "draw";
let activeTool = "select";
let selection = new Set();
let toolState = { points: [], objects: [] };
let hoverId = null;
let lastPointer = null;
let spacePressed = false;
let dragState = null;
let panState = null;
let pinchState = null;
let marqueeState = null;
let clickCandidate = null;
let propertySnapshot = null;
let valueResolver = null;
let panelFrame = null;
let toastTimer = null;
const undoStack = [];
const redoStack = [];
const pointers = new Map();

const BASE_TOOL_GROUPS = [
  {
    id: "draw",
    label: "绘图",
    tools: [
      {
        id: "select",
        label: "选择",
        hint: "点击选择；拖动自由点；Shift 多选；空白处拖拽框选",
      },
      { id: "hand", label: "移动视图", hint: "拖拽平移视图，滚轮缩放" },
      {
        id: "point",
        label: "点",
        hint: "点击空白创建自由点；点击线段、直线、射线或圆创建依附点",
      },
      { id: "segment", label: "线段", hint: "依次点击两个端点" },
      { id: "line", label: "直线", hint: "依次点击直线经过的两个点" },
      { id: "ray", label: "射线", hint: "先点击起点，再点击射线经过的点" },
      { id: "circle", label: "圆", hint: "先点击圆心，再点击圆上一点" },
      {
        id: "polygon",
        label: "多边形",
        hint: "依次点击顶点；点击起点、双击或按 Enter 完成",
      },
      {
        id: "angle",
        label: "角",
        hint: "依次点击始边点、顶点、终边点",
      },
    ],
  },
  {
    id: "construct",
    label: "构造",
    tools: [
      {
        id: "midpoint",
        label: "中点",
        hint: "点击线段直接取中点；或依次点击两个点",
      },
      {
        id: "intersection",
        label: "交点",
        hint: "依次选择两个对象，创建全部交点",
      },
      {
        id: "perpendicular",
        label: "垂线",
        hint: "选择一条线和一个点（顺序任意），创建过该点的垂线",
      },
      {
        id: "parallel",
        label: "平行线",
        hint: "选择一条线和一个点（顺序任意），创建过该点的平行线",
      },
      {
        id: "foot",
        label: "垂足",
        hint: "选择一个点和一个线对象，创建点到直线的垂足",
      },
      {
        id: "circle3",
        label: "三点圆",
        hint: "依次点击三个点，创建过三点的圆",
      },
      {
        id: "centroid",
        label: "重心",
        hint: "依次点击三角形的三个顶点",
      },
      {
        id: "circumcenter",
        label: "外心",
        hint: "依次点击三角形的三个顶点",
      },
      {
        id: "incenter",
        label: "内心",
        hint: "依次点击三角形的三个顶点",
      },
      {
        id: "orthocenter",
        label: "垂心",
        hint: "依次点击三角形的三个顶点",
      },
      {
        id: "excenter",
        label: "旁心",
        hint: "依次点击三角形三个顶点，创建三个旁心",
      },
      {
        id: "regular",
        label: "正多边形",
        hint: "点击中心点和第一个顶点，然后输入边数",
      },
      {
        id: "bisector",
        label: "角平分线",
        hint: "点击一个角对象，创建其角平分线",
      },
    ],
  },
  {
    id: "transform",
    label: "变换",
    tools: [
      {
        id: "translate",
        label: "平移",
        hint: "先选择要变换的对象，再依次点击平移向量起点和终点",
      },
      {
        id: "rotate",
        label: "旋转",
        hint: "先选择对象，再点击旋转中心，输入旋转角",
      },
      {
        id: "reflect",
        label: "轴对称",
        hint: "先选择对象，再点击对称轴（直线、线段或射线）",
      },
      {
        id: "homothety",
        label: "位似",
        hint: "先选择对象，再点击位似中心，输入位似比",
      },
      {
        id: "similarity",
        label: "相似",
        hint: "先选择对象，点击中心，输入相似比和旋转角",
      },
      {
        id: "shear",
        label: "错切",
        hint: "先选择对象，点击错切方向轴，输入错切比例",
      },
      {
        id: "invert",
        label: "反演",
        hint: "先选择点对象，再点击反演圆（目前仅支持点）",
      },
    ],
  },
  {
    id: "measure",
    label: "度量",
    tools: [
      {
        id: "measure-distance",
        label: "距离 / 长度",
        hint: "点击线段测量长度；或依次点击两个点测量距离",
      },
      {
        id: "measure-angle",
        label: "角度",
        hint: "点击角对象；或依次点击三个点测量角度",
      },
      {
        id: "measure-area",
        label: "面积",
        hint: "点击多边形或圆测量面积",
      },
      {
        id: "measure-radius",
        label: "半径",
        hint: "点击圆测量半径",
      },
      {
        id: "measure-ratio",
        label: "比值",
        hint: "依次点击两个线段，测量长度比",
      },
    ],
  },
  {
    id: "constraint",
    label: "约束",
    tools: [
      {
        id: "constraint-fixed",
        label: "固定长度",
        hint: "选择一个线段，或选择两个点，然后输入固定长度",
        action: () => addConstraintFromSelection("fixed-length"),
      },
      {
        id: "constraint-equal",
        label: "等长",
        hint: "选择两个线段，使它们的长度保持相等",
        action: () => addConstraintFromSelection("equal-length"),
      },
      {
        id: "constraint-parallel",
        label: "平行约束",
        hint: "选择两个线对象，使它们保持平行",
        action: () => addConstraintFromSelection("parallel"),
      },
      {
        id: "constraint-perpendicular",
        label: "垂直约束",
        hint: "选择两个线对象，使它们保持垂直",
        action: () => addConstraintFromSelection("perpendicular"),
      },
    ],
  },
];

let TOOL_GROUPS = [];
const TOOL_MAP = new Map();
const pluginRegistry = new GeometryPluginRegistry();
const pluginCatalogWarnings = [];
let bootstrapped = false;

/* ------------------------------- 基础工具 ------------------------------- */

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

function downloadFile(filename, content, mime = "application/json") {
  const blob =
    content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function showToast(message, tone = "info") {
  if (!elements.toast) return;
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
  renderer.requestRender();
}

function makeSnapshot() {
  return {
    scene: scene.serialize(),
    selection: [...selection],
  };
}

function pushUndo(snapshot) {
  undoStack.push(snapshot);
  if (undoStack.length > 80) undoStack.shift();
  redoStack.length = 0;
  updateHistoryButtons();
}

function restoreSnapshot(snapshot) {
  resetToolState();
  scene.load(snapshot.scene);
  selection = new Set(
    (snapshot.selection || []).filter((id) => scene.get(id)),
  );
  if (selection.size === 0 && scene.objects.length > 0) {
    // 保持空选择，不自动选中对象。
  }
  renderer.setSelection(selection);
  refreshAll();
}

function undo() {
  commitPropertyEdit();
  if (undoStack.length === 0) return;
  const current = makeSnapshot();
  const previous = undoStack.pop();
  redoStack.push(current);
  restoreSnapshot(previous);
  updateHistoryButtons();
}

function redo() {
  commitPropertyEdit();
  if (redoStack.length === 0) return;
  const current = makeSnapshot();
  const next = redoStack.pop();
  undoStack.push(current);
  restoreSnapshot(next);
  updateHistoryButtons();
}

function updateHistoryButtons() {
  elements.undoBtn.disabled = undoStack.length === 0;
  elements.redoBtn.disabled = redoStack.length === 0;
}

function withHistory(mutator, after = {}) {
  commitPropertyEdit();
  const before = makeSnapshot();
  const result = mutator();
  scene.recompute();
  if (after.selection) {
    selection = new Set(
      [...after.selection].filter((id) => scene.get(id)),
    );
  }
  pushUndo(before);
  refreshAll();
  return result;
}

function beginPropertyEdit() {
  if (!propertySnapshot) propertySnapshot = makeSnapshot();
}

function commitPropertyEdit() {
  if (!propertySnapshot) return;
  pushUndo(propertySnapshot);
  propertySnapshot = null;
  refreshAll();
}

function schedulePanels() {
  if (panelFrame !== null) return;
  panelFrame = requestAnimationFrame(() => {
    panelFrame = null;
    renderObjectList();
    updateConstraintNotice();
    updateToolHint();
  });
}

/* --------------------------------- 工具栏 -------------------------------- */

function buildToolbar() {
  elements.toolTabs.replaceChildren();
  for (const group of TOOL_GROUPS) {
    const button = makeElement("button", {
      type: "button",
      className: "geo-tool-tab",
      textContent: group.label,
      role: "tab",
      "aria-selected": String(group.id === activeGroup),
    });
    button.addEventListener("click", () => {
      activeGroup = group.id;
      buildToolbar();
    });
    elements.toolTabs.append(button);
  }

  elements.toolRow.replaceChildren();
  const group = TOOL_GROUPS.find((item) => item.id === activeGroup);
  if (!group) return;
  for (const tool of group.tools) {
    const button = makeElement("button", {
      type: "button",
      className: "geo-tool-btn",
      textContent: tool.label,
      title: tool.hint,
      "aria-pressed": String(tool.id === activeTool),
    });
    if (tool.id === activeTool) {
      button.classList.add("is-active");
    }
    button.addEventListener("click", () => {
      if (tool.action) {
        tool.action();
        return;
      }
      setTool(tool.id);
    });
    elements.toolRow.append(button);
  }

  for (const button of elements.toolTabs.children) {
    button.classList.toggle(
      "is-active",
      button.textContent ===
        TOOL_GROUPS.find((item) => item.id === activeGroup)?.label,
    );
  }
}

function setTool(id) {
  const tool = TOOL_MAP.get(id);
  if (!tool || tool.action) return;
  commitPropertyEdit();
  activeGroup = tool.group;
  activeTool = id;
  resetToolState();
  renderer.setPreview(null);
  updateCursor();
  updateToolHint();
  buildToolbar();
}

function resetToolState() {
  toolState = { points: [], objects: [] };
  clickCandidate = null;
  renderer.setPreview(null);
  updateToolHint();
}

function updateToolHint() {
  const tool = TOOL_MAP.get(activeTool);
  let text =
    tool?.hint ||
    (TOOL_GROUPS.length === 0
      ? "当前页面没有启用的工具插件"
      : "从工具栏选择工具");
  if (activeTool === "polygon" && toolState.points.length > 0) {
    text = `已选 ${toolState.points.length} 个顶点；继续点击，或点击起点 / 双击 / Enter 完成`;
  } else if (activeTool === "segment" && toolState.points.length === 1) {
    text = "点击第二个端点";
  } else if (
    ["line", "ray", "circle"].includes(activeTool) &&
    toolState.points.length === 1
  ) {
    text =
      activeTool === "circle"
        ? "点击圆上一点确定半径"
        : "点击第二个点";
  } else if (activeTool === "angle" && toolState.points.length > 0) {
    text =
      toolState.points.length === 1
        ? "点击角的顶点"
        : "点击终边上的点";
  } else if (activeTool === "intersection" && toolState.objects.length === 1) {
    text = "再选择一个对象";
  } else if (
    ["perpendicular", "parallel", "foot"].includes(activeTool) &&
    toolState.points.length + toolState.objects.length === 1
  ) {
    text = "再选择一个点或线对象";
  } else if (
    ["midpoint", "measure-distance", "measure-angle", "measure-ratio"].includes(
      activeTool,
    ) &&
    toolState.points.length > 0
  ) {
    text =
      activeTool === "measure-angle"
        ? `已选 ${toolState.points.length} 个点；继续选择`
        : "再选择一个点";
  }
  elements.toolHint.textContent = text;
}

/* --------------------------------- 对象列表 ------------------------------- */

function selectionArray() {
  return [...selection]
    .map((id) => scene.get(id))
    .filter(Boolean);
}

function selectObject(id, additive = false) {
  commitPropertyEdit();
  if (additive) {
    if (selection.has(id)) selection.delete(id);
    else selection.add(id);
  } else {
    selection = new Set([id]);
  }
  hoverId = id;
  renderer.setSelection(selection);
  renderer.setHover(hoverId);
  renderObjectList();
  renderPropertyPanel();
  updateToolHint();
}

function selectObjects(ids, additive = false) {
  commitPropertyEdit();
  if (!additive) selection = new Set();
  for (const id of ids) {
    if (scene.get(id)) selection.add(id);
  }
  renderer.setSelection(selection);
  renderObjectList();
  renderPropertyPanel();
}

function clearSelection() {
  selection.clear();
  renderer.setSelection(selection);
  renderObjectList();
  renderPropertyPanel();
}

function deleteObjects(ids) {
  const list = (Array.isArray(ids) ? ids : [ids]).filter((id) => scene.get(id));
  if (list.length === 0) return;
  withHistory(
    () => {
      scene.remove(list);
    },
    { selection: [...selection].filter((id) => !list.includes(id)) },
  );
  selection = new Set([...selection].filter((id) => scene.get(id)));
  renderer.setSelection(selection);
  renderObjectList();
  renderPropertyPanel();
}

function toggleVisible(object) {
  withHistory(() => {
    object.visible = !object.visible;
    scene.recompute();
  });
}

function toggleLocked(object) {
  withHistory(() => {
    object.locked = !object.locked;
    scene.recompute();
  });
}

function objectPrimaryText(object) {
  if (object.type === "measurement") {
    return measurementDisplay(scene, object);
  }
  return objectLabel(scene, object);
}

function objectSecondaryText(object) {
  const parts = [objectTypeLabel(object)];
  if (object.type !== "measurement") {
    const detail = objectDetail(object);
    if (detail) parts.push(detail);
  }
  if (!object.valid && object.invalidReason) {
    parts.push(object.invalidReason);
  }
  return parts.filter(Boolean).join(" · ");
}

function renderObjectList() {
  const scrollTop = elements.objectList.scrollTop;
  elements.objectList.replaceChildren();
  elements.objectCount.textContent = String(scene.objects.length);

  if (scene.objects.length === 0) {
    const empty = makeElement("li", { className: "geo-empty-state" }, [
      makeElement("div", {
        className: "geo-empty-icon",
        textContent: "△",
      }),
      makeElement("p", { textContent: "还没有几何对象" }),
      makeElement("span", {
        textContent: "选择上方绘图工具，在画布上点击开始。",
      }),
    ]);
    elements.objectList.append(empty);
    elements.objectList.scrollTop = scrollTop;
    return;
  }

  for (const object of scene.objects) {
    const row = makeElement("li", {
      className: "geo-object-row",
      dataset: { id: object.id },
    });
    if (selection.has(object.id)) row.classList.add("is-selected");
    if (!object.visible) row.classList.add("is-hidden");
    if (object.locked) row.classList.add("is-locked");
    if (!object.valid) row.classList.add("is-invalid");

    const color = makeElement("span", {
      className: "geo-object-color",
      title: "对象颜色",
    });
    color.style.background = object.color;

    const main = makeElement("button", {
      type: "button",
      className: "geo-object-main",
      title: "选择对象",
    }, [
      makeElement("span", {
        className: "geo-object-name",
        textContent: objectPrimaryText(object),
      }),
      makeElement("span", {
        className: "geo-object-meta",
        textContent: objectSecondaryText(object),
      }),
    ]);
    main.addEventListener("click", (event) => {
      selectObject(object.id, event.shiftKey);
    });

    const constraintCount = constraintsForObject(scene, object.id).length;
    if (constraintCount > 0) {
      main.append(
        makeElement("span", {
          className: "geo-object-badge",
          textContent: `约束 ${constraintCount}`,
          title: "此对象受到约束",
        }),
      );
    }

    const actions = makeElement("div", { className: "geo-object-actions" });
    actions.append(
      iconButton(
        object.visible ? "eye" : "eyeOff",
        object.visible ? "隐藏对象" : "显示对象",
        () => toggleVisible(object),
      ),
      iconButton(
        object.locked ? "lock" : "unlock",
        object.locked ? "解锁对象" : "锁定对象",
        () => toggleLocked(object),
      ),
      iconButton("trash", "删除对象", () => deleteObjects(object.id)),
    );

    row.append(color, main, actions);
    elements.objectList.append(row);
  }

  elements.objectList.scrollTop = scrollTop;
}

/* -------------------------------- 属性面板 -------------------------------- */

function propertyField(label, input) {
  return makeElement("label", { className: "geo-field" }, [
    makeElement("span", { textContent: label }),
    input,
  ]);
}

function makeNumberInput(value, onChange, options = {}) {
  const input = makeElement("input", {
    type: "number",
    value: String(value),
    step: options.step ?? "any",
    min: options.min,
    max: options.max,
    ...(options.attributes || {}),
  });
  input.addEventListener("change", onChange);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      input.blur();
    }
  });
  return input;
}

function applyStyleValue(objects, key, value, { live = true } = {}) {
  if (live) beginPropertyEdit();
  for (const object of objects) {
    object.style = { ...object.style, [key]: value };
  }
  scene.recompute();
  renderer.requestRender();
  schedulePanels();
}

function applyColor(objects, value) {
  beginPropertyEdit();
  for (const object of objects) object.color = value;
  scene.recompute();
  renderer.requestRender();
  schedulePanels();
}

function renderPropertyPanel() {
  elements.propertyPanel.replaceChildren();
  const objects = selectionArray();

  if (objects.length === 0) {
    elements.propertyPanel.append(
      makeElement("p", {
        className: "geo-property-hint",
        textContent: "选择一个对象查看和编辑属性。",
      }),
    );
    return;
  }

  if (objects.length > 1) {
    renderMultiProperties(objects);
    return;
  }

  renderSingleProperties(objects[0]);
}

function renderSingleProperties(object) {
  const header = makeElement("div", { className: "geo-property-header" }, [
    makeElement("span", {
      className: "geo-type-pill",
      textContent: objectTypeLabel(object),
    }),
    makeElement("span", {
      className: "geo-property-id",
      textContent: object.id,
    }),
  ]);
  elements.propertyPanel.append(header);

  const labelInput = makeElement("input", {
    type: "text",
    className: "geo-text-input",
    value: object.label || "",
    placeholder: objectLabel(scene, object),
    maxlength: "24",
    "aria-label": "对象标签",
  });
  labelInput.addEventListener("input", () => {
    beginPropertyEdit();
    object.label = labelInput.value.trim();
    if (object.type === "point" && !object.label) {
      object.label = scene.nextPointLabel();
    }
    renderer.requestRender();
    schedulePanels();
  });
  labelInput.addEventListener("change", () => {
    commitPropertyEdit();
  });
  elements.propertyPanel.append(
    propertyField("标签", labelInput),
  );

  const detail = objectDetail(object);
  if (detail) {
    elements.propertyPanel.append(
      makeElement("div", {
        className: "geo-property-detail",
        textContent: detail,
      }),
    );
  }
  if (!object.valid && object.invalidReason) {
    elements.propertyPanel.append(
      makeElement("div", {
        className: "geo-property-error",
        textContent: object.invalidReason,
      }),
    );
  }

  const colorInput = makeElement("input", {
    type: "color",
    value: object.color,
    className: "geo-color-input",
    "aria-label": "对象颜色",
  });
  colorInput.addEventListener("input", () => {
    applyColor([object], colorInput.value);
  });
  colorInput.addEventListener("change", () => {
    commitPropertyEdit();
  });
  elements.propertyPanel.append(propertyField("颜色", colorInput));

  if (
    ["segment", "line", "ray", "circle", "polygon", "angle"].includes(
      object.type,
    )
  ) {
    const dash = makeElement("select", { className: "geo-select" });
    for (const [value, label] of [
      ["solid", "实线"],
      ["dashed", "虚线"],
      ["dotted", "点线"],
    ]) {
      const option = makeElement("option", {
        value,
        textContent: label,
      });
      if ((object.style.dash || "solid") === value) {
        option.selected = true;
      }
      dash.append(option);
    }
    dash.addEventListener("change", () => {
      withHistory(() => {
        object.style = { ...object.style, dash: dash.value };
        scene.recompute();
      });
    });
    elements.propertyPanel.append(propertyField("线型", dash));

    const width = makeElement("input", {
      type: "range",
      min: "1",
      max: "6",
      step: "0.5",
      value: String(object.style.width || 2),
      className: "geo-range",
    });
    width.addEventListener("input", () => {
      applyStyleValue([object], "width", Number(width.value));
    });
    width.addEventListener("change", () => commitPropertyEdit());
    elements.propertyPanel.append(propertyField("线宽", width));
  }

  if (object.type === "polygon" || object.type === "circle") {
    const fill = makeElement("input", {
      type: "range",
      min: "0",
      max: "40",
      step: "1",
      value: String(Math.round((object.style.fillOpacity ?? 0.12) * 100)),
      className: "geo-range",
    });
    fill.addEventListener("input", () => {
      applyStyleValue([object], "fillOpacity", Number(fill.value) / 100);
    });
    fill.addEventListener("change", () => commitPropertyEdit());
    elements.propertyPanel.append(propertyField("填充", fill));
  }

  if (object.type === "point") {
    const size = makeElement("input", {
      type: "range",
      min: "3",
      max: "10",
      step: "0.5",
      value: String(object.style.pointSize || 5),
      className: "geo-range",
    });
    size.addEventListener("input", () => {
      applyStyleValue([object], "pointSize", Number(size.value));
    });
    size.addEventListener("change", () => commitPropertyEdit());
    elements.propertyPanel.append(propertyField("点大小", size));

  }

  if (object.type === "circle" && object.subtype === "fixed-radius") {
    const radiusInput = makeNumberInput(object.fixedRadius, () => {
      const value = Number(radiusInput.value);
      if (!(value > 0)) return;
      withHistory(() => {
        object.fixedRadius = value;
        scene.recompute();
      });
    }, { min: "0.001" });
    elements.propertyPanel.append(propertyField("半径", radiusInput));
  }

  if (object.type === "measurement") {
    const precisionInput = makeNumberInput(object.precision ?? 2, () => {
      const value = clamp(Math.round(Number(precisionInput.value)), 0, 6);
      withHistory(() => {
        object.precision = value;
        scene.recompute();
      });
    }, { min: "0", max: "6", step: "1" });
    elements.propertyPanel.append(propertyField("精度", precisionInput));
  }

  renderConstraintSection([object]);

  const actions = makeElement("div", { className: "geo-property-actions" });
  actions.append(
    makeElement("button", {
      type: "button",
      className: "ghost-btn geo-danger-btn",
      textContent: "删除对象",
      onClick: () => deleteObjects(object.id),
    }),
  );
  elements.propertyPanel.append(actions);
}

function renderMultiProperties(objects) {
  elements.propertyPanel.append(
    makeElement("div", {
      className: "geo-property-detail",
      textContent: `已选择 ${objects.length} 个对象`,
    }),
  );

  const colorInput = makeElement("input", {
    type: "color",
    value: objects[0].color,
    className: "geo-color-input",
    "aria-label": "设置所选对象颜色",
  });
  colorInput.addEventListener("input", () => applyColor(objects, colorInput.value));
  colorInput.addEventListener("change", () => commitPropertyEdit());
  elements.propertyPanel.append(propertyField("颜色", colorInput));

  renderConstraintSection(objects);

  const actions = makeElement("div", { className: "geo-property-actions" });
  actions.append(
    makeElement("button", {
      type: "button",
      className: "ghost-btn",
      textContent: "隐藏所选",
      onClick: () =>
        withHistory(() => {
          for (const object of objects) object.visible = false;
          scene.recompute();
        }),
    }),
    makeElement("button", {
      type: "button",
      className: "ghost-btn",
      textContent: "锁定所选",
      onClick: () =>
        withHistory(() => {
          for (const object of objects) object.locked = true;
          scene.recompute();
        }),
    }),
    makeElement("button", {
      type: "button",
      className: "ghost-btn geo-danger-btn",
      textContent: "删除所选",
      onClick: () => deleteObjects(objects.map((object) => object.id)),
    }),
  );
  elements.propertyPanel.append(actions);
}

function renderConstraintSection(objects) {
  const section = makeElement("div", { className: "geo-constraint-section" });
  elements.propertyPanel.append(section);
  section.append(
    makeElement("h3", { textContent: "约束" }),
  );

  const buttons = makeElement("div", { className: "geo-constraint-actions" });
  const lineObjects = objects.filter((object) =>
    ["segment", "line", "ray"].includes(object.type),
  );
  const pointObjects = objects.filter((object) => object.type === "point");
  const segmentObjects = objects.filter((object) => object.type === "segment");

  if (objects.length === 1 && segmentObjects.length === 1) {
    buttons.append(
      makeElement("button", {
        type: "button",
        className: "ghost-btn",
        textContent: "固定当前长度",
        onClick: () => addConstraintFromSelection("fixed-length"),
      }),
    );
  }
  if (objects.length === 2 && pointObjects.length === 2) {
    buttons.append(
      makeElement("button", {
        type: "button",
        className: "ghost-btn",
        textContent: "固定两点距离",
        onClick: () => addConstraintFromSelection("fixed-length"),
      }),
    );
  }
  if (objects.length === 2 && segmentObjects.length === 2) {
    buttons.append(
      makeElement("button", {
        type: "button",
        className: "ghost-btn",
        textContent: "等长",
        onClick: () => addConstraintFromSelection("equal-length"),
      }),
    );
  }
  if (objects.length === 2 && lineObjects.length === 2) {
    buttons.append(
      makeElement("button", {
        type: "button",
        className: "ghost-btn",
        textContent: "平行",
        onClick: () => addConstraintFromSelection("parallel"),
      }),
      makeElement("button", {
        type: "button",
        className: "ghost-btn",
        textContent: "垂直",
        onClick: () => addConstraintFromSelection("perpendicular"),
      }),
    );
  }

  if (buttons.children.length > 0) {
    section.append(buttons);
  }

  const related = new Map();
  for (const object of objects) {
    for (const constraint of constraintsForObject(scene, object.id)) {
      related.set(constraint.id, constraint);
    }
  }

  if (related.size === 0) {
    section.append(
      makeElement("p", {
        className: "geo-property-hint",
        textContent: "暂无约束。",
      }),
    );
    return;
  }

  const list = makeElement("div", { className: "geo-constraint-list" });
  for (const constraint of related.values()) {
    const error = constraintError(scene, constraint);
    const row = makeElement("div", { className: "geo-constraint-row" }, [
      makeElement("span", {
        className: "geo-constraint-name",
        textContent: constraintLabel(
          constraint,
          scene,
          (object) => objectLabel(scene, object),
        ),
      }),
      makeElement("span", {
        className:
          error > 0.01
            ? "geo-constraint-status is-error"
            : "geo-constraint-status",
        textContent: error > 0.01 ? "未满足" : "已满足",
      }),
    ]);
    row.append(
      iconButton("trash", "删除约束", () => {
        withHistory(() => {
          scene.removeConstraint(constraint.id);
          scene.recompute();
        });
      }),
    );
    list.append(row);
  }
  section.append(list);
}

/* ------------------------------- 约束操作 -------------------------------- */

function constraintRefsForSelection(type) {
  const objects = selectionArray();
  const segments = objects.filter((object) => object.type === "segment");
  const lines = objects.filter((object) =>
    ["segment", "line", "ray"].includes(object.type),
  );
  const points = objects.filter((object) => object.type === "point");

  if (type === "fixed-length") {
    if (segments.length === 1 && objects.length === 1) {
      return {
        refs: [segments[0].id],
        value: dist(segments[0].a, segments[0].b),
        objects,
      };
    }
    if (points.length === 2 && objects.length === 2) {
      return {
        refs: [points[0].id, points[1].id],
        value: dist(points[0], points[1]),
        objects,
      };
    }
  }

  if (
    type === "equal-length" &&
    segments.length === 2 &&
    objects.length === 2
  ) {
    return { refs: segments.map((object) => object.id), objects };
  }

  if (
    (type === "parallel" || type === "perpendicular") &&
    lines.length === 2 &&
    objects.length === 2
  ) {
    return { refs: lines.map((object) => object.id), objects };
  }

  return null;
}

async function addConstraintFromSelection(type) {
  const data = constraintRefsForSelection(type);
  if (!data) {
    showToast(
      type === "fixed-length"
        ? "请选择一个线段，或选择两个点。"
        : type === "equal-length"
          ? "请选择两个线段。"
          : "请选择两个线对象（线段、直线或射线）。",
      "error",
    );
    return;
  }

  let value;
  if (type === "fixed-length") {
    const result = await askValues("固定长度", [
      {
        key: "value",
        label: "目标长度",
        value: formatNumber(data.value, 3),
        min: 0.0001,
        step: "any",
      },
    ]);
    if (!result) return;
    value = result.value;
    if (!(value > 0)) {
      showToast("长度必须大于 0。", "error");
      return;
    }
  }

  commitPropertyEdit();
  const before = makeSnapshot();
  const existing = scene.constraints.find(
    (constraint) =>
      constraint.type === type &&
      constraint.refs.length === data.refs.length &&
      constraint.refs.every((ref) => data.refs.includes(ref)),
  );

  if (existing) {
    existing.value = value;
  } else {
    scene.addConstraint(
      {
        type,
        refs: data.refs,
        value,
      },
      false,
    );
  }
  scene.recompute();

  // 尽量立刻让约束得到满足；若无可动端点，则保留约束并提示。
  const solverPoint = findConstraintSolverPoint(data.refs);
  let solverResult = { ok: true, error: 0 };
  if (solverPoint) {
    solverResult = solveConstraints(scene, solverPoint.id);
  }
  scene.recompute();
  pushUndo(before);
  refreshAll();
  updateConstraintNotice();

  if (!solverResult.ok && Number.isFinite(solverResult.error)) {
    showToast(
      `约束已添加，但当前图形无法完全满足（误差 ${formatNumber(
        solverResult.error,
        3,
      )}）。`,
      "warning",
    );
  } else {
    showToast(existing ? "约束已更新。" : "约束已添加。");
  }
}

function findConstraintSolverPoint(refs) {
  for (const id of refs) {
    const object = scene.get(id);
    if (object?.type === "point") {
      if (isMovablePoint(object)) return object;
      continue;
    }
    if (
      object &&
      ["segment", "line", "ray"].includes(object.type) &&
      Array.isArray(object.pointIds)
    ) {
      for (const pointId of object.pointIds) {
        const point = scene.get(pointId);
        if (isMovablePoint(point)) return point;
      }
    }
  }
  return null;
}

/* -------------------------------- 几何创建 -------------------------------- */

function addObject(object, { select = false, history = true } = {}) {
  if (history) {
    const before = makeSnapshot();
    const added = scene.add(object);
    scene.recompute();
    if (select) selection = new Set([added.id]);
    pushUndo(before);
    refreshAll();
    return added;
  }
  const added = scene.add(object);
  scene.recompute();
  if (select) selection = new Set([added.id]);
  return added;
}

function addObjects(objects, { select = false, history = true } = {}) {
  if (history) {
    const before = makeSnapshot();
    const added = scene.addMany(objects);
    scene.recompute();
    if (select) selection = new Set(added.map((object) => object.id));
    pushUndo(before);
    refreshAll();
    return added;
  }
  const added = scene.addMany(objects);
  scene.recompute();
  if (select) selection = new Set(added.map((object) => object.id));
  return added;
}

function createFreePoint(world, { select = false, history = true } = {}) {
  return addObject(
    {
      type: "point",
      subtype: "free",
      x: world.x,
      y: world.y,
    },
    { select, history },
  );
}

function createAttachedPoint(parent, world, { select = false } = {}) {
  let param = 0.5;
  if (["segment", "line", "ray"].includes(parent.type)) {
    const projection = projectPointOnLine(world, parent.a, parent.b);
    if (!projection) return null;
    param = projection.t;
    if (parent.type === "segment") param = clamp(param, 0, 1);
    if (parent.type === "ray") param = Math.max(0, param);
  } else if (parent.type === "circle") {
    param = Math.atan2(
      world.y - parent.center.y,
      world.x - parent.center.x,
    );
  } else {
    return null;
  }

  return addObject(
    {
      type: "point",
      subtype: "on-object",
      parentId: parent.id,
      param,
    },
    { select },
  );
}

function getOrCreatePointFromClick(hit, world, { select = false } = {}) {
  if (hit?.type === "point" && hit.valid) return hit;
  if (
    hit &&
    (["segment", "line", "ray", "circle"].includes(hit.type) ||
      hit.type === "polygon")
  ) {
    if (hit.type === "polygon") {
      // 多边形内部点击时创建自由点，而不是依附到边。
      return createFreePoint(world, { select });
    }
    const attached = createAttachedPoint(hit, world, { select });
    if (attached) return attached;
  }
  return createFreePoint(world, { select });
}

function pointsFromPending() {
  return toolState.points
    .map((id) => scene.get(id))
    .filter((point) => point?.valid);
}

function objectsFromPending() {
  return toolState.objects
    .map((id) => scene.get(id))
    .filter((object) => object?.valid);
}

function pushPendingPoint(point) {
  if (!point) return;
  toolState.points.push(point.id);
  updateToolHint();
  updatePreview();
}

function pushPendingObject(object) {
  if (!object) return;
  toolState.objects.push(object.id);
  updateToolHint();
  updatePreview();
}

function finishPolygon() {
  const points = pointsFromPending();
  if (points.length < 3) {
    showToast("多边形至少需要 3 个顶点。", "error");
    return;
  }
  const ids = points.map((point) => point.id);
  addObject(
    {
      type: "polygon",
      subtype: "points",
      pointIds: ids,
    },
    { select: true },
  );
  resetToolState();
  updateToolHint();
}

function createLineObject(type, pointA, pointB, extra = {}) {
  return addObject(
    {
      type,
      subtype: "two-points",
      pointIds: [pointA.id, pointB.id],
      ...extra,
    },
    { select: true },
  );
}

/* --------------------------------- 变换 --------------------------------- */

function transformDescriptorForTool(toolId, params) {
  switch (toolId) {
    case "translate":
      return { type: "translate", pointIds: [params.from.id, params.to.id] };
    case "rotate":
      return {
        type: "rotate",
        centerId: params.center.id,
        angle: params.angle,
      };
    case "reflect":
      return { type: "reflect", axisId: params.axis.id };
    case "homothety":
      return {
        type: "homothety",
        centerId: params.center.id,
        ratio: params.ratio,
      };
    case "similarity":
      return {
        type: "similarity",
        centerId: params.center.id,
        ratio: params.ratio,
        angle: params.angle,
      };
    case "shear":
      return {
        type: "shear",
        axisId: params.axis.id,
        factor: params.factor,
      };
    case "invert":
      return {
        type: "inversion",
        circleId: params.circle.id,
      };
    default:
      return null;
  }
}

function transformedObjectFor(object, transform) {
  if (!object?.valid) return null;

  if (object.type === "point") {
    return {
      type: "point",
      subtype: "transformed",
      sourceId: object.id,
      transform,
      color: object.color,
    };
  }

  if (["segment", "line", "ray"].includes(object.type)) {
    return {
      type: object.type,
      subtype: "transformed",
      sourceId: object.id,
      transform,
      color: object.color,
    };
  }

  if (object.type === "circle") {
    if (!transformKeepsCircles(transform)) return null;
    return {
      type: "circle",
      subtype: "transformed",
      sourceId: object.id,
      transform,
      color: object.color,
    };
  }

  if (object.type === "polygon") {
    if (transform.type === "inversion") {
      return null;
    }
    return {
      type: "polygon",
      subtype: "transformed",
      sourceId: object.id,
      transform,
      color: object.color,
    };
  }

  if (object.type === "angle") {
    return {
      type: "angle",
      subtype: "transformed",
      sourceId: object.id,
      transform,
      color: object.color,
    };
  }

  return null;
}

function applyTransformToSelection(toolId, params) {
  const transform = transformDescriptorForTool(toolId, params);
  if (!transform) return;

  const sources = selectionArray().filter(
    (object) =>
      object.type !== "measurement" &&
      (toolId !== "invert" || object.type === "point"),
  );
  if (sources.length === 0) {
    showToast(
      toolId === "invert"
        ? "反演目前只支持点对象，请先选择点。"
        : "请先选择要变换的对象。",
      "error",
    );
    return;
  }

  const transformed = sources
    .map((object) => transformedObjectFor(object, transform))
    .filter(Boolean);

  if (transformed.length === 0) {
    showToast("当前选择无法用该变换生成有效对象。", "error");
    return;
  }

  if (transformed.length < sources.length) {
    showToast(
      "部分对象不支持该变换，已跳过（例如圆在错切/反演下、多边形在反演下）。",
      "warning",
    );
  }

  const added = addObjects(transformed, { select: true });
  resetToolState();
  setTool("select");
  selection = new Set(added.map((object) => object.id));
  renderer.setSelection(selection);
  renderObjectList();
  renderPropertyPanel();
  showToast(`${transformModeLabel(transform)}完成。`);
}

/* -------------------------------- 点击处理 -------------------------------- */

function getClickContext(event) {
  const rect = elements.canvas.getBoundingClientRect();
  const screen = {
    x: ((event.clientX - rect.left) / rect.width) * renderer.width,
    y: ((event.clientY - rect.top) / rect.height) * renderer.height,
  };
  const rawWorld = renderer.screenToWorld(screen);
  const snapped = snapWorld(rawWorld);
  const hit = renderer.hitTest(screen.x, screen.y);
  return {
    screen,
    rawWorld,
    world: snapped.world,
    snap: snapped,
    hit,
  };
}

function snapWorld(world, excludeId = null) {
  if (!renderer.options.snap) {
    return { world, point: null, type: null };
  }

  // 只吸附到已有点；几何画布不显示坐标网格。
  const point = renderer.findPointNear(world, 11);
  if (point && point.id !== excludeId) {
    return {
      world: { x: point.x, y: point.y },
      point,
      type: "point",
    };
  }

  return { world, point: null, type: null };
}

function updatePreview() {
  const tool = TOOL_MAP.get(activeTool);
  if (!tool || !lastPointer) {
    renderer.setPreview(null);
    return;
  }

  const pendingWorld = pointsFromPending().map((point) => ({
    x: point.x,
    y: point.y,
  }));
  const preview = {
    points: pendingWorld,
    snap: lastPointer.snap?.type ? lastPointer.world : null,
  };

  if (
    ["segment", "line", "ray", "angle", "midpoint", "measure-distance"].includes(
      activeTool,
    ) &&
    pendingWorld.length === 1
  ) {
    preview.segments = [[pendingWorld[0], lastPointer.rawWorld]];
    preview.label = { text: "选择下一个点" };
  } else if (activeTool === "circle" && pendingWorld.length === 1) {
    preview.circle = {
      center: pendingWorld[0],
      radius: dist(pendingWorld[0], lastPointer.rawWorld),
    };
  } else if (activeTool === "polygon" && pendingWorld.length > 0) {
    const cursor =
      toolState.points.length >= 3 &&
      lastPointer.hit?.type === "point" &&
      lastPointer.hit.id === toolState.points[0]
        ? pendingWorld[0]
        : lastPointer.rawWorld;
    preview.polygon = [...pendingWorld, cursor];
    preview.label = {
      text:
        toolState.points.length >= 3
          ? "点击起点或按 Enter 完成"
          : "继续点击顶点",
    };
  } else if (activeTool === "angle" && pendingWorld.length === 2) {
    preview.segments = [
      [pendingWorld[0], pendingWorld[1]],
      [pendingWorld[1], lastPointer.rawWorld],
    ];
  } else if (activeTool === "translate" && pendingWorld.length === 1) {
    preview.segments = [[pendingWorld[0], lastPointer.rawWorld]];
    preview.label = { text: "点击向量终点" };
  }

  if (tool.pluginId && typeof tool.onPreview === "function") {
    const customPreview = tool.onPreview(pluginApi, {
      preview,
      pendingPoints: pointsFromPending(),
      pendingObjects: objectsFromPending(),
      pointer: lastPointer,
    });
    if (customPreview !== undefined) {
      renderer.setPreview(customPreview);
      return;
    }
  }

  renderer.setPreview(preview);
}

async function handleToolClick(event, context) {
  const { world, rawWorld, hit } = context;
  const tool = TOOL_MAP.get(activeTool);
  if (!tool || tool.action) return;
  if (tool.pluginId) {
    return tool.onClick(pluginApi, context);
  }

  switch (activeTool) {
    case "select":
    case "hand":
      return;

    case "point": {
      if (hit?.type === "point" && hit.valid) {
        selectObject(hit.id);
        return;
      }
      if (
        hit &&
        (["segment", "line", "ray", "circle"].includes(hit.type))
      ) {
        const attached = createAttachedPoint(hit, rawWorld, { select: true });
        if (attached) {
          selectObject(attached.id);
          return;
        }
      }
      const point = createFreePoint(world, { select: true });
      selectObject(point.id);
      return;
    }

    case "segment":
    case "line":
    case "ray": {
      const point = getOrCreatePointFromClick(hit, world);
      if (toolState.points.length === 0) {
        pushPendingPoint(point);
        return;
      }
      const first = pointsFromPending()[0];
      if (!first || first.id === point.id) {
        showToast("请选择不同于起点的另一个点。", "error");
        return;
      }
      createLineObject(activeTool, first, point);
      resetToolState();
      updateToolHint();
      return;
    }

    case "circle": {
      const point = getOrCreatePointFromClick(hit, world);
      if (toolState.points.length === 0) {
        pushPendingPoint(point);
        return;
      }
      const center = pointsFromPending()[0];
      if (!center || center.id === point.id) {
        showToast("圆心和圆上点不能重合。", "error");
        return;
      }
      addObject(
        {
          type: "circle",
          subtype: "center-point",
          centerId: center.id,
          radiusPointId: point.id,
        },
        { select: true },
      );
      resetToolState();
      updateToolHint();
      return;
    }

    case "polygon": {
      const point = getOrCreatePointFromClick(hit, world);
      if (
        toolState.points.length >= 3 &&
        toolState.points[0] === point.id
      ) {
        finishPolygon();
        return;
      }
      if (
        toolState.points.length > 0 &&
        toolState.points[toolState.points.length - 1] === point.id
      ) {
        return;
      }
      pushPendingPoint(point);
      return;
    }

    case "angle": {
      const point = getOrCreatePointFromClick(hit, world);
      if (toolState.points.includes(point.id)) {
        showToast("角的三个点不能重复。", "error");
        return;
      }
      pushPendingPoint(point);
      if (toolState.points.length === 3) {
        const [arm1, vertex, arm2] = pointsFromPending();
        if (angleAt(arm1, vertex, arm2) === null) {
          showToast("角退化，请重新选择。", "error");
          resetToolState();
          return;
        }
        addObject(
          {
            type: "angle",
            subtype: "points",
            pointIds: [arm1.id, vertex.id, arm2.id],
          },
          { select: true },
        );
        resetToolState();
        updateToolHint();
      }
      return;
    }

    case "midpoint": {
      if (toolState.points.length === 0) {
        if (hit?.type === "segment" && hit.valid && hit.pointIds?.length === 2) {
          addObject(
            {
              type: "point",
              subtype: "midpoint",
              pointIds: [hit.pointIds[0], hit.pointIds[1]],
            },
            { select: true },
          );
          resetToolState();
          return;
        }
        pushPendingPoint(getOrCreatePointFromClick(hit, world));
        return;
      }
      const second = getOrCreatePointFromClick(hit, world);
      const first = pointsFromPending()[0];
      if (!first || first.id === second.id) {
        showToast("请选择两个不同的点。", "error");
        return;
      }
      addObject(
        {
          type: "point",
          subtype: "midpoint",
          pointIds: [first.id, second.id],
        },
        { select: true },
      );
      resetToolState();
      updateToolHint();
      return;
    }

    case "intersection": {
      if (!hit || hit.type === "point" || hit.type === "measurement") {
        showToast("请选择线段、直线、射线或圆。", "error");
        return;
      }
      if (toolState.objects.length === 0) {
        pushPendingObject(hit);
        return;
      }
      const first = objectsFromPending()[0];
      if (!first || first.id === hit.id) {
        showToast("请选择两个不同的对象。", "error");
        return;
      }
      const shapeA = shapeOf(first);
      const shapeB = shapeOf(hit);
      if (!shapeA || !shapeB) {
        showToast("所选对象不支持求交。", "error");
        resetToolState();
        return;
      }

      const points = intersectShapes(shapeA, shapeB);
      if (points.length === 0) {
        showToast("这两个对象没有交点。", "error");
        resetToolState();
        return;
      }

      const created = addObjects(
        points.map((point, branch) => ({
          type: "point",
          subtype: "intersection",
          objectIds: [first.id, hit.id],
          branch,
        })),
        { select: true },
      );
      resetToolState();
      updateToolHint();
      showToast(`创建了 ${created.length} 个交点。`);
      return;
    }

    case "perpendicular":
    case "parallel":
    case "foot": {
      const isLine = (object) =>
        object && ["segment", "line", "ray"].includes(object.type);

      const createPerpOrFoot = (line, point) => {
        if (activeTool === "foot") {
          addObject(
            {
              type: "point",
              subtype: "foot",
              pointId: point.id,
              lineId: line.id,
            },
            { select: true },
          );
        } else {
          addObject(
            {
              type: "line",
              subtype: activeTool,
              lineId: line.id,
              pointId: point.id,
            },
            { select: true },
          );
        }
        resetToolState();
        updateToolHint();
      };

      if (toolState.objects.length && hit?.type === "point") {
        createPerpOrFoot(objectsFromPending()[0], hit);
        return;
      }

      if (toolState.points.length && isLine(hit)) {
        createPerpOrFoot(hit, pointsFromPending()[0]);
        return;
      }

      if (!toolState.objects.length && isLine(hit)) {
        pushPendingObject(hit);
        return;
      }

      if (!toolState.points.length && hit?.type === "point") {
        pushPendingPoint(hit);
        return;
      }

      if (toolState.objects.length) {
        const point = getOrCreatePointFromClick(hit, world);
        createPerpOrFoot(objectsFromPending()[0], point);
        return;
      }

      showToast("请选择一个点和一个线对象。", "error");
      return;
    }

    case "circle3": {
      const point = getOrCreatePointFromClick(hit, world);
      if (toolState.points.includes(point.id)) {
        showToast("请选择三个不同的点。", "error");
        return;
      }
      pushPendingPoint(point);
      if (toolState.points.length === 3) {
        const points = pointsFromPending();
        if (!circumcircle(points[0], points[1], points[2])) {
          showToast("三点共线，无法确定圆。", "error");
          resetToolState();
          return;
        }
        addObject(
          {
            type: "circle",
            subtype: "three-points",
            pointIds: points.map((item) => item.id),
          },
          { select: true },
        );
        resetToolState();
        updateToolHint();
      }
      return;
    }

    case "centroid":
    case "circumcenter":
    case "incenter":
    case "orthocenter":
    case "excenter": {
      const point = getOrCreatePointFromClick(hit, world);
      if (toolState.points.includes(point.id)) {
        showToast("请选择三个不同的点。", "error");
        return;
      }
      pushPendingPoint(point);
      if (toolState.points.length === 3) {
        const points = pointsFromPending();
        if (!circumcircle(points[0], points[1], points[2])) {
          showToast("三点共线，无法确定三角形中心。", "error");
          resetToolState();
          return;
        }
        const centerType = activeTool;
        if (centerType === "excenter") {
          addObjects(
            [0, 1, 2].map((excenterIndex) => ({
              type: "point",
              subtype: "center",
              pointIds: points.map((item) => item.id),
              centerType,
              excenterIndex,
            })),
            { select: true },
          );
        } else {
          addObject(
            {
              type: "point",
              subtype: "center",
              pointIds: points.map((item) => item.id),
              centerType,
            },
            { select: true },
          );
        }
        resetToolState();
        updateToolHint();
      }
      return;
    }

    case "regular": {
      const point = getOrCreatePointFromClick(hit, world);
      if (toolState.points.length === 0) {
        pushPendingPoint(point);
        return;
      }
      const center = pointsFromPending()[0];
      if (!center || center.id === point.id) {
        showToast("中心点和第一个顶点不能重合。", "error");
        return;
      }
      const result = await awaitNumberInput("正多边形", "边数", 5, {
        min: 3,
        max: 24,
        step: 1,
        integer: true,
      });
      if (!result) {
        resetToolState();
        return;
      }
      const count = clamp(Math.round(result.value), 3, 24);
      const before = makeSnapshot();
      const vertices = [];
      for (let index = 1; index < count; index += 1) {
        vertices.push(
          scene.add(
            {
              type: "point",
              subtype: "regular-vertex",
              centerId: center.id,
              startId: point.id,
              index,
              count,
            },
            false,
          ),
        );
      }
      const polygon = scene.add(
        {
          type: "polygon",
          subtype: "points",
          pointIds: [point.id, ...vertices.map((vertex) => vertex.id)],
        },
        false,
      );
      scene.recompute();
      selection = new Set([polygon.id, ...vertices.map((vertex) => vertex.id)]);
      pushUndo(before);
      resetToolState();
      refreshAll();
      return;
    }

    case "bisector": {
      if (hit?.type !== "angle") {
        showToast("请点击一个角对象。", "error");
        return;
      }
      addObject(
        {
          type: "ray",
          subtype: "bisector",
          angleId: hit.id,
        },
        { select: true },
      );
      resetToolState();
      updateToolHint();
      return;
    }

    case "translate": {
      if (selection.size === 0) {
        showToast("请先选择要平移的对象。", "error");
        return;
      }
      const point = getOrCreatePointFromClick(hit, world);
      if (toolState.points.length === 0) {
        pushPendingPoint(point);
        return;
      }
      const from = pointsFromPending()[0];
      if (!from || from.id === point.id) {
        showToast("平移向量不能为零。", "error");
        return;
      }
      applyTransformToSelection("translate", { from, to: point });
      return;
    }

    case "rotate": {
      if (selection.size === 0) {
        showToast("请先选择要旋转的对象。", "error");
        return;
      }
      const center = getOrCreatePointFromClick(hit, world);
      const result = await awaitValues("旋转", [
        {
          key: "angle",
          label: "旋转角（度）",
          value: "90",
          step: "any",
        },
      ]);
      if (!result) {
        resetToolState();
        return;
      }
      applyTransformToSelection("rotate", {
        center,
        angle: (result.angle * Math.PI) / 180,
      });
      return;
    }

    case "reflect": {
      if (selection.size === 0) {
        showToast("请先选择要变换的对象。", "error");
        return;
      }
      if (!hit || !["segment", "line", "ray"].includes(hit.type)) {
        showToast("请点击一条对称轴（线段、直线或射线）。", "error");
        return;
      }
      applyTransformToSelection("reflect", { axis: hit });
      return;
    }

    case "homothety":
    case "similarity": {
      if (selection.size === 0) {
        showToast("请先选择要变换的对象。", "error");
        return;
      }
      const center = getOrCreatePointFromClick(hit, world);
      const fields =
        activeTool === "homothety"
          ? [
              {
                key: "ratio",
                label: "位似比",
                value: "2",
                step: "any",
              },
            ]
          : [
              {
                key: "ratio",
                label: "相似比",
                value: "1.5",
                step: "any",
              },
              {
                key: "angle",
                label: "旋转角（度）",
                value: "30",
                step: "any",
              },
            ];
      const result = await awaitValues(
        activeTool === "homothety" ? "位似" : "相似",
        fields,
      );
      if (!result) {
        resetToolState();
        return;
      }
      if (!result.ratio) {
        showToast("位似 / 相似比不能为 0。", "error");
        resetToolState();
        return;
      }
      applyTransformToSelection(activeTool, {
        center,
        ratio: result.ratio,
        angle: result.angle !== undefined
          ? (result.angle * Math.PI) / 180
          : 0,
      });
      return;
    }

    case "shear": {
      if (selection.size === 0) {
        showToast("请先选择要变换的对象。", "error");
        return;
      }
      if (!hit || !["segment", "line", "ray"].includes(hit.type)) {
        showToast("请点击错切方向轴（线段、直线或射线）。", "error");
        return;
      }
      const result = await awaitValues("错切", [
        {
          key: "factor",
          label: "错切比例",
          value: "0.5",
          step: "any",
        },
      ]);
      if (!result) {
        resetToolState();
        return;
      }
      applyTransformToSelection("shear", { axis: hit, factor: result.factor });
      return;
    }

    case "invert": {
      if (selection.size === 0) {
        showToast("请先选择要反演的点。", "error");
        return;
      }
      if (hit?.type !== "circle") {
        showToast("请点击一个圆作为反演圆。", "error");
        return;
      }
      applyTransformToSelection("invert", { circle: hit });
      return;
    }

    case "measure-distance":
    case "measure-angle":
    case "measure-area":
    case "measure-radius":
    case "measure-ratio": {
      handleMeasurementClick(activeTool, hit, world);
      return;
    }

    default:
      return;
  }
}


function handleMeasurementClick(toolId, hit, world) {
  if (toolId === "measure-distance") {
    if (hit?.type === "segment" && hit.valid) {
      addObject(
        {
          type: "measurement",
          kind: "length",
          refs: [hit.id],
        },
        { select: true },
      );
      resetToolState();
      return;
    }
    const point = getOrCreatePointFromClick(hit, world);
    if (toolState.points.length === 0) {
      pushPendingPoint(point);
      return;
    }
    const first = pointsFromPending()[0];
    if (!first || first.id === point.id) {
      showToast("请选择两个不同的点。", "error");
      return;
    }
    addObject(
      {
        type: "measurement",
        kind: "distance",
        refs: [first.id, point.id],
      },
      { select: true },
    );
    resetToolState();
    updateToolHint();
    return;
  }

  if (toolId === "measure-angle") {
    if (hit?.type === "angle" && hit.valid) {
      addObject(
        { type: "measurement", kind: "angle", refs: [hit.id] },
        { select: true },
      );
      resetToolState();
      return;
    }
    const point = getOrCreatePointFromClick(hit, world);
    if (toolState.points.includes(point.id)) {
      showToast("请选择不同的点。", "error");
      return;
    }
    pushPendingPoint(point);
    if (toolState.points.length === 3) {
      const points = pointsFromPending();
      if (angleAt(points[0], points[1], points[2]) === null) {
        showToast("角退化，请重新选择。", "error");
        resetToolState();
        return;
      }
      addObject(
        {
          type: "measurement",
          kind: "angle",
          refs: points.map((item) => item.id),
        },
        { select: true },
      );
      resetToolState();
      updateToolHint();
    }
    return;
  }

  if (toolId === "measure-area") {
    if (!hit || !["polygon", "circle"].includes(hit.type)) {
      showToast("请点击一个多边形或圆。", "error");
      return;
    }
    addObject(
      { type: "measurement", kind: "area", refs: [hit.id] },
      { select: true },
    );
    resetToolState();
    return;
  }

  if (toolId === "measure-radius") {
    if (hit?.type !== "circle") {
      showToast("请点击一个圆。", "error");
      return;
    }
    addObject(
      { type: "measurement", kind: "radius", refs: [hit.id] },
      { select: true },
    );
    resetToolState();
    return;
  }

  if (toolId === "measure-ratio") {
    if (hit?.type !== "segment") {
      showToast("请点击一个线段。", "error");
      return;
    }
    pushPendingObject(hit);
    if (toolState.objects.length === 2) {
      const [a, b] = objectsFromPending();
      if (!a || !b || a.id === b.id) {
        showToast("请选择两个不同的对象。", "error");
        resetToolState();
        return;
      }
      addObject(
        { type: "measurement", kind: "ratio", refs: [a.id, b.id] },
        { select: true },
      );
      resetToolState();
      updateToolHint();
    }
  }
}

/* ------------------------------- 数值输入框 ------------------------------- */

function askValues(title, fields) {
  return new Promise((resolve) => {
    if (valueResolver) {
      const previous = valueResolver;
      valueResolver = null;
      previous(null);
    }
    valueResolver = resolve;
    elements.valueTitle.textContent = title;
    elements.valueFields.replaceChildren();
    const inputs = {};

    for (const field of fields) {
      const input = makeElement("input", {
        type: "number",
        step: field.step ?? "any",
        min: field.min,
        max: field.max,
        value: String(field.value ?? ""),
        required: "required",
      });
      input.dataset.key = field.key;
      inputs[field.key] = { input, field };
      elements.valueFields.append(
        makeElement("label", { className: "geo-field" }, [
          makeElement("span", { textContent: field.label }),
          input,
        ]),
      );
    }

    elements.valueDialog.showModal();
    requestAnimationFrame(() => {
      const first = elements.valueFields.querySelector("input");
      first?.focus();
      first?.select();
    });
  });
}

async function awaitValues(title, fields) {
  return askValues(title, fields);
}

async function awaitNumberInput(title, label, value, options = {}) {
  const result = await askValues(title, [
    {
      key: "value",
      label,
      value,
      min: options.min,
      max: options.max,
      step: options.step ?? 1,
    },
  ]);
  if (!result) return null;
  let number = Number(result.value);
  if (!Number.isFinite(number)) return null;
  if (options.integer) number = Math.round(number);
  return { value: number };
}

function completeValueDialog(values) {
  const resolver = valueResolver;
  valueResolver = null;
  if (elements.valueDialog.open) elements.valueDialog.close();
  resolver?.(values);
}

elements.valueForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const result = {};
  for (const label of elements.valueFields.children) {
    const input = label.querySelector("input");
    if (!input) continue;
    if (!input.checkValidity()) {
      input.reportValidity();
      return;
    }
    const value = Number(input.value);
    if (!Number.isFinite(value)) {
      input.reportValidity();
      return;
    }
    if (input.dataset.key) result[input.dataset.key] = value;
  }
  completeValueDialog(result);
});

elements.valueDialog.addEventListener("close", () => {
  if (valueResolver) {
    const resolver = valueResolver;
    valueResolver = null;
    resolver(null);
  }
});

elements.valueDialog.addEventListener("click", (event) => {
  if (event.target === elements.valueDialog) {
    elements.valueDialog.close();
  }
});

elements.valueCancel.addEventListener("click", () => {
  elements.valueDialog.close();
});

/* ------------------------------- 画布交互 -------------------------------- */

function updateCursor() {
  if (panState || pinchState) {
    elements.canvas.style.cursor = "grabbing";
    return;
  }
  if (dragState) {
    elements.canvas.style.cursor = "grabbing";
    return;
  }
  if (activeTool === "hand" || spacePressed) {
    elements.canvas.style.cursor = "grab";
    return;
  }
  if (
    hoverId &&
    (activeTool === "select" || activeTool === "point")
  ) {
    const object = scene.get(hoverId);
    if (object?.type === "point") {
      elements.canvas.style.cursor = "pointer";
      return;
    }
  }
  if (activeTool === "select") {
    elements.canvas.style.cursor = "default";
  } else {
    elements.canvas.style.cursor = "crosshair";
  }
}

function eventScreen(event) {
  const rect = elements.canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * renderer.width,
    y: ((event.clientY - rect.top) / rect.height) * renderer.height,
  };
}

function beginPan(event, screen) {
  panState = {
    pointerId: event.pointerId,
    startScreen: { ...screen },
    startView: renderer.getView(),
  };
  elements.canvas.setPointerCapture?.(event.pointerId);
  updateCursor();
}

function startPinch() {
  if (pointers.size < 2) return;
  if (dragState) finishDrag();
  const [a, b] = [...pointers.values()];
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  pinchState = {
    startDistance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    startScale: renderer.view.scale,
    anchor: renderer.screenToWorld(mid),
  };
  panState = null;
  marqueeState = null;
  clickCandidate = null;
  renderer.setPreview(null);
  updateCursor();
}

function updatePinch() {
  if (!pinchState || pointers.size < 2) return;
  const [a, b] = [...pointers.values()];
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const distance = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
  const scale = clamp(
    pinchState.startScale * (distance / pinchState.startDistance),
    4,
    800,
  );
  const cx = pinchState.anchor.x - (mid.x - renderer.width / 2) / scale;
  const cy = pinchState.anchor.y + (mid.y - renderer.height / 2) / scale;
  renderer.setView({ cx, cy, scale });
}

function moveDraggedPoint(context) {
  if (!dragState) return;
  const point = scene.get(dragState.pointId);
  if (!point) return;

  const snapped = snapWorld(context.rawWorld, point.id);
  const world = snapped.world;

  if (point.subtype === "free") {
    point.x = world.x - dragState.offset.x;
    point.y = world.y - dragState.offset.y;
  } else if (point.subtype === "on-object") {
    const parent = scene.get(point.parentId);
    if (!parent?.valid) return;
    if (["segment", "line", "ray"].includes(parent.type)) {
      const projection = projectPointOnLine(world, parent.a, parent.b);
      if (!projection) return;
      let param = projection.t;
      if (parent.type === "segment") param = clamp(param, 0, 1);
      if (parent.type === "ray") param = Math.max(0, param);
      point.param = param;
    } else if (parent.type === "circle") {
      point.param = Math.atan2(
        world.y - parent.center.y,
        world.x - parent.center.x,
      );
    }
  } else {
    return;
  }

  scene.recompute();
  dragState.constraintResult = solveConstraints(scene, point.id);
  scene.recompute();
  dragState.moved = true;
  renderer.requestRender();
  schedulePanels();
  updateConstraintNotice();
}

function finishDrag() {
  if (!dragState) return;
  const state = dragState;
  dragState = null;
  updateCursor();
  if (state.moved) {
    pushUndo(state.before);
    renderObjectList();
    renderPropertyPanel();
    updateConstraintNotice();
  }
}

function cancelPendingTool() {
  const fallbackTool = TOOL_MAP.has("select")
    ? "select"
    : TOOL_MAP.keys().next().value || "";
  if (activeTool !== fallbackTool && fallbackTool) {
    setTool(fallbackTool);
  } else {
    resetToolState();
    renderer.setPreview(null);
  }
  clickCandidate = null;
  marqueeState = null;
  renderer.setPreview(null);
}

function handleCanvasPointerDown(event) {
  if (event.pointerType === "mouse" && event.button === 2) {
    // 右键由 pointerdown 启动平移，避免弹出菜单。
    event.preventDefault();
  }
  if (event.button === 1 || event.button === 2 || spacePressed) {
    event.preventDefault();
    const screen = eventScreen(event);
    pointers.set(event.pointerId, screen);
    if (pointers.size === 2) {
      startPinch();
      return;
    }
    beginPan(event, screen);
    return;
  }

  if (event.button !== 0) return;
  event.preventDefault();
  const screen = eventScreen(event);
  pointers.set(event.pointerId, screen);
  elements.canvas.setPointerCapture?.(event.pointerId);

  if (pointers.size === 2) {
    startPinch();
    return;
  }

  if (activeTool === "hand") {
    beginPan(event, screen);
    return;
  }

  const context = getClickContext(event);
  lastPointer = { screen, ...context };

  if (activeTool === "select") {
    const hit = context.hit;
    if (hit) {
      const additive = event.shiftKey;
      const wasSelected = selection.has(hit.id);
      selectObject(hit.id, additive);
      if (additive && wasSelected) {
        clickCandidate = { tool: activeTool, screen, moved: false };
        updateCursor();
        return;
      }
      if (hit.type === "point" && isMovablePoint(hit) && !hit.locked) {
        if (!selection.has(hit.id)) selection.add(hit.id);
        const before = makeSnapshot();
        renderer.setPreview(null);
        dragState = {
          pointId: hit.id,
          offset: {
            x: context.world.x - hit.x,
            y: context.world.y - hit.y,
          },
          start: { ...hit },
          before,
          moved: false,
          constraintResult: null,
        };
      }
    } else {
      if (!event.shiftKey) clearSelection();
      marqueeState = {
        start: screen,
        current: screen,
      };
    }
    clickCandidate = { tool: activeTool, screen, moved: false };
    updateCursor();
    return;
  }

  clickCandidate = {
    tool: activeTool,
    screen,
    moved: false,
  };
  renderer.setHover(context.hit?.id || null);
  hoverId = context.hit?.id || null;
  updatePreview();
}

function handleCanvasPointerMove(event) {
  const screen = eventScreen(event);
  const context = getClickContext(event);
  lastPointer = { screen, ...context };

  if (pointers.has(event.pointerId)) {
    pointers.set(event.pointerId, screen);
  }

  if (pinchState) {
    if (pointers.size >= 2) {
      updatePinch();
      return;
    }
  }

  if (panState) {
    const dx = screen.x - panState.startScreen.x;
    const dy = screen.y - panState.startScreen.y;
    const start = panState.startView;
    renderer.setView({
      cx: start.cx - dx / start.scale,
      cy: start.cy + dy / start.scale,
      scale: start.scale,
    });
    return;
  }

  if (dragState) {
    moveDraggedPoint(context);
    if (clickCandidate) {
      clickCandidate.moved =
        Math.hypot(
          screen.x - clickCandidate.screen.x,
          screen.y - clickCandidate.screen.y,
        ) > 4;
    }
    return;
  }

  if (marqueeState) {
    marqueeState.current = screen;
    const moved =
      Math.hypot(
        screen.x - marqueeState.start.x,
        screen.y - marqueeState.start.y,
      ) > 4;
    renderer.setPreview(
      moved
        ? {
            marquee: {
              x1: marqueeState.start.x,
              y1: marqueeState.start.y,
              x2: screen.x,
              y2: screen.y,
            },
          }
        : null,
    );
    return;
  }

  if (clickCandidate) {
    clickCandidate.moved =
      Math.hypot(
        screen.x - clickCandidate.screen.x,
        screen.y - clickCandidate.screen.y,
      ) > 4;
  }

  hoverId = context.hit?.id || null;
  renderer.setHover(hoverId);
  updateCursor();
  updatePreview();
}

function handleCanvasPointerUp(event) {
  const screen = eventScreen(event);
  pointers.delete(event.pointerId);

  if (pinchState) {
    if (pointers.size < 2) {
      pinchState = null;
      panState = null;
      updateCursor();
    }
    return;
  }

  if (panState) {
    panState = null;
    updateCursor();
    return;
  }

  if (dragState) {
    finishDrag();
    clickCandidate = null;
    return;
  }

  if (marqueeState) {
    const start = marqueeState.start;
    const current = screen;
    const moved =
      Math.hypot(current.x - start.x, current.y - start.y) > 4;
    const additive = event.shiftKey;
    if (moved) {
      const objects = renderer.objectsInRect({
        x1: start.x,
        y1: start.y,
        x2: current.x,
        y2: current.y,
      });
      selectObjects(
        objects.map((object) => object.id),
        additive,
      );
    }
    marqueeState = null;
    renderer.setPreview(null);
    renderer.requestRender();
    return;
  }

  if (clickCandidate && !clickCandidate.moved) {
    const context = getClickContext(event);
    lastPointer = { screen, ...context };
    if (clickCandidate.tool === "select") {
      // 选择工具在 pointerdown 已处理选择；点击空白处时清除选择。
      if (!context.hit && !event.shiftKey) clearSelection();
    } else {
      void Promise.resolve(handleToolClick(event, context)).catch((error) => {
        showToast(error?.message || "操作失败。", "error");
      });
    }
      updatePreview();
  }
  clickCandidate = null;
}


function handleCanvasPointerCancel(event) {
  pointers.delete(event.pointerId);
  pinchState = null;
  panState = null;
  marqueeState = null;
  clickCandidate = null;
  renderer.setPreview(null);
  if (dragState) {
    const snapshot = dragState.before;
    dragState = null;
    if (snapshot) restoreSnapshot(snapshot);
  }
  updateCursor();
}

function handleCanvasPointerLeave(event) {
  if (!pointers.has(event.pointerId) && !dragState && !panState) {
    hoverId = null;
    renderer.setHover(null);
      renderer.setPreview(null);
  }
}

function handleCanvasWheel(event) {
  event.preventDefault();
  if (event.deltaY === 0) return;
  let delta = event.deltaY;
  if (event.deltaMode === 1) delta *= 16;
  else if (event.deltaMode === 2) delta *= renderer.height;
  delta = clamp(delta, -250, 250);
  const factor = Math.exp(-delta * 0.0015);
  const screen = eventScreen(event);
  renderer.zoomAt(factor, screen.x, screen.y);
  const context = getClickContext(event);
  lastPointer = { screen, ...context };
  updatePreview();
}

function handleCanvasDoubleClick(event) {
  if (activeTool === "polygon") {
    event.preventDefault();
    finishPolygon();
  }
}

function handleCanvasContextMenu(event) {
  event.preventDefault();
}

/* ------------------------------- 键盘与按钮 ------------------------------- */

function isEditableTarget(target) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}

window.addEventListener("keydown", (event) => {
  if (isEditableTarget(event.target)) {
    if (event.key === "Escape") event.target.blur();
    return;
  }

  if (elements.valueDialog.open || elements.helpDialog.open) return;

  const modifier = event.ctrlKey || event.metaKey;
  if (modifier && event.key.toLowerCase() === "z") {
    event.preventDefault();
    if (event.shiftKey) redo();
    else undo();
    return;
  }
  if (modifier && event.key.toLowerCase() === "y") {
    event.preventDefault();
    redo();
    return;
  }

  if (event.key === "Escape") {
    if (elements.valueDialog.open) return;
    cancelPendingTool();
    updateToolHint();
    return;
  }

  if (event.key === "Delete" || event.key === "Backspace") {
    if (selection.size > 0) {
      event.preventDefault();
      deleteObjects([...selection]);
    }
    return;
  }

  if (event.key === "Enter" && activeTool === "polygon") {
    event.preventDefault();
    finishPolygon();
    return;
  }

  if (event.key === " " && !spacePressed) {
    spacePressed = true;
    updateCursor();
    return;
  }

  if (!modifier && event.key.toLowerCase() === "s") {
    setSnap(!renderer.options.snap);
  }
});

window.addEventListener("keyup", (event) => {
  if (event.key === " ") {
    spacePressed = false;
    updateCursor();
  }
});

function setSnap(enabled) {
  renderer.setOptions({ snap: enabled });
  elements.snapBtn.classList.toggle("is-active", enabled);
  elements.snapBtn.setAttribute("aria-pressed", String(enabled));
}

function updateConstraintNotice() {
  if (!elements.constraintNotice) return;
  if (scene.constraints.length === 0) {
    elements.constraintNotice.hidden = true;
    return;
  }
  const error = maxConstraintError(scene);
  if (error > 0.01) {
    elements.constraintNotice.hidden = false;
    elements.constraintNotice.textContent = `约束尚未完全满足（误差 ${formatNumber(
      error,
      3,
    )}）`;
  } else {
    elements.constraintNotice.hidden = true;
  }
}

function refreshAll() {
  renderer.setScene(scene);
  renderer.setSelection(selection);
  renderer.requestRender();
  renderObjectList();
  renderPropertyPanel();
  updateToolHint();
  updateHistoryButtons();
  updateConstraintNotice();
}

/* --------------------------------- 文件 --------------------------------- */

function saveProject() {
  const data = scene.serialize({
    view: renderer.getView(),
    settings: {
      snap: renderer.options.snap,
    },
  });
  downloadFile(
    "visiblemath-geometry.json",
    JSON.stringify(data, null, 2),
    "application/json",
  );
  showToast("工程已保存。");
}

function loadProjectFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.addEventListener("load", () => {
    try {
      const data = JSON.parse(String(reader.result));
      commitPropertyEdit();
      const before = makeSnapshot();
      resetToolState();
      scene.load(data);
      selection.clear();
      if (data.view) renderer.setView(data.view);
      if (data.settings) {
        renderer.setOptions({
          snap: data.settings.snap !== false,
        });
        setSnap(renderer.options.snap);
      }
      pushUndo(before);
      refreshAll();
      showToast("工程已载入。");
    } catch (error) {
      showToast(`载入失败：${error.message || "文件格式无效"}`, "error");
    }
  });
  reader.readAsText(file);
}

function exportPNG() {
  const previousSelection = [...selection];
  const previousHover = hoverId;
  const previousPreview = renderer.preview;
  renderer.setSelection([]);
  renderer.setHover(null);
  renderer.setPreview(null);
  renderer.render();
  const dataUrl = elements.canvas.toDataURL("image/png");
  renderer.setSelection(previousSelection);
  renderer.setHover(previousHover);
  renderer.setPreview(previousPreview);
  renderer.requestRender();

  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = "visiblemath-geometry.png";
  link.click();
  showToast("PNG 已导出。");
}

/* -------------------------------- 插件系统 ------------------------------- */

function rebuildToolCatalog() {
  pluginCatalogWarnings.length = 0;
  const sourceId = "geometry";
  const groups = BASE_TOOL_GROUPS.map((group) => ({
    id: group.id,
    label: group.label,
    tools: group.tools
      .filter((tool) =>
        isPluginEnabled(
          pluginPreferenceKey(sourceId, tool.id),
          true,
        ),
      )
      .map((tool) => ({ ...tool, group: group.id })),
  }));
  const catalog = new Map();
  for (const group of groups) {
    for (const tool of group.tools) catalog.set(tool.id, tool);
  }

  for (const tool of pluginRegistry.listTools()) {
    if (catalog.has(tool.id)) {
      pluginCatalogWarnings.push(
        `插件 "${tool.pluginId}" 的工具 "${tool.id}" 与已有工具冲突，已跳过。`,
      );
      continue;
    }
    let group = groups.find((item) => item.id === tool.group);
    if (!group) {
      const groupInfo = pluginRegistry.getGroup(tool.group);
      const pluginInfo = pluginRegistry.getPlugin(tool.pluginId);
      group = {
        id: tool.group,
        label: groupInfo?.label || pluginInfo?.name || tool.group,
        tools: [],
      };
      groups.push(group);
    }
    group.tools.push(tool);
    catalog.set(tool.id, tool);
  }

  TOOL_GROUPS = groups.filter((group) => group.tools.length > 0);
  TOOL_MAP.clear();
  for (const [id, tool] of catalog) TOOL_MAP.set(id, tool);
}

function ensureActiveTool() {
  if (TOOL_MAP.has(activeTool)) {
    activeGroup = TOOL_MAP.get(activeTool).group;
    return;
  }
  const fallback = TOOL_MAP.has("select")
    ? "select"
    : TOOL_MAP.keys().next().value || "";
  activeTool = fallback;
  activeGroup = TOOL_MAP.get(fallback)?.group || TOOL_GROUPS[0]?.id || "draw";
  if (!fallback) resetToolState();
}

function createPluginApi() {
  return {
    scene,
    renderer,
    get activeTool() {
      return activeTool;
    },
    get selection() {
      return new Set(selection);
    },
    pointsFromPending,
    objectsFromPending,
    pushPendingPoint,
    pushPendingObject,
    getOrCreatePointFromClick,
    addObject: (object, options) => addObject(object, options),
    addObjects: (objects, options) => addObjects(objects, options),
    setSelection(ids) {
      selection = new Set(
        [...(ids || [])].filter((id) => scene.get(id)),
      );
      renderer.setSelection(selection);
      renderObjectList();
      renderPropertyPanel();
    },
    showToast,
    resetToolState,
    updateToolHint,
    refreshAll,
    requestRender: () => renderer.requestRender(),
  };
}

const pluginApi = createPluginApi();

function registerPluginDefinition(plugin, { source = "inline" } = {}) {
  const registered = pluginRegistry.register(plugin, { source });
  rebuildToolCatalog();
  ensureActiveTool();
  if (bootstrapped) {
    buildToolbar();
    updateToolHint();
  }
  if (pluginCatalogWarnings.length > 0) {
    for (const warning of pluginCatalogWarnings) {
      console.warn("[VisibleMath Geometry]", warning);
    }
    showToast(pluginCatalogWarnings[0], "error");
  }
  return registered;
}

async function registerPlugin(plugin, { source = "window" } = {}) {
  const registered = registerPluginDefinition(plugin, { source });
  if (typeof plugin.setup === "function") {
    await plugin.setup(pluginApi);
  }
  return registered;
}

async function loadGeometryPlugins() {
  const source = PLUGIN_SOURCES.find((item) => item.id === "geometry");
  const sourceId = source?.id || "geometry";
  const manifestUrl =
    source?.manifestUrl ||
    new URL(
      "../../../plugins/geometry/manifest.json",
      import.meta.url,
    ).href;
  try {
    const results = await loadPluginManifest({
      manifestUrl,
      register: (plugin, meta) => registerPluginDefinition(plugin, meta),
      api: pluginApi,
      shouldLoad: (entry) => {
        const pluginId =
          typeof entry === "object" ? String(entry.id ?? "").trim() : "";
        if (!pluginId) {
          return !(typeof entry === "object" && entry.enabled === false);
        }
        const fallback = !(
          typeof entry === "object" && entry.enabled === false
        );
        return isPluginEnabled(
          pluginPreferenceKey(sourceId, pluginId),
          fallback,
        );
      },
      onError: (error, entry) => {
        console.warn("[VisibleMath Geometry] 插件加载失败：", error, entry);
      },
    });
    if (results.some((result) => result.ok && !result.skipped)) {
      rebuildToolCatalog();
      if (bootstrapped) {
        buildToolbar();
        updateToolHint();
      }
    }
    const failures = results.filter((result) => !result.ok);
    if (failures.length > 0) {
      showToast(
        `有 ${failures.length} 个几何插件加载失败，详情见控制台。`,
        "error",
      );
    }
  } catch (error) {
    console.warn("[VisibleMath Geometry] 插件清单加载失败：", error);
    showToast(
      `几何插件清单加载失败：${error?.message || "未知错误"}`,
      "error",
    );
  }
}

globalThis.VisibleMathGeometry = Object.freeze({
  registerPlugin,
  listPlugins: () => pluginRegistry.listPlugins(),
  listTools: () => [...TOOL_MAP.keys()],
  getWarnings: () => [...pluginCatalogWarnings],
});

/* --------------------------------- 初始化 -------------------------------- */

function bindEvents() {
  elements.themeBtn.addEventListener("click", () => {
    setTheme(theme === "dark" ? "light" : "dark");
  });

  elements.undoBtn.addEventListener("click", undo);
  elements.redoBtn.addEventListener("click", redo);
  elements.snapBtn.addEventListener("click", () =>
    setSnap(!renderer.options.snap),
  );
  elements.fitBtn.addEventListener("click", () => {
    renderer.fitToContent();
  });
  elements.saveBtn.addEventListener("click", saveProject);
  elements.loadBtn.addEventListener("click", () => elements.loadFile.click());
  elements.exportBtn.addEventListener("click", exportPNG);
  elements.helpBtn.addEventListener("click", () =>
    elements.helpDialog.showModal(),
  );
  elements.resetBtn.addEventListener("click", () => {
    renderer.resetView();
    showToast("视图已重置。");
  });
  elements.zoomIn.addEventListener("click", () =>
    renderer.zoomAtCenter(1.35),
  );
  elements.zoomOut.addEventListener("click", () =>
    renderer.zoomAtCenter(1 / 1.35),
  );

  elements.helpDialog.addEventListener("click", (event) => {
    if (event.target === elements.helpDialog) elements.helpDialog.close();
  });

  elements.loadFile.addEventListener("change", () => {
    const file = elements.loadFile.files?.[0];
    loadProjectFile(file);
    elements.loadFile.value = "";
  });

  elements.canvas.addEventListener("pointerdown", handleCanvasPointerDown);
  elements.canvas.addEventListener("pointermove", handleCanvasPointerMove);
  elements.canvas.addEventListener("pointerup", handleCanvasPointerUp);
  elements.canvas.addEventListener("pointercancel", handleCanvasPointerCancel);
  elements.canvas.addEventListener("pointerleave", handleCanvasPointerLeave);
  elements.canvas.addEventListener("wheel", handleCanvasWheel, {
    passive: false,
  });
  elements.canvas.addEventListener("dblclick", handleCanvasDoubleClick);
  elements.canvas.addEventListener("contextmenu", handleCanvasContextMenu);

  elements.canvas.addEventListener("pointerdown", (event) => {
    if (event.button === 0 && event.pointerType !== "mouse") {
      elements.canvas.setPointerCapture?.(event.pointerId);
    }
  });
}

function init() {
  setTheme(theme, false);
  bindThemeStorage(setTheme);
  rebuildToolCatalog();
  ensureActiveTool();
  buildToolbar();
  bindEvents();
  setSnap(renderer.options.snap);
  updateHistoryButtons();
  updateToolHint();
  renderObjectList();
  renderPropertyPanel();
  updateCursor();
  updateConstraintNotice();
  bootstrapped = true;
  void loadGeometryPlugins();
}

init();
