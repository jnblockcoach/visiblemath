import {
  Scene,
  objectDetail,
  objectLabel,
  objectTypeLabel,
  measurementDisplay,
} from "./model.js";
import {
  add,
  angleAt,
  circumcircle3D,
  dot,
  lineLikeLineIntersection,
  lineLikePlaneIntersection,
  lineLikeSphereIntersections,
  lineLineClosest,
  normalize,
  planeFromPoints,
  planePlaneIntersection,
  planeSphereIntersection,
  rayPlaneIntersection,
  scale,
  sub,
  transformModeLabel,
} from "./math.js";
import { SolidRenderer } from "./render.js";
import { bindThemeStorage, updateThemeColor } from "../shared/theme.js";

const ICONS = {
  eye: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.75"/></svg>`,
  eyeOff: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m3 3 18 18"/><path d="M10.6 6.1A10.4 10.4 0 0 1 12 6c6 0 9.5 6 9.5 6a18 18 0 0 1-3.2 3.9"/><path d="M6.2 7.5C3.9 9.2 2.5 12 2.5 12S6 18 12 18c1.4 0 2.7-.3 3.8-.8"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>`,
  lock: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>`,
  unlock: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 7.4-2"/></svg>`,
  trash: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6.5 7l.8 12.5h9.4L17.5 7"/><path d="M9.5 7V4.5h5V7"/></svg>`,
  moon: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.3 15.4A8.6 8.6 0 0 1 8.6 3.7a8.6 8.6 0 1 0 11.7 11.7Z"/></svg>`,
  sun: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`,
};

const TOOL_GROUPS = [
  {
    id: "draw",
    label: "绘图",
    tools: [
      { id: "select", label: "选择", hint: "点击选择对象；拖动自由点或依附点移动；Shift 多选；空白拖拽旋转视角" },
      { id: "point", label: "点", hint: "点击空白在 z=0 地面创建自由点；点击线、面、球或圆创建依附点" },
      { id: "segment", label: "线段", hint: "依次点击两个点" },
      { id: "line", label: "直线", hint: "依次点击直线经过的两个点" },
      { id: "ray", label: "射线", hint: "先点击起点，再点击射线上一点" },
      { id: "plane", label: "平面", hint: "依次点击三个不共线的点" },
      { id: "sphere", label: "球", hint: "先点击球心，再点击球面上一点" },
      { id: "circle", label: "空间圆", hint: "依次点击三个点，确定一个空间圆" },
    ],
  },
  {
    id: "construct",
    label: "构造",
    tools: [
      { id: "midpoint", label: "中点", hint: "点击线段直接取中点；或依次点击两个点" },
      { id: "intersection", label: "交点", hint: "选择两个对象：线线、线面、线球、面面或面球" },
      { id: "foot", label: "垂足", hint: "选择一个点和一个线 / 平面对象，创建垂足" },
      { id: "parallel-line", label: "平行线", hint: "选择一条线和一个点，创建过该点的平行线" },
      { id: "normal-plane-line", label: "平面垂线", hint: "选择一个平面和一个点，创建过该点且垂直于平面的直线" },
      { id: "parallel-plane", label: "平行平面", hint: "选择一个平面和一个点，创建过该点的平行平面" },
      { id: "perpendicular-plane", label: "垂直平面", hint: "选择一条直线和一个点，创建过该点且垂直于直线的平面" },
      { id: "common-perpendicular", label: "公垂线", hint: "依次选择两条异面直线，创建公垂线段" },
      { id: "cross-section", label: "截面", hint: "选择一个平面和一个多面体，创建平面截面" },
      { id: "regular-tetrahedron", label: "正四面体", hint: "点击中心和基准点，正四面体半径为两点距离" },
      { id: "regular-cube", label: "正方体", hint: "点击中心和基准点，正方体外接球半径为两点距离" },
      { id: "regular-octahedron", label: "正八面体", hint: "点击中心和基准点，正八面体外接球半径为两点距离" },
      { id: "regular-dodecahedron", label: "正十二面体", hint: "点击中心和基准点，正十二面体外接球半径为两点距离" },
      { id: "regular-icosahedron", label: "正二十面体", hint: "点击中心和基准点，正二十面体外接球半径为两点距离" },
      { id: "prism", label: "棱柱", hint: "点击底面中心和底面半径点，再输入边数与高度" },
      { id: "pyramid", label: "棱锥", hint: "点击底面中心、底面半径点和顶点，再输入边数" },
    ],
  },
  {
    id: "transform",
    label: "变换",
    tools: [
      { id: "translate", label: "平移", hint: "先选择对象，再依次点击平移向量起点和终点" },
      { id: "rotate", label: "绕轴旋转", hint: "先选择对象，点击一条线作为旋转轴，再输入旋转角" },
      { id: "reflect-plane", label: "面对称", hint: "先选择对象，再点击一个平面作为对称面" },
      { id: "reflect-point", label: "点对称", hint: "先选择对象，再点击一个点作为对称中心" },
      { id: "homothety", label: "位似", hint: "先选择对象，点击位似中心，再输入位似比" },
    ],
  },
  {
    id: "measure",
    label: "度量",
    tools: [
      { id: "distance", label: "距离", hint: "点击线段测量长度；或依次点击两个点测量距离" },
      { id: "point-plane", label: "点面距", hint: "选择一个点和一个平面，测量点到平面的距离" },
      { id: "angle", label: "空间角", hint: "依次点击三个点 A、B、C，测量 ∠ABC" },
      { id: "line-plane-angle", label: "线面角", hint: "选择一条线和一个平面，测量线面角" },
      { id: "plane-angle", label: "面面角", hint: "依次选择两个平面，测量平面夹角" },
      { id: "radius", label: "半径", hint: "点击一个球，测量球半径" },
      { id: "area", label: "表面积", hint: "点击多面体、球或截面，测量表面积" },
      { id: "volume", label: "体积", hint: "点击多面体或球，测量体积" },
    ],
  },
];

const TOOL_MAP = new Map();
for (const group of TOOL_GROUPS) {
  for (const tool of group.tools) {
    TOOL_MAP.set(tool.id, { ...tool, group: group.id });
  }
}

const elements = {
  themeBtn: document.getElementById("themeBtn"),
  canvas: document.getElementById("solidCanvas"),
  objectList: document.getElementById("objectList"),
  objectCount: document.getElementById("objectCount"),
  propertyPanel: document.getElementById("propertyPanel"),
  toolTabs: document.getElementById("toolTabs"),
  toolRow: document.getElementById("toolRow"),
  toolHint: document.getElementById("toolHint"),
  undoBtn: document.getElementById("undoBtn"),
  redoBtn: document.getElementById("redoBtn"),
  saveBtn: document.getElementById("saveBtn"),
  loadBtn: document.getElementById("loadBtn"),
  exportBtn: document.getElementById("exportBtn"),
  helpBtn: document.getElementById("helpBtn"),
  helpDialog: document.getElementById("helpDialog"),
  resetBtn: document.getElementById("resetBtn"),
  projectionSelect: document.getElementById("projectionSelect"),
  lockedToggle: document.getElementById("lockedToggle"),
  gridToggle: document.getElementById("gridToggle"),
  axesToggle: document.getElementById("axesToggle"),
  hiddenLinesToggle: document.getElementById("hiddenLinesToggle"),
  faceOpacityInput: document.getElementById("faceOpacityInput"),
  loadFile: document.getElementById("loadFile"),
  valueDialog: document.getElementById("valueDialog"),
  valueTitle: document.getElementById("valueTitle"),
  valueForm: document.getElementById("valueForm"),
  valueFields: document.getElementById("valueFields"),
  valueError: document.getElementById("valueError"),
  valueCancel: document.getElementById("valueCancel"),
  toast: document.getElementById("toast"),
};

const scene = new Scene();
const renderer = new SolidRenderer(elements.canvas, scene, {
  projection: "perspective",
  grid: true,
  axes: true,
  hiddenLines: true,
  faceOpacity: 0.24,
  locked: false,
});

let theme =
  document.documentElement.dataset.theme === "dark" ? "dark" : "light";
let activeGroup = "draw";
let activeTool = "select";
let selection = new Set();
let toolState = { points: [], objects: [] };
let undoStack = [];
let redoStack = [];
let propertySnapshot = null;
let dragState = null;
let clickCandidate = null;
let valueResolver = null;
let toastTimer = null;

/* -------------------------------- 基础工具 -------------------------------- */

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

function showToast(message, tone = "info") {
  elements.toast.textContent = message;
  elements.toast.dataset.tone = tone;
  elements.toast.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    elements.toast.classList.remove("is-visible");
  }, 2600);
}

function downloadFile(filename, content, mime = "application/json") {
  const blob =
    content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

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
  renderer.setTheme(theme);
}

/* -------------------------------- 撤销重做 -------------------------------- */

function makeSnapshot() {
  return { scene: scene.serialize(), selection: [...selection] };
}

function pushUndo(snapshot) {
  undoStack.push(snapshot);
  if (undoStack.length > 80) undoStack.shift();
  redoStack = [];
  updateHistoryButtons();
}

function restoreSnapshot(snapshot) {
  resetToolState();
  scene.load(snapshot.scene);
  selection = new Set(
    (snapshot.selection || []).filter((id) => scene.get(id)),
  );
  renderer.sync(scene);
  renderer.setSelection(selection);
  refreshAll();
}

function updateHistoryButtons() {
  elements.undoBtn.disabled = undoStack.length === 0;
  elements.redoBtn.disabled = redoStack.length === 0;
}

function undo() {
  commitPropertyEdit();
  if (undoStack.length === 0) return;
  const current = makeSnapshot();
  const previous = undoStack.pop();
  redoStack.push(current);
  restoreSnapshot(previous);
}

function redo() {
  commitPropertyEdit();
  if (redoStack.length === 0) return;
  const current = makeSnapshot();
  const next = redoStack.pop();
  undoStack.push(current);
  restoreSnapshot(next);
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

/* --------------------------------- 工具栏 -------------------------------- */

function buildToolbar() {
  elements.toolTabs.replaceChildren();
  for (const group of TOOL_GROUPS) {
    const button = makeElement("button", {
      type: "button",
      className: "solid-tool-tab",
      textContent: group.label,
      role: "tab",
      "aria-selected": String(group.id === activeGroup),
    });
    if (group.id === activeGroup) button.classList.add("is-active");
    button.addEventListener("click", () => {
      activeGroup = group.id;
      buildToolbar();
    });
    elements.toolTabs.append(button);
  }

  elements.toolRow.replaceChildren();
  const group = TOOL_GROUPS.find((item) => item.id === activeGroup);
  for (const tool of group.tools) {
    const button = makeElement("button", {
      type: "button",
      className: "solid-tool-btn",
      textContent: tool.label,
      title: tool.hint,
      "aria-pressed": String(tool.id === activeTool),
    });
    if (tool.id === activeTool) button.classList.add("is-active");
    button.addEventListener("click", () => setTool(tool.id));
    elements.toolRow.append(button);
  }
}

function resetToolState() {
  toolState = { points: [], objects: [] };
  updateToolHint();
}

function setTool(id) {
  const tool = TOOL_MAP.get(id);
  if (!tool) return;
  commitPropertyEdit();
  activeGroup = tool.group;
  activeTool = id;
  resetToolState();
  updateToolHint();
  buildToolbar();
}

function updateToolHint() {
  const tool = TOOL_MAP.get(activeTool);
  let text = tool?.hint || "选择工具后，在三维场景中点击开始";
  const pointCount = toolState.points.length;
  const objectCount = toolState.objects.length;
  if (pointCount > 0 || objectCount > 0) {
    text += `（已选 ${pointCount} 个点、${objectCount} 个对象）`;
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
  const before = makeSnapshot();
  scene.remove(list);
  selection = new Set([...selection].filter((id) => scene.get(id)));
  pushUndo(before);
  renderer.sync(scene);
  renderer.setSelection(selection);
  refreshAll();
}

function toggleVisible(object) {
  const before = makeSnapshot();
  object.visible = !object.visible;
  scene.recompute();
  pushUndo(before);
  refreshAll();
}

function toggleLocked(object) {
  const before = makeSnapshot();
  object.locked = !object.locked;
  scene.recompute();
  pushUndo(before);
  refreshAll();
}

function objectPrimaryText(object) {
  if (object.type === "measurement") return measurementDisplay(scene, object);
  return objectLabel(scene, object);
}

function objectSecondaryText(object) {
  const parts = [objectTypeLabel(object)];
  if (object.type !== "measurement") {
    const detail = objectDetail(object);
    if (detail) parts.push(detail);
  }
  if (!object.valid && object.invalidReason) parts.push(object.invalidReason);
  return parts.filter(Boolean).join(" · ");
}

function renderObjectList() {
  const scrollTop = elements.objectList.scrollTop;
  elements.objectList.replaceChildren();
  elements.objectCount.textContent = String(scene.objects.length);
  if (scene.objects.length === 0) {
    const empty = makeElement("li", { className: "solid-empty-state" }, [
      makeElement("div", { className: "solid-empty-icon", textContent: "◇" }),
      makeElement("p", { textContent: "还没有立体几何对象" }),
      makeElement("span", {
        textContent: "选择绘图工具，在三维场景中点击开始。",
      }),
    ]);
    elements.objectList.append(empty);
    elements.objectList.scrollTop = scrollTop;
    return;
  }
  for (const object of scene.objects) {
    const row = makeElement("li", {
      className: "solid-object-row",
      dataset: { id: object.id },
    });
    if (selection.has(object.id)) row.classList.add("is-selected");
    if (!object.visible) row.classList.add("is-hidden");
    if (object.locked) row.classList.add("is-locked");
    if (!object.valid) row.classList.add("is-invalid");
    const color = makeElement("span", { className: "solid-object-color" });
    color.style.background = object.color;
    const main = makeElement("button", {
      type: "button",
      className: "solid-object-main",
      title: "选择对象",
    }, [
      makeElement("span", {
        className: "solid-object-name",
        textContent: objectPrimaryText(object),
      }),
      makeElement("span", {
        className: "solid-object-meta",
        textContent: objectSecondaryText(object),
      }),
    ]);
    main.addEventListener("click", (event) => {
      selectObject(object.id, event.shiftKey);
    });
    const actions = makeElement("div", { className: "solid-object-actions" });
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
  return makeElement("label", { className: "solid-field" }, [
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

function applyColor(objects, value) {
  beginPropertyEdit();
  for (const object of objects) object.color = value;
  renderer.sync(scene);
  renderer.setSelection(selection);
  renderObjectList();
}

function renderPropertyPanel() {
  elements.propertyPanel.replaceChildren();
  const objects = selectionArray();
  if (objects.length === 0) {
    elements.propertyPanel.append(
      makeElement("p", {
        className: "solid-property-hint",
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
  const header = makeElement("div", { className: "solid-property-header" }, [
    makeElement("span", {
      className: "solid-type-pill",
      textContent: objectTypeLabel(object),
    }),
    makeElement("span", {
      className: "solid-property-id",
      textContent: object.id,
    }),
  ]);
  elements.propertyPanel.append(header);

  const labelInput = makeElement("input", {
    type: "text",
    className: "solid-text-input",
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
    renderer.sync(scene);
    renderer.setSelection(selection);
    renderObjectList();
  });
  labelInput.addEventListener("change", () => commitPropertyEdit());
  elements.propertyPanel.append(propertyField("标签", labelInput));

  const detail = objectDetail(object);
  if (detail) {
    elements.propertyPanel.append(
      makeElement("div", {
        className: "solid-property-detail",
        textContent: detail,
      }),
    );
  }
  if (!object.valid && object.invalidReason) {
    elements.propertyPanel.append(
      makeElement("div", {
        className: "solid-property-error",
        textContent: object.invalidReason,
      }),
    );
  }

  const colorInput = makeElement("input", {
    type: "color",
    value: object.color,
    className: "solid-color-input",
    "aria-label": "对象颜色",
  });
  colorInput.addEventListener("input", () => applyColor([object], colorInput.value));
  colorInput.addEventListener("change", () => commitPropertyEdit());
  elements.propertyPanel.append(propertyField("颜色", colorInput));

  if (object.type === "point") {
    const size = makeElement("input", {
      type: "range",
      min: "3",
      max: "12",
      step: "0.5",
      value: String(object.style.pointSize || 7),
      className: "solid-range",
    });
    size.addEventListener("input", () => {
      beginPropertyEdit();
      object.style = { ...object.style, pointSize: Number(size.value) };
      renderer.sync(scene);
      renderer.requestRender();
    });
    size.addEventListener("change", () => commitPropertyEdit());
    elements.propertyPanel.append(propertyField("点大小", size));
  }

  if (object.type === "polyhedron" && object.subtype === "prism") {
    const heightInput = makeNumberInput(object.height, () => {
      const value = Number(heightInput.value);
      if (!Number.isFinite(value) || Math.abs(value) < 1e-6) return;
      const before = makeSnapshot();
      object.height = value;
      scene.recompute();
      pushUndo(before);
      refreshAll();
    });
    elements.propertyPanel.append(propertyField("高度", heightInput));
  }

  const actions = makeElement("div", { className: "solid-property-actions" });
  actions.append(
    makeElement("button", {
      type: "button",
      className: "ghost-btn solid-danger-btn",
      textContent: "删除对象",
      onClick: () => deleteObjects(object.id),
    }),
  );
  elements.propertyPanel.append(actions);
}

function renderMultiProperties(objects) {
  elements.propertyPanel.append(
    makeElement("div", {
      className: "solid-property-detail",
      textContent: `已选择 ${objects.length} 个对象`,
    }),
  );
  const colorInput = makeElement("input", {
    type: "color",
    value: objects[0].color,
    className: "solid-color-input",
    "aria-label": "设置所选对象颜色",
  });
  colorInput.addEventListener("input", () => applyColor(objects, colorInput.value));
  colorInput.addEventListener("change", () => commitPropertyEdit());
  elements.propertyPanel.append(propertyField("颜色", colorInput));
  const actions = makeElement("div", { className: "solid-property-actions" });
  actions.append(
    makeElement("button", {
      type: "button",
      className: "ghost-btn",
      textContent: "隐藏所选",
      onClick: () => {
        const before = makeSnapshot();
        for (const object of objects) object.visible = false;
        scene.recompute();
        pushUndo(before);
        refreshAll();
      },
    }),
    makeElement("button", {
      type: "button",
      className: "ghost-btn",
      textContent: "锁定所选",
      onClick: () => {
        const before = makeSnapshot();
        for (const object of objects) object.locked = true;
        scene.recompute();
        pushUndo(before);
        refreshAll();
      },
    }),
    makeElement("button", {
      type: "button",
      className: "ghost-btn solid-danger-btn",
      textContent: "删除所选",
      onClick: () => deleteObjects(objects.map((object) => object.id)),
    }),
  );
  elements.propertyPanel.append(actions);
}

/* --------------------------------- 提交操作 ------------------------------- */

function refreshAll() {
  renderer.sync(scene);
  renderer.setSelection(selection);
  renderObjectList();
  renderPropertyPanel();
  updateToolHint();
  updateHistoryButtons();
}

function commitObject(object, { select = true, validate = true } = {}) {
  const before = makeSnapshot();
  const added = scene.add(object, false);
  scene.recompute();
  if (validate && !added.valid) {
    const reason = added.invalidReason || "无法创建该对象";
    scene.remove(added.id);
    scene.recompute();
    renderer.sync(scene);
    showToast(reason, "error");
    return null;
  }
  if (select) selection = new Set([added.id]);
  pushUndo(before);
  refreshAll();
  return added;
}

function commitObjects(objects, { selectIds = null, validate = true } = {}) {
  const before = makeSnapshot();
  const added = objects.map((object) => scene.add(object, false));
  scene.recompute();
  if (validate && added.some((object) => !object.valid)) {
    const invalid = added.find((object) => !object.valid);
    const reason = invalid?.invalidReason || "无法创建对象";
    for (const object of added) scene.remove(object.id);
    scene.recompute();
    renderer.sync(scene);
    showToast(reason, "error");
    return null;
  }
  if (selectIds) selection = new Set(selectIds(added));
  pushUndo(before);
  refreshAll();
  return added;
}

function addFreePoint(point, { select = false } = {}) {
  const before = makeSnapshot();
  const added = scene.add(
    {
      type: "point",
      subtype: "free",
      x: point.x,
      y: point.y,
      z: point.z,
    },
    false,
  );
  scene.recompute();
  if (select) selection = new Set([added.id]);
  pushUndo(before);
  refreshAll();
  return added;
}

/* -------------------------------- 交互辅助 -------------------------------- */

function pickAt(event) {
  return renderer.pickObject(event.clientX, event.clientY);
}

function groundPointFromEvent(event) {
  const ray = renderer.getRay(event.clientX, event.clientY);
  if (!ray) return null;
  let point = null;
  if (Math.abs(ray.direction.z) > 1e-7) {
    const t = -ray.origin.z / ray.direction.z;
    if (t > 0) {
      point = add(ray.origin, scale(ray.direction, t));
    }
  }
  if (!point) {
    const view = renderer.getView();
    const target = view
      ? { x: view.target[0], y: view.target[1], z: view.target[2] }
      : { x: 0, y: 0, z: 0 };
    const direction = renderer.getViewDirection();
    point =
      rayPlaneIntersection(
        ray.origin,
        ray.direction,
        target,
        direction,
      ) || target;
  }
  return point;
}

function createAttachedPoint(parent, event, pick) {
  const ray = renderer.getRay(event.clientX, event.clientY);
  if (!ray) return null;
  if (["segment", "line", "ray"].includes(parent.type)) {
    const closest = lineLineClosest(
      ray.origin,
      add(ray.origin, ray.direction),
      parent.a,
      parent.b,
    );
    if (!closest) return null;
    let t = closest.s;
    if (!Number.isFinite(t)) return null;
    if (parent.type === "segment") t = Math.max(0, Math.min(1, t));
    if (parent.type === "ray") t = Math.max(0, t);
    return addFreePointOnObject({
      type: "point",
      subtype: "on-object",
      parentId: parent.id,
      param: t,
    });
  }
  if (parent.type === "plane") {
    let point =
      rayPlaneIntersection(
        ray.origin,
        ray.direction,
        parent.origin,
        parent.normal,
      ) || pick?.point;
    if (!point) return null;
    const u = dot(sub(point, parent.origin), parent.u);
    const v = dot(sub(point, parent.origin), parent.v);
    return addFreePointOnObject({
      type: "point",
      subtype: "on-object",
      parentId: parent.id,
      u,
      v,
    });
  }
  if (parent.type === "sphere") {
    const point = pick?.point;
    if (!point) return null;
    const dir = normalize(sub(point, parent.center));
    if (!dir) return null;
    return addFreePointOnObject({
      type: "point",
      subtype: "on-object",
      parentId: parent.id,
      dir,
    });
  }
  if (parent.type === "circle") {
    const point =
      pick?.point ||
      rayPlaneIntersection(
        ray.origin,
        ray.direction,
        parent.center,
        parent.normal,
      );
    if (!point) return null;
    const angle = Math.atan2(
      dot(sub(point, parent.center), parent.v),
      dot(sub(point, parent.center), parent.u),
    );
    return addFreePointOnObject({
      type: "point",
      subtype: "on-object",
      parentId: parent.id,
      param: angle,
    });
  }
  return null;
}

function addFreePointOnObject(object) {
  const before = makeSnapshot();
  const added = scene.add(object, false);
  scene.recompute();
  if (!added.valid) {
    scene.remove(added.id);
    scene.recompute();
    renderer.sync(scene);
    showToast(added.invalidReason || "无法创建依附点", "error");
    return null;
  }
  pushUndo(before);
  refreshAll();
  return added;
}

function getOrCreatePoint(event, { select = false } = {}) {
  const pick = pickAt(event);
  if (pick?.object?.type === "point") return pick.object;
  if (
    pick?.object &&
    ["segment", "line", "ray", "plane", "sphere", "circle"].includes(
      pick.object.type,
    )
  ) {
    return createAttachedPoint(pick.object, event, pick);
  }
  const point = groundPointFromEvent(event);
  if (!point) return null;
  return addFreePoint(point, { select });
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
}

function pushPendingObject(object) {
  if (!object) return;
  toolState.objects.push(object.id);
  updateToolHint();
}

function resetAndUpdate() {
  resetToolState();
  updateToolHint();
}

/* -------------------------------- 几何辅助 -------------------------------- */

function isLineLike(object) {
  return Boolean(object && ["segment", "line", "ray"].includes(object.type));
}

function isPlane(object) {
  return object?.type === "plane";
}

function isSphere(object) {
  return object?.type === "sphere";
}

function isSolid(object) {
  return object?.type === "polyhedron";
}

function applyTransformToSelection(transform) {
  const sources = selectionArray().filter((object) =>
    [
      "point",
      "segment",
      "line",
      "ray",
      "plane",
      "sphere",
      "circle",
      "polyhedron",
    ].includes(object.type),
  );
  if (sources.length === 0) {
    showToast("请先选择可变换的对象。", "error");
    return;
  }
  const transformed = sources.map((object) => ({
    type: object.type,
    subtype: object.type === "point" ? "transformed" : "transformed",
    sourceId: object.id,
    transform,
    color: object.color,
  }));
  const before = makeSnapshot();
  const added = scene.addMany(transformed);
  selection = new Set(added.map((object) => object.id));
  pushUndo(before);
  resetToolState();
  setTool("select");
  renderer.sync(scene);
  renderer.setSelection(selection);
  refreshAll();
  showToast(`${transformModeLabel(transform)}完成。`);
}

/* -------------------------------- 工具点击 -------------------------------- */

async function handlePointAndObjectClick(event, { accept, create, message }) {
  const pick = pickAt(event);
  if (pick?.object && accept.includes(pick.object.type)) {
    toolState.objects = [pick.object.id];
    if (toolState.points.length > 0) {
      const point = scene.get(toolState.points[0]);
      const object = scene.get(toolState.objects[0]);
      create(point, object);
      resetAndUpdate();
    } else {
      updateToolHint();
    }
    return;
  }
  if (pick?.object && pick.object.type !== "point") {
    showToast(message || "请选择正确的对象类型。", "error");
    return;
  }
  const point = getOrCreatePoint(event);
  if (!point) return;
  toolState.points = [point.id];
  if (toolState.objects.length > 0) {
    const object = scene.get(toolState.objects[0]);
    create(point, object);
    resetAndUpdate();
  } else {
    updateToolHint();
  }
}

function createIntersection(a, b) {
  if (isLineLike(a) && isLineLike(b)) {
    const point = lineLikeLineIntersection(a, b);
    if (!point) {
      showToast("两线在线段/射线范围内没有交点。", "error");
      return;
    }
    commitObject({
      type: "point",
      subtype: "intersection",
      objectIds: [a.id, b.id],
      branch: 0,
    });
    return;
  }
  if (isLineLike(a) && isPlane(b)) {
    const point = lineLikePlaneIntersection(a, b);
    if (!point) {
      showToast("线在范围内与平面没有交点。", "error");
      return;
    }
    commitObject({
      type: "point",
      subtype: "intersection",
      objectIds: [a.id, b.id],
      branch: 0,
    });
    return;
  }
  if (isPlane(a) && isLineLike(b)) {
    const point = lineLikePlaneIntersection(b, a);
    if (!point) {
      showToast("线在范围内与平面没有交点。", "error");
      return;
    }
    commitObject({
      type: "point",
      subtype: "intersection",
      objectIds: [a.id, b.id],
      branch: 0,
    });
    return;
  }
  if ((isLineLike(a) && isSphere(b)) || (isSphere(a) && isLineLike(b))) {
    const line = isLineLike(a) ? a : b;
    const sphere = isSphere(a) ? a : b;
    const points = lineLikeSphereIntersections(
      line,
      sphere.center,
      sphere.radius,
    );
    if (points.length === 0) {
      showToast("直线与球没有交点。", "error");
      return;
    }
    const objects = points.map((_, branch) => ({
      type: "point",
      subtype: "intersection",
      objectIds: [line.id, sphere.id],
      branch,
    }));
    if (objects.length === 1) {
      commitObject(objects[0]);
    } else {
      commitObjects(objects, {
        selectIds: (added) => added.map((object) => object.id),
      });
    }
    return;
  }
  if (isPlane(a) && isPlane(b)) {
    const intersection = planePlaneIntersection(a, b);
    if (!intersection) {
      showToast("两平面平行或重合，没有交线。", "error");
      return;
    }
    commitObject({
      type: "line",
      subtype: "plane-plane",
      planeIds: [a.id, b.id],
    });
    return;
  }
  if ((isPlane(a) && isSphere(b)) || (isSphere(a) && isPlane(b))) {
    const plane = isPlane(a) ? a : b;
    const sphere = isSphere(a) ? a : b;
    const intersection = planeSphereIntersection(
      plane,
      sphere.center,
      sphere.radius,
    );
    if (!intersection || intersection.radius < 1e-6) {
      showToast("平面与球没有形成截口圆。", "error");
      return;
    }
    commitObject({
      type: "circle",
      subtype: "plane-sphere",
      planeId: plane.id,
      sphereId: sphere.id,
    });
    return;
  }
  showToast("这两个对象暂不支持求交。", "error");
}

async function handleToolClick(event) {
  const pick = pickAt(event);
  switch (activeTool) {
    case "point": {
      const point = getOrCreatePoint(event, { select: true });
      if (point) selectObject(point.id);
      return;
    }
    case "segment":
    case "line":
    case "ray": {
      const point = getOrCreatePoint(event);
      if (!point) return;
      if (toolState.points.length === 0) {
        pushPendingPoint(point);
        return;
      }
      const first = pointsFromPending()[0];
      if (!first || first.id === point.id) {
        showToast("请选择另一个点。", "error");
        return;
      }
      commitObject({
        type: activeTool,
        subtype: "two-points",
        pointIds: [first.id, point.id],
      });
      resetAndUpdate();
      return;
    }
    case "plane": {
      const point = getOrCreatePoint(event);
      if (!point) return;
      if (toolState.points.includes(point.id)) {
        showToast("请选择不同的点。", "error");
        return;
      }
      pushPendingPoint(point);
      if (toolState.points.length === 3) {
        const points = pointsFromPending();
        if (!planeFromPoints(points[0], points[1], points[2])) {
          showToast("三点共线，无法确定平面。", "error");
          resetAndUpdate();
          return;
        }
        commitObject({
          type: "plane",
          subtype: "three-points",
          pointIds: points.map((item) => item.id),
        });
        resetAndUpdate();
      }
      return;
    }
    case "sphere": {
      const point = getOrCreatePoint(event);
      if (!point) return;
      if (toolState.points.length === 0) {
        pushPendingPoint(point);
        return;
      }
      const center = pointsFromPending()[0];
      if (!center || center.id === point.id) {
        showToast("球心与球上点不能重合。", "error");
        return;
      }
      commitObject({
        type: "sphere",
        subtype: "center-point",
        centerId: center.id,
        radiusPointId: point.id,
      });
      resetAndUpdate();
      return;
    }
    case "circle": {
      const point = getOrCreatePoint(event);
      if (!point) return;
      if (toolState.points.includes(point.id)) {
        showToast("请选择三个不同的点。", "error");
        return;
      }
      pushPendingPoint(point);
      if (toolState.points.length === 3) {
        const points = pointsFromPending();
        if (!circumcircle3D(points[0], points[1], points[2])) {
          showToast("三点共线，无法确定空间圆。", "error");
          resetAndUpdate();
          return;
        }
        commitObject({
          type: "circle",
          subtype: "three-points",
          pointIds: points.map((item) => item.id),
        });
        resetAndUpdate();
      }
      return;
    }
    case "midpoint": {
      if (
        toolState.points.length === 0 &&
        pick?.object &&
        isLineLike(pick.object) &&
        pick.object.pointIds?.length === 2
      ) {
        commitObject({
          type: "point",
          subtype: "midpoint",
          pointIds: [...pick.object.pointIds],
        });
        resetAndUpdate();
        return;
      }
      const point = getOrCreatePoint(event);
      if (!point) return;
      if (toolState.points.length === 0) {
        pushPendingPoint(point);
        return;
      }
      const first = pointsFromPending()[0];
      if (!first || first.id === point.id) {
        showToast("请选择两个不同的点。", "error");
        return;
      }
      commitObject({
        type: "point",
        subtype: "midpoint",
        pointIds: [first.id, point.id],
      });
      resetAndUpdate();
      return;
    }
    case "intersection": {
      if (
        !pick?.object ||
        pick.object.type === "point" ||
        pick.object.type === "measurement"
      ) {
        showToast("请选择线、平面或球。", "error");
        return;
      }
      if (toolState.objects.length === 0) {
        pushPendingObject(pick.object);
        return;
      }
      const first = objectsFromPending()[0];
      if (!first || first.id === pick.object.id) {
        showToast("请选择两个不同的对象。", "error");
        return;
      }
      createIntersection(first, pick.object);
      resetAndUpdate();
      return;
    }
    case "foot": {
      await handlePointAndObjectClick(event, {
        accept: ["segment", "line", "ray", "plane"],
        message: "请选择点、直线或平面。",
        create: (point, target) =>
          commitObject({
            type: "point",
            subtype: "foot",
            pointId: point.id,
            targetId: target.id,
          }),
      });
      return;
    }
    case "parallel-line": {
      await handlePointAndObjectClick(event, {
        accept: ["segment", "line", "ray"],
        message: "请选择直线和一个点。",
        create: (point, line) =>
          commitObject({
            type: "line",
            subtype: "parallel",
            lineId: line.id,
            pointId: point.id,
          }),
      });
      return;
    }
    case "normal-plane-line": {
      await handlePointAndObjectClick(event, {
        accept: ["plane"],
        message: "请选择一个平面和一个点。",
        create: (point, plane) =>
          commitObject({
            type: "line",
            subtype: "normal-plane",
            planeId: plane.id,
            pointId: point.id,
          }),
      });
      return;
    }
    case "parallel-plane": {
      await handlePointAndObjectClick(event, {
        accept: ["plane"],
        message: "请选择一个平面和一个点。",
        create: (point, plane) =>
          commitObject({
            type: "plane",
            subtype: "parallel",
            planeId: plane.id,
            pointId: point.id,
          }),
      });
      return;
    }
    case "perpendicular-plane": {
      await handlePointAndObjectClick(event, {
        accept: ["segment", "line", "ray"],
        message: "请选择一条直线和一个点。",
        create: (point, line) =>
          commitObject({
            type: "plane",
            subtype: "perpendicular-line",
            lineId: line.id,
            pointId: point.id,
          }),
      });
      return;
    }
    case "common-perpendicular": {
      if (!pick?.object || !isLineLike(pick.object)) {
        showToast("请选择一条直线。", "error");
        return;
      }
      if (toolState.objects.length === 0) {
        pushPendingObject(pick.object);
        return;
      }
      const first = objectsFromPending()[0];
      if (!first || first.id === pick.object.id) {
        showToast("请选择两条不同的直线。", "error");
        return;
      }
      const closest = lineLineClosest(
        first.a,
        first.b,
        pick.object.a,
        pick.object.b,
      );
      if (!closest) {
        showToast("无法计算公垂线。", "error");
        resetAndUpdate();
        return;
      }
      if (closest.parallel) {
        showToast("两直线平行，公垂线不唯一。", "error");
        resetAndUpdate();
        return;
      }
      if (closest.distance < 1e-6) {
        showToast("两直线相交，不需要公垂线。", "error");
        resetAndUpdate();
        return;
      }
      const pA = {
        type: "point",
        subtype: "closest",
        lineIds: [first.id, pick.object.id],
        branch: 0,
      };
      const pB = {
        type: "point",
        subtype: "closest",
        lineIds: [first.id, pick.object.id],
        branch: 1,
      };
      const before = makeSnapshot();
      const addedA = scene.add(pA, false);
      const addedB = scene.add(pB, false);
      const segment = scene.add(
        {
          type: "segment",
          subtype: "two-points",
          pointIds: [addedA.id, addedB.id],
        },
        false,
      );
      scene.recompute();
      selection = new Set([segment.id, addedA.id, addedB.id]);
      pushUndo(before);
      resetAndUpdate();
      renderer.sync(scene);
      renderer.setSelection(selection);
      refreshAll();
      return;
    }
    case "cross-section": {
      if (!pick?.object || (!isPlane(pick.object) && !isSolid(pick.object))) {
        showToast("请选择一个平面和一个多面体。", "error");
        return;
      }
      if (toolState.objects.length === 0) {
        pushPendingObject(pick.object);
        return;
      }
      const first = objectsFromPending()[0];
      if (!first || first.id === pick.object.id) {
        showToast("请选择两个不同的对象。", "error");
        return;
      }
      if (
        !(isPlane(first) && isSolid(pick.object)) &&
        !(isSolid(first) && isPlane(pick.object))
      ) {
        showToast("截面需要一个平面和一个多面体。", "error");
        resetAndUpdate();
        return;
      }
      const plane = isPlane(first) ? first : pick.object;
      const solid = isSolid(first) ? first : pick.object;
      commitObject({
        type: "section",
        planeId: plane.id,
        polyhedronId: solid.id,
      });
      resetAndUpdate();
      return;
    }
    case "regular-tetrahedron":
    case "regular-cube":
    case "regular-octahedron":
    case "regular-dodecahedron":
    case "regular-icosahedron": {
      const point = getOrCreatePoint(event);
      if (!point) return;
      if (toolState.points.length === 0) {
        pushPendingPoint(point);
        return;
      }
      const center = pointsFromPending()[0];
      if (!center || center.id === point.id) {
        showToast("中心和基准点不能重合。", "error");
        return;
      }
      const shape = {
        "regular-tetrahedron": "tetrahedron",
        "regular-cube": "cube",
        "regular-octahedron": "octahedron",
        "regular-dodecahedron": "dodecahedron",
        "regular-icosahedron": "icosahedron",
      }[activeTool];
      commitObject({
        type: "polyhedron",
        subtype: "regular",
        shape,
        centerId: center.id,
        scalePointId: point.id,
      });
      resetAndUpdate();
      return;
    }
    case "prism": {
      const point = getOrCreatePoint(event);
      if (!point) return;
      if (toolState.points.length === 0) {
        pushPendingPoint(point);
        return;
      }
      const center = pointsFromPending()[0];
      if (!center || center.id === point.id) {
        showToast("底面中心和半径点不能重合。", "error");
        return;
      }
      const result = await askValues("棱柱", [
        { key: "sides", label: "底面边数", value: 4, min: 3, max: 24, step: 1 },
        { key: "height", label: "高度", value: 3, step: 0.1 },
      ]);
      if (!result) {
        resetAndUpdate();
        return;
      }
      commitObject({
        type: "polyhedron",
        subtype: "prism",
        centerId: center.id,
        radiusPointId: point.id,
        sides: Math.round(result.sides),
        height: result.height,
      });
      resetAndUpdate();
      return;
    }
    case "pyramid": {
      const point = getOrCreatePoint(event);
      if (!point) return;
      if (toolState.points.includes(point.id)) {
        showToast("请选择不同的点。", "error");
        return;
      }
      pushPendingPoint(point);
      if (toolState.points.length === 3) {
        const [center, radiusPoint, apex] = pointsFromPending();
        const result = await askValues("棱锥", [
          { key: "sides", label: "底面边数", value: 4, min: 3, max: 24, step: 1 },
        ]);
        if (!result) {
          resetAndUpdate();
          return;
        }
        commitObject({
          type: "polyhedron",
          subtype: "pyramid",
          centerId: center.id,
          radiusPointId: radiusPoint.id,
          apexId: apex.id,
          sides: Math.round(result.sides),
        });
        resetAndUpdate();
      }
      return;
    }
    case "translate": {
      if (selection.size === 0) {
        showToast("请先选择要平移的对象。", "error");
        return;
      }
      const point = getOrCreatePoint(event);
      if (!point) return;
      if (toolState.points.length === 0) {
        pushPendingPoint(point);
        return;
      }
      const from = pointsFromPending()[0];
      if (!from || from.id === point.id) {
        showToast("平移向量不能为零。", "error");
        return;
      }
      applyTransformToSelection({
        type: "translate",
        fromPointId: from.id,
        toPointId: point.id,
      });
      return;
    }
    case "rotate": {
      if (selection.size === 0) {
        showToast("请先选择要旋转的对象。", "error");
        return;
      }
      if (!pick?.object || !isLineLike(pick.object)) {
        showToast("请点击一条线作为旋转轴。", "error");
        return;
      }
      const result = await askValues("绕轴旋转", [
        { key: "angle", label: "旋转角（度）", value: 90, step: 1 },
      ]);
      if (!result) {
        resetAndUpdate();
        return;
      }
      applyTransformToSelection({
        type: "rotate",
        axisObjectId: pick.object.id,
        angle: (result.angle * Math.PI) / 180,
      });
      return;
    }
    case "reflect-plane": {
      if (selection.size === 0) {
        showToast("请先选择要变换的对象。", "error");
        return;
      }
      if (!pick?.object || !isPlane(pick.object)) {
        showToast("请点击一个平面作为对称面。", "error");
        return;
      }
      applyTransformToSelection({
        type: "reflect-plane",
        planeId: pick.object.id,
      });
      return;
    }
    case "reflect-point": {
      if (selection.size === 0) {
        showToast("请先选择要变换的对象。", "error");
        return;
      }
      if (!pick?.object || pick.object.type !== "point") {
        showToast("请点击一个点作为对称中心。", "error");
        return;
      }
      applyTransformToSelection({
        type: "reflect-point",
        pointId: pick.object.id,
      });
      return;
    }
    case "homothety": {
      if (selection.size === 0) {
        showToast("请先选择要变换的对象。", "error");
        return;
      }
      const center = getOrCreatePoint(event);
      if (!center) return;
      const result = await askValues("位似", [
        { key: "ratio", label: "位似比", value: 2, step: 0.1 },
      ]);
      if (!result) {
        resetAndUpdate();
        return;
      }
      if (!result.ratio) {
        showToast("位似比不能为 0。", "error");
        resetAndUpdate();
        return;
      }
      applyTransformToSelection({
        type: "homothety",
        centerId: center.id,
        ratio: result.ratio,
      });
      return;
    }
    case "distance": {
      if (
        toolState.points.length === 0 &&
        pick?.object &&
        pick.object.type === "segment"
      ) {
        commitObject({
          type: "measurement",
          kind: "distance",
          refs: [pick.object.id],
        });
        resetAndUpdate();
        return;
      }
      const point = getOrCreatePoint(event);
      if (!point) return;
      if (toolState.points.length === 0) {
        pushPendingPoint(point);
        return;
      }
      const first = pointsFromPending()[0];
      if (!first || first.id === point.id) {
        showToast("请选择两个不同的点。", "error");
        return;
      }
      commitObject({
        type: "measurement",
        kind: "distance",
        refs: [first.id, point.id],
      });
      resetAndUpdate();
      return;
    }
    case "point-plane": {
      await handlePointAndObjectClick(event, {
        accept: ["plane"],
        message: "请选择一个点和一个平面。",
        create: (point, plane) =>
          commitObject({
            type: "measurement",
            kind: "point-plane",
            refs: [point.id, plane.id],
          }),
      });
      return;
    }
    case "angle": {
      const point = getOrCreatePoint(event);
      if (!point) return;
      if (toolState.points.includes(point.id)) {
        showToast("请选择不同的点。", "error");
        return;
      }
      pushPendingPoint(point);
      if (toolState.points.length === 3) {
        const points = pointsFromPending();
        if (angleAt(points[0], points[1], points[2]) === null) {
          showToast("角退化，请重新选择。", "error");
          resetAndUpdate();
          return;
        }
        commitObject({
          type: "measurement",
          kind: "angle",
          refs: points.map((item) => item.id),
        });
        resetAndUpdate();
      }
      return;
    }
    case "line-plane-angle": {
      const current = pick?.object;
      if (!current) {
        showToast("请选择一条线和平面。", "error");
        return;
      }
      const stored = objectsFromPending()[0];
      if (!stored) {
        if (!isLineLike(current) && !isPlane(current)) {
          showToast("请选择一条线或平面。", "error");
          return;
        }
        pushPendingObject(current);
        return;
      }
      const firstLine = isLineLike(stored) ? stored : null;
      const firstPlane = isPlane(stored) ? stored : null;
      const line = firstLine || (isLineLike(current) ? current : null);
      const plane = firstPlane || (isPlane(current) ? current : null);
      if (!line || !plane || line.id === plane.id) {
        showToast("需要一个线对象和一个平面对象。", "error");
        return;
      }
      commitObject({
        type: "measurement",
        kind: "line-plane-angle",
        refs: [line.id, plane.id],
      });
      resetAndUpdate();
      return;
    }
    case "plane-angle": {
      if (!pick?.object || !isPlane(pick.object)) {
        showToast("请选择一个平面。", "error");
        return;
      }
      if (toolState.objects.length === 0) {
        pushPendingObject(pick.object);
        return;
      }
      const first = objectsFromPending()[0];
      if (!first || first.id === pick.object.id) {
        showToast("请选择两个不同的平面。", "error");
        return;
      }
      commitObject({
        type: "measurement",
        kind: "plane-angle",
        refs: [first.id, pick.object.id],
      });
      resetAndUpdate();
      return;
    }
    case "radius": {
      if (!pick?.object || !isSphere(pick.object)) {
        showToast("请点击一个球。", "error");
        return;
      }
      commitObject({
        type: "measurement",
        kind: "radius",
        refs: [pick.object.id],
      });
      resetAndUpdate();
      return;
    }
    case "area": {
      if (
        !pick?.object ||
        !["polyhedron", "sphere", "section"].includes(pick.object.type)
      ) {
        showToast("请点击一个多面体、球或截面。", "error");
        return;
      }
      commitObject({
        type: "measurement",
        kind: "area",
        refs: [pick.object.id],
      });
      resetAndUpdate();
      return;
    }
    case "volume": {
      if (
        !pick?.object ||
        !["polyhedron", "sphere"].includes(pick.object.type)
      ) {
        showToast("请点击一个多面体或球。", "error");
        return;
      }
      commitObject({
        type: "measurement",
        kind: "volume",
        refs: [pick.object.id],
      });
      resetAndUpdate();
      return;
    }
    default:
      return;
  }
}

/* --------------------------------- 画布交互 -------------------------------- */

function handleSceneClick(event) {
  if (activeTool === "select") {
    const pick = pickAt(event);
    if (pick?.object) {
      selectObject(pick.objectId, event.shiftKey);
    } else if (!event.shiftKey) {
      clearSelection();
    }
    return;
  }
  void Promise.resolve(handleToolClick(event)).catch((error) => {
    showToast(error?.message || "操作失败。", "error");
  });
}

function isDraggablePoint(point) {
  return (
    point?.type === "point" &&
    ["free", "on-object"].includes(point.subtype) &&
    !point.locked
  );
}

function startPointDrag(event, pick) {
  const point = pick.object;
  selectObject(point.id, event.shiftKey);
  if (selection.has(point.id) === false && event.shiftKey) return;
  if (!selection.has(point.id)) selection = new Set([point.id]);
  dragState = {
    pointId: point.id,
    before: makeSnapshot(),
    origin: { x: point.x, y: point.y, z: point.z },
    viewDirection: renderer.getViewDirection(),
    moved: false,
    pointerId: event.pointerId,
  };
  renderer.controls.enabled = false;
  elements.canvas.setPointerCapture?.(event.pointerId);
  renderer.setSelection(selection);
}

function handleDragMove(event) {
  if (!dragState || event.pointerId !== dragState.pointerId) return;
  const point = scene.get(dragState.pointId);
  if (!point) return;
  const ray = renderer.getRay(event.clientX, event.clientY);
  if (!ray) return;

  if (point.subtype === "free") {
    const target = rayPlaneIntersection(
      ray.origin,
      ray.direction,
      dragState.origin,
      dragState.viewDirection,
    );
    if (!target) return;
    point.x = target.x;
    point.y = target.y;
    point.z = target.z;
  } else if (point.subtype === "on-object") {
    const parent = scene.get(point.parentId);
    if (!parent?.valid) return;
    if (isLineLike(parent)) {
      const closest = lineLineClosest(
        ray.origin,
        add(ray.origin, ray.direction),
        parent.a,
        parent.b,
      );
      if (!closest) return;
      let t = closest.s;
      if (parent.type === "segment") t = Math.max(0, Math.min(1, t));
      else if (parent.type === "ray") t = Math.max(0, t);
      point.param = t;
    } else if (parent.type === "plane") {
      const target = rayPlaneIntersection(
        ray.origin,
        ray.direction,
        parent.origin,
        parent.normal,
      );
      if (!target) return;
      point.u = dot(sub(target, parent.origin), parent.u);
      point.v = dot(sub(target, parent.origin), parent.v);
    } else if (parent.type === "sphere") {
      const target = rayPlaneIntersection(
        ray.origin,
        ray.direction,
        { x: point.x, y: point.y, z: point.z },
        dragState.viewDirection,
      );
      if (!target) return;
      const dir = normalize(sub(target, parent.center));
      if (!dir) return;
      point.dir = { x: dir.x, y: dir.y, z: dir.z };
    } else if (parent.type === "circle") {
      const target = rayPlaneIntersection(
        ray.origin,
        ray.direction,
        parent.center,
        parent.normal,
      );
      if (!target) return;
      point.param = Math.atan2(
        dot(sub(target, parent.center), parent.v),
        dot(sub(target, parent.center), parent.u),
      );
    }
  }

  scene.recompute();
  dragState.moved = true;
  renderer.sync(scene);
  renderer.setSelection(selection);
}

function finishPointDrag() {
  if (!dragState) return;
  const state = dragState;
  dragState = null;
  renderer.controls.enabled = !renderer.getOptions().locked;
  if (state.moved) {
    pushUndo(state.before);
    renderer.sync(scene);
    renderer.setSelection(selection);
    renderObjectList();
    renderPropertyPanel();
    updateHistoryButtons();
  }
}

function bindCanvasEvents() {
  const canvas = elements.canvas;
  const parent = canvas.parentElement;

  parent.addEventListener(
    "pointerdown",
    (event) => {
      if (activeTool !== "select" || event.button !== 0) return;
      const pick = pickAt(event);
      if (!pick?.object || pick.object.type !== "point") return;
      if (!isDraggablePoint(pick.object)) return;
      event.stopImmediatePropagation();
      event.preventDefault();
      startPointDrag(event, pick);
    },
    { capture: true },
  );

  canvas.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    clickCandidate = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
    };
  });

  window.addEventListener("pointermove", (event) => {
    if (dragState) {
      if (event.pointerId !== dragState.pointerId) return;
      event.preventDefault();
      handleDragMove(event);
    }
  });

  window.addEventListener(
    "pointerup",
    (event) => {
      if (dragState) {
        if (event.pointerId === dragState.pointerId) finishPointDrag();
        clickCandidate = null;
        return;
      }
      if (!clickCandidate || clickCandidate.pointerId !== event.pointerId) {
        return;
      }
      const distance = Math.hypot(
        event.clientX - clickCandidate.x,
        event.clientY - clickCandidate.y,
      );
      clickCandidate = null;
      if (distance <= 6 && event.button === 0) {
        handleSceneClick(event);
      }
    },
    { capture: true },
  );

  window.addEventListener("pointercancel", () => {
    if (dragState) {
      const snapshot = dragState.before;
      dragState = null;
      renderer.controls.enabled = !renderer.getOptions().locked;
      restoreSnapshot(snapshot);
    }
    clickCandidate = null;
  });

  canvas.addEventListener("contextmenu", (event) => event.preventDefault());
}

/* -------------------------------- 视图与文件 ------------------------------- */

function syncViewControls() {
  const options = renderer.getOptions();
  elements.projectionSelect.value = options.projection || "perspective";
  elements.lockedToggle.checked = Boolean(options.locked);
  elements.gridToggle.checked = options.grid !== false;
  elements.axesToggle.checked = options.axes !== false;
  elements.hiddenLinesToggle.checked = options.hiddenLines !== false;
  elements.faceOpacityInput.value = String(
    Math.round((Number(options.faceOpacity) || 0.24) * 100),
  );
}

function saveProject() {
  const data = scene.serialize({
    view: renderer.getView(),
    options: renderer.getOptions(),
  });
  downloadFile(
    "visiblemath-solid-geometry.json",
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
      const before = makeSnapshot();
      resetToolState();
      scene.load(data);
      selection.clear();
      if (data.view) renderer.setView(data.view);
      if (data.options) renderer.setOptions(data.options);
      syncViewControls();
      pushUndo(before);
      renderer.sync(scene);
      renderer.setSelection(selection);
      refreshAll();
      showToast("工程已载入。");
    } catch (error) {
      showToast(`载入失败：${error.message || "文件格式无效"}`, "error");
    }
  });
  reader.readAsText(file);
}

function exportPNG() {
  const dataUrl = renderer.exportPNG();
  if (!dataUrl) {
    showToast("当前环境无法导出 PNG。", "error");
    return;
  }
  const anchor = document.createElement("a");
  anchor.href = dataUrl;
  anchor.download = "visiblemath-solid-geometry.png";
  anchor.click();
  showToast("PNG 已导出。");
}

/* --------------------------------- 数值弹窗 -------------------------------- */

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
    elements.valueError.hidden = true;
    elements.valueError.textContent = "";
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
      elements.valueFields.append(
        makeElement("label", { className: "solid-field" }, [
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

function completeValueDialog(values) {
  const resolver = valueResolver;
  valueResolver = null;
  if (elements.valueDialog.open) elements.valueDialog.close();
  resolver?.(values);
}

/* --------------------------------- 事件绑定 -------------------------------- */

function bindEvents() {
  elements.themeBtn.addEventListener("click", () => {
    applyTheme(theme === "dark" ? "light" : "dark");
  });
  elements.undoBtn.addEventListener("click", undo);
  elements.redoBtn.addEventListener("click", redo);
  elements.saveBtn.addEventListener("click", saveProject);
  elements.loadBtn.addEventListener("click", () => elements.loadFile.click());
  elements.exportBtn.addEventListener("click", exportPNG);
  elements.resetBtn.addEventListener("click", () => renderer.resetView());
  elements.helpBtn.addEventListener("click", () => elements.helpDialog.showModal());
  elements.helpDialog.addEventListener("click", (event) => {
    if (event.target === elements.helpDialog) elements.helpDialog.close();
  });
  elements.loadFile.addEventListener("change", () => {
    const file = elements.loadFile.files?.[0];
    loadProjectFile(file);
    elements.loadFile.value = "";
  });

  elements.projectionSelect.addEventListener("change", () => {
    renderer.setOptions({ projection: elements.projectionSelect.value });
    syncViewControls();
  });
  elements.lockedToggle.addEventListener("change", () => {
    renderer.setOptions({ locked: elements.lockedToggle.checked });
  });
  elements.gridToggle.addEventListener("change", () => {
    renderer.setOptions({ grid: elements.gridToggle.checked });
  });
  elements.axesToggle.addEventListener("change", () => {
    renderer.setOptions({ axes: elements.axesToggle.checked });
  });
  elements.hiddenLinesToggle.addEventListener("change", () => {
    renderer.setOptions({ hiddenLines: elements.hiddenLinesToggle.checked });
  });
  elements.faceOpacityInput.addEventListener("input", () => {
    renderer.setOptions({
      faceOpacity: Number(elements.faceOpacityInput.value) / 100,
    });
  });

  for (const button of document.querySelectorAll("[data-preset]")) {
    button.addEventListener("click", () => {
      renderer.setPresetView(button.dataset.preset);
    });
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
      result[input.dataset.key] = value;
    }
    completeValueDialog(result);
  });
  elements.valueCancel.addEventListener("click", () => {
    if (elements.valueDialog.open) elements.valueDialog.close();
  });
  elements.valueDialog.addEventListener("close", () => {
    if (valueResolver) {
      const resolver = valueResolver;
      valueResolver = null;
      resolver(null);
    }
  });
  elements.valueDialog.addEventListener("click", (event) => {
    if (event.target === elements.valueDialog) elements.valueDialog.close();
  });

  window.addEventListener("keydown", (event) => {
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      (target.isContentEditable ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
    ) {
      if (event.key === "Escape") target.blur();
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
      setTool("select");
      return;
    }
    if (event.key === "Delete" || event.key === "Backspace") {
      if (selection.size > 0) {
        event.preventDefault();
        deleteObjects([...selection]);
      }
    }
  });
}

/* --------------------------------- 初始化 -------------------------------- */

applyTheme(theme, false);
bindThemeStorage(applyTheme);
buildToolbar();
bindCanvasEvents();
bindEvents();
syncViewControls();
renderer.sync(scene);
renderer.setSelection(selection);
renderObjectList();
renderPropertyPanel();
updateToolHint();
updateHistoryButtons();
