import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const DEFAULT_RANGE = Object.freeze({
  xMin: -6,
  xMax: 6,
  yMin: -6,
  yMax: 6,
  zMin: -6,
  zMax: 6,
});
const SURFACE_SEGMENTS = 72;
const IMPLICIT_SEGMENTS = 40;

const DEFAULT_CAMERA = new THREE.Vector3(15, 18, 13);
const DEFAULT_TARGET = new THREE.Vector3(0, 0, 0);

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function niceStep(span, target = 10) {
  const rough = span / Math.max(1, target);
  if (!Number.isFinite(rough) || rough <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const normalized = rough / magnitude;
  const multiplier =
    normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return multiplier * magnitude;
}

function normalizeRange(range) {
  const source = { ...DEFAULT_RANGE, ...(range || {}) };
  const next = {};
  for (const axis of ["x", "y", "z"]) {
    let min = Number(source[`${axis}Min`]);
    let max = Number(source[`${axis}Max`]);
    if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max) {
      min = DEFAULT_RANGE[`${axis}Min`];
      max = DEFAULT_RANGE[`${axis}Max`];
    }
    next[`${axis}Min`] = min;
    next[`${axis}Max`] = max;
  }
  return next;
}

const CUBE_CORNERS = [
  [0, 0, 0],
  [1, 0, 0],
  [1, 1, 0],
  [0, 1, 0],
  [0, 0, 1],
  [1, 0, 1],
  [1, 1, 1],
  [0, 1, 1],
];

const TETRAHEDRA = [
  [0, 1, 2, 6],
  [0, 2, 3, 6],
  [0, 3, 7, 6],
  [0, 7, 4, 6],
  [0, 4, 5, 6],
  [0, 5, 1, 6],
];

function cssColor(styles, name, fallback) {
  return styles.getPropertyValue(name).trim() || fallback;
}

function disposeObject(object) {
  object.traverse((child) => {
    if (child.geometry) child.geometry.dispose();
    if (child.material) {
      if (child.material.map) child.material.map.dispose();
      child.material.dispose();
    }
  });
}

/**
 * 3D 方程绘图器：z = f(x, y) 曲面 + F(x, y, z) = 0 隐式曲面。
 */
export class Plot3D {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.onViewChange = options.onViewChange || (() => {});
    this.functions = [];
    this.available = false;
    this.rebuildFrame = null;
    this.viewNotifyTimer = null;
    this.interacting = false;
    this.needsRender = true;
    this.meshCache = new Map();
    this.range = { ...DEFAULT_RANGE };

    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      this.showFallback();
      return;
    }

    this.available = true;
    this.theme =
      document.documentElement.dataset.theme === "dark" ? "dark" : "light";

    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, 2),
    );
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 500);
    this.camera.up.set(0, 0, 1);
    this.camera.position.copy(DEFAULT_CAMERA);
    this.camera.lookAt(DEFAULT_TARGET);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.target.copy(DEFAULT_TARGET);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.09;
    this.controls.rotateSpeed = 0.8;
    this.controls.zoomSpeed = 0.95;
    this.controls.panSpeed = 0.75;
    this.controls.minDistance = 3;
    this.controls.maxDistance = 90;
    this.controls.zoomToCursor = true;
    this.controls.update();

    this.hemiLight = new THREE.HemisphereLight(0xffffff, 0x3d4653, 1.05);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xffffff, 1.4);
    this.keyLight.position.set(9, -12, 16);
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(0xffffff, 0.45);
    this.fillLight.position.set(-12, 9, -8);
    this.scene.add(this.fillLight);

    this.helperGroup = new THREE.Group();
    this.scene.add(this.helperGroup);
    this.functionGroup = new THREE.Group();
    this.scene.add(this.functionGroup);

    this.controls.addEventListener("start", () => {
      this.interacting = true;
      this.canvas.classList.add("is-orbiting");
    });
    this.controls.addEventListener("end", () => {
      this.interacting = false;
      this.canvas.classList.remove("is-orbiting");
    });
    this.controls.addEventListener("change", () => {
      this.needsRender = true;
      this.scheduleViewNotify();
    });

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.canvas.parentElement || this.canvas);
    window.addEventListener("resize", () => this.resize());

    this.buildHelpers();
    this.resize();
    this.frameRange();
    this.animate();
  }

  showFallback() {
    const parent = this.canvas.parentElement;
    this.canvas.style.display = "none";
    if (!parent) return;

    const fallback = document.createElement("div");
    fallback.className = "plot-3d-fallback";
    fallback.innerHTML = `
      <strong>3D 视图不可用</strong>
      <span>当前浏览器未能创建 WebGL 上下文，请使用支持 WebGL 的现代浏览器打开。</span>
    `;
    parent.append(fallback);
  }

  readColors() {
    const styles = getComputedStyle(this.canvas);
    return {
      grid: cssColor(styles, "--plot-grid-major", "#dfe3e7"),
      axis: cssColor(styles, "--plot-axis", "#a8b0b9"),
      text: cssColor(styles, "--plot-text", "#767f8a"),
      axisX: cssColor(styles, "--axis-x", "#e35d5d"),
      axisY: cssColor(styles, "--axis-y", "#35a86b"),
      axisZ: cssColor(styles, "--axis-z", "#4f7df3"),
    };
  }

  makeLabel(text, color, position, scale = 1) {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;
    const context = canvas.getContext("2d");
    context.clearRect(0, 0, 128, 128);
    context.fillStyle = color;
    context.font = '700 68px ui-sans-serif, "Segoe UI", sans-serif';
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(text, 64, 68);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;

    const material = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(material);
    sprite.position.copy(position);
    sprite.scale.set(0.95 * scale, 0.95 * scale, 0.95 * scale);
    sprite.renderOrder = 20;
    return sprite;
  }

  buildHelpers() {
    if (!this.available) return;
    if (this.helperGroup) {
      this.scene.remove(this.helperGroup);
      disposeObject(this.helperGroup);
    }

    this.helperGroup = new THREE.Group();
    this.scene.add(this.helperGroup);

    const colors = this.readColors();
    const { xMin, xMax, yMin, yMax, zMin, zMax } = this.range;
    const xSpan = xMax - xMin;
    const ySpan = yMax - yMin;
    const zSpan = zMax - zMin;
    const maxSpan = Math.max(xSpan, ySpan, zSpan);
    const gridZ = zMin + Math.max(0.0001, zSpan * 0.0002);
    const xStep = niceStep(xSpan, 12);
    const yStep = niceStep(ySpan, 12);
    const gridPositions = [];

    for (
      let value = Math.ceil((xMin - 1e-9) / xStep) * xStep;
      value <= xMax + xStep * 1e-9;
      value += xStep
    ) {
      if (Math.abs(value) < xStep * 1e-9) continue;
      gridPositions.push(value, yMin, gridZ, value, yMax, gridZ);
    }
    for (
      let value = Math.ceil((yMin - 1e-9) / yStep) * yStep;
      value <= yMax + yStep * 1e-9;
      value += yStep
    ) {
      if (Math.abs(value) < yStep * 1e-9) continue;
      gridPositions.push(xMin, value, gridZ, xMax, value, gridZ);
    }

    const gridGeometry = new THREE.BufferGeometry();
    gridGeometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(gridPositions, 3),
    );
    const gridMaterial = new THREE.LineBasicMaterial({
      color: colors.grid,
      transparent: true,
      opacity: this.theme === "dark" ? 0.65 : 0.72,
    });
    this.helperGroup.add(new THREE.LineSegments(gridGeometry, gridMaterial));

    const corners = [
      [xMin, yMin, zMin],
      [xMax, yMin, zMin],
      [xMax, yMax, zMin],
      [xMin, yMax, zMin],
      [xMin, yMin, zMax],
      [xMax, yMin, zMax],
      [xMax, yMax, zMax],
      [xMin, yMax, zMax],
    ];
    const boxEdges = [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7],
    ];
    const boxPositions = [];
    for (const [from, to] of boxEdges) {
      boxPositions.push(...corners[from], ...corners[to]);
    }
    const boxGeometry = new THREE.BufferGeometry();
    boxGeometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(boxPositions, 3),
    );
    const boxMaterial = new THREE.LineBasicMaterial({
      color: colors.grid,
      transparent: true,
      opacity: this.theme === "dark" ? 0.22 : 0.3,
    });
    this.helperGroup.add(new THREE.LineSegments(boxGeometry, boxMaterial));

    const offset = maxSpan * 0.06 + 0.2;
    const axisX = clamp(0, xMin, xMax);
    const axisY = clamp(0, yMin, yMax);
    const axisZ = clamp(0, zMin, zMax);
    const labelScale = Math.max(0.7, Math.min(8, maxSpan * 0.08));
    const axes = [
      {
        color: colors.axisX,
        positions: [xMin, axisY, axisZ, xMax, axisY, axisZ],
        label: "x",
        labelPosition: new THREE.Vector3(xMax + offset, axisY, axisZ),
      },
      {
        color: colors.axisY,
        positions: [axisX, yMin, axisZ, axisX, yMax, axisZ],
        label: "y",
        labelPosition: new THREE.Vector3(axisX, yMax + offset, axisZ),
      },
      {
        color: colors.axisZ,
        positions: [axisX, axisY, zMin, axisX, axisY, zMax],
        label: "z",
        labelPosition: new THREE.Vector3(axisX, axisY, zMax + offset),
      },
    ];

    for (const axis of axes) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(axis.positions, 3),
      );
      const material = new THREE.LineBasicMaterial({
        color: axis.color,
        transparent: true,
        opacity: 0.95,
      });
      this.helperGroup.add(new THREE.LineSegments(geometry, material));
      this.helperGroup.add(
        this.makeLabel(
          axis.label,
          axis.color,
          axis.labelPosition,
          labelScale,
        ),
      );
    }
  }

  setTheme(theme) {
    this.theme = theme === "dark" ? "dark" : "light";
    if (!this.available) return;
    this.buildHelpers();
    this.render();
  }

  setFunctions(functions) {
    this.functions = functions;
    this.requestRebuild();
  }

  requestRebuild() {
    if (!this.available) return;
    if (this.rebuildFrame !== null) return;
    // 隐式曲面重建代价较高。将参数滑块的连续输入节流到约 25fps，
    // 避免每个动画帧都重新采样和生成网格。
    this.rebuildFrame = setTimeout(() => {
      this.rebuildFrame = null;
      this.refreshFunctions();
    }, 40);
  }

  getRange() {
    return { ...this.range };
  }

  clearFunctionMeshes() {
    for (const entry of this.meshCache.values()) {
      if (!entry.mesh) continue;
      this.functionGroup.remove(entry.mesh);
      disposeObject(entry.mesh);
    }
    this.meshCache.clear();
  }

  setRange(range, { fit = true } = {}) {
    this.range = normalizeRange(range);
    if (!this.available) return this.getRange();

    this.clearFunctionMeshes();
    this.buildHelpers();
    if (fit) this.frameRange();
    this.requestRebuild();
    this.render();
    this.notifyViewChange();
    return this.getRange();
  }

  frameRange() {
    if (!this.available) return;
    const { xMin, xMax, yMin, yMax, zMin, zMax } = this.range;
    const xSpan = xMax - xMin;
    const ySpan = yMax - yMin;
    const zSpan = zMax - zMin;
    const maxSpan = Math.max(xSpan, ySpan, zSpan);
    const center = new THREE.Vector3(
      (xMin + xMax) / 2,
      (yMin + yMax) / 2,
      (zMin + zMax) / 2,
    );
    const radius = 0.5 * Math.hypot(xSpan, ySpan, zSpan);
    const minDistance = Math.max(0.5, maxSpan * 0.06);
    const maxDistance = Math.max(90, maxSpan * 20);
    const halfFov = (this.camera.fov * Math.PI) / 360;
    const distance = clamp(
      (radius / Math.max(0.05, Math.sin(halfFov))) * 0.92,
      minDistance,
      maxDistance,
    );
    const direction = DEFAULT_CAMERA.clone().normalize();

    this.controls.minDistance = minDistance;
    this.controls.maxDistance = maxDistance;
    this.controls.target.copy(center);
    this.camera.position.copy(center).addScaledVector(direction, distance);
    this.camera.near = Math.max(0.01, distance * 0.001);
    this.camera.far = Math.max(500, distance * 10);
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(center);
    this.controls.update();
  }

  materialFor(func, flatShading) {
    const color = new THREE.Color(func.color);
    const emissive = color.clone().multiplyScalar(0.045);
    return new THREE.MeshLambertMaterial({
      color,
      emissive,
      side: THREE.DoubleSide,
      flatShading,
    });
  }

  effectiveRange(func) {
    const base = this.range;
    const bounds = func.bounds || {};
    const xMin = Number.isFinite(bounds.xMin)
      ? Math.max(base.xMin, bounds.xMin)
      : base.xMin;
    const xMax = Number.isFinite(bounds.xMax)
      ? Math.min(base.xMax, bounds.xMax)
      : base.xMax;
    const yMin = Number.isFinite(bounds.yMin)
      ? Math.max(base.yMin, bounds.yMin)
      : base.yMin;
    const yMax = Number.isFinite(bounds.yMax)
      ? Math.min(base.yMax, bounds.yMax)
      : base.yMax;
    const zMin = Number.isFinite(bounds.zMin)
      ? Math.max(base.zMin, bounds.zMin)
      : base.zMin;
    const zMax = Number.isFinite(bounds.zMax)
      ? Math.min(base.zMax, bounds.zMax)
      : base.zMax;
    if (xMin >= xMax || yMin >= yMax || zMin >= zMax) return null;
    return { xMin, xMax, yMin, yMax, zMin, zMax };
  }

  buildSurfaceGeometry(func) {
    const segments = SURFACE_SEGMENTS;
    const count = segments + 1;
    const range = this.effectiveRange(func);
    if (!range) return null;
    const { xMin, xMax, yMin, yMax, zMin, zMax } = range;
    const xSpan = xMax - xMin;
    const ySpan = yMax - yMin;
    const grid = new Float64Array(count * count * 3);
    const valid = new Uint8Array(count * count);

    for (let j = 0; j < count; j++) {
      const y = yMin + (ySpan * j) / segments;
      for (let i = 0; i < count; i++) {
        const x = xMin + (xSpan * i) / segments;
        const z = func.fn(x, y, 0);
        const index = j * count + i;
        if (Number.isFinite(z)) {
          grid[index * 3] = x;
          grid[index * 3 + 1] = y;
          grid[index * 3 + 2] = z;
          valid[index] = 1;
        }
      }
    }

    const pointAt = (index) => ({
      x: grid[index * 3],
      y: grid[index * 3 + 1],
      z: grid[index * 3 + 2],
    });

    const interpolateZ = (a, b, boundary) => {
      const denominator = b.z - a.z;
      const t =
        Math.abs(denominator) < 1e-15
          ? 0.5
          : (boundary - a.z) / denominator;
      return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        z: boundary,
      };
    };

    const clipPolygonZ = (polygon, boundary, keepGreater) => {
      if (polygon.length === 0) return polygon;
      const result = [];
      const eps = 1e-12 * Math.max(1, Math.abs(boundary));
      const inside = (point) =>
        keepGreater
          ? point.z >= boundary - eps
          : point.z <= boundary + eps;
      for (let i = 0; i < polygon.length; i += 1) {
        const a = polygon[i];
        const b = polygon[(i + 1) % polygon.length];
        const aInside = inside(a);
        const bInside = inside(b);
        if (aInside && bInside) {
          result.push(b);
        } else if (aInside && !bInside) {
          result.push(interpolateZ(a, b, boundary));
        } else if (!aInside && bInside) {
          result.push(interpolateZ(a, b, boundary));
          result.push(b);
        }
      }
      return result;
    };

    const clipTriangle = (triangle) => {
      let polygon = clipPolygonZ(triangle, zMin, true);
      polygon = clipPolygonZ(polygon, zMax, false);
      return polygon;
    };

    const positions = [];
    const pushTriangle = (a, b, c) => {
      if (!a || !b || !c) return;
      const values = [a, b, c];
      if (
        values.some(
          (point) =>
            !Number.isFinite(point.x) ||
            !Number.isFinite(point.y) ||
            !Number.isFinite(point.z),
        )
      ) {
        return;
      }
      const abx = b.x - a.x;
      const aby = b.y - a.y;
      const abz = b.z - a.z;
      const acx = c.x - a.x;
      const acy = c.y - a.y;
      const acz = c.z - a.z;
      const nx = aby * acz - abz * acy;
      const ny = abz * acx - abx * acz;
      const nz = abx * acy - aby * acx;
      if (Math.abs(nx) + Math.abs(ny) + Math.abs(nz) < 1e-20) {
        return;
      }
      positions.push(
        a.x, a.y, a.z,
        b.x, b.y, b.z,
        c.x, c.y, c.z,
      );
    };

    const emitClippedTriangle = (cornerA, cornerB, cornerC) => {
      const polygon = clipTriangle([cornerA, cornerB, cornerC]);
      if (polygon.length < 3) return;
      for (let index = 1; index < polygon.length - 1; index += 1) {
        pushTriangle(polygon[0], polygon[index], polygon[index + 1]);
      }
    };

    for (let j = 0; j < segments; j++) {
      for (let i = 0; i < segments; i++) {
        const i0 = j * count + i;
        const i1 = i0 + 1;
        const i2 = i0 + count;
        const i3 = i2 + 1;
        // 按逆时针顺序排列格子四个顶点（i0 左上、i1 右上、i3 右下、i2 左下）
        const cycle = [i0, i1, i3, i2];
        const corners = cycle
          .filter((index) => valid[index])
          .map(pointAt);
        if (corners.length === 4) {
          emitClippedTriangle(corners[0], corners[1], corners[2]);
          emitClippedTriangle(corners[0], corners[2], corners[3]);
        } else if (corners.length === 3) {
          emitClippedTriangle(corners[0], corners[1], corners[2]);
        }
      }
    }

    if (positions.length === 0) return null;

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(positions, 3),
    );
    geometry.computeVertexNormals();
    return geometry;
  }

  buildImplicitGeometry(func) {
    const segments = IMPLICIT_SEGMENTS;
    const count = segments + 1;
    const range = this.effectiveRange(func);
    if (!range) return null;
    const { xMin, xMax, yMin, yMax, zMin, zMax } = range;
    const xSpan = xMax - xMin;
    const ySpan = yMax - yMin;
    const zSpan = zMax - zMin;
    const node = (i, j, k) => (k * count + j) * count + i;
    const values = new Float64Array(count * count * count);
    const points = new Float32Array(count * count * count * 3);

    for (let k = 0; k < count; k++) {
      const z = zMin + (zSpan * k) / segments;
      for (let j = 0; j < count; j++) {
        const y = yMin + (ySpan * j) / segments;
        for (let i = 0; i < count; i++) {
          const x = xMin + (xSpan * i) / segments;
          const index = node(i, j, k);
          const value = func.fn(x, y, z);
          values[index] = Number.isFinite(value) ? value : NaN;
          points[index * 3] = x;
          points[index * 3 + 1] = y;
          points[index * 3 + 2] = z;
        }
      }
    }

    const positions = [];
    const indices = [];
    const vertexMap = new Map();

    const addVertex = (point) => {
      const scaleX = xSpan > 0 ? xSpan : 1;
      const scaleY = ySpan > 0 ? ySpan : 1;
      const scaleZ = zSpan > 0 ? zSpan : 1;
      const key = `${Math.round(
        ((point[0] - xMin) / scaleX) * 1e6,
      )},${Math.round(
        ((point[1] - yMin) / scaleY) * 1e6,
      )},${Math.round(((point[2] - zMin) / scaleZ) * 1e6)}`;
      const existing = vertexMap.get(key);
      if (existing !== undefined) return existing;
      const index = positions.length / 3;
      positions.push(point[0], point[1], point[2]);
      vertexMap.set(key, index);
      return index;
    };

    const addTriangle = (a, b, c, direction) => {
      const abx = b[0] - a[0];
      const aby = b[1] - a[1];
      const abz = b[2] - a[2];
      const acx = c[0] - a[0];
      const acy = c[1] - a[1];
      const acz = c[2] - a[2];
      const nx = aby * acz - abz * acy;
      const ny = abz * acx - abx * acz;
      const nz = abx * acy - aby * acx;
      if (
        Math.abs(nx) + Math.abs(ny) + Math.abs(nz) < 1e-14
      ) {
        return;
      }

      // 保持三角形朝向与正负区域方向一致，使计算出的法线可用于平滑着色
      if (nx * direction[0] + ny * direction[1] + nz * direction[2] < 0) {
        [b, c] = [c, b];
      }

      indices.push(addVertex(a), addVertex(b), addVertex(c));
    };

    for (let k = 0; k < segments; k++) {
      for (let j = 0; j < segments; j++) {
        for (let i = 0; i < segments; i++) {
          const nodeIndices = [];
          const nodeValues = [];
          const nodePoints = [];

          for (let corner = 0; corner < 8; corner++) {
            const [dx, dy, dz] = CUBE_CORNERS[corner];
            const index = node(i + dx, j + dy, k + dz);
            const value = values[index];
            if (!Number.isFinite(value)) {
              nodeValues.length = 0;
              break;
            }
            nodeIndices.push(index);
            nodeValues.push(value);
            nodePoints.push([
              points[index * 3],
              points[index * 3 + 1],
              points[index * 3 + 2],
            ]);
          }

          if (nodeValues.length !== 8) continue;

          for (const tetra of TETRAHEDRA) {
            const tValues = tetra.map((corner) => nodeValues[corner]);
            const tPoints = tetra.map((corner) => nodePoints[corner]);
            const positives = [];
            const negatives = [];

            for (let v = 0; v < 4; v++) {
              if (tValues[v] >= 0) positives.push(v);
              else negatives.push(v);
            }

            if (positives.length === 0 || negatives.length === 0) {
              continue;
            }

            const interpolate = (a, b) => {
              const va = tValues[a];
              const vb = tValues[b];
              const denominator = va - vb;
              const t = Math.abs(denominator) < 1e-12 ? 0.5 : va / denominator;
              const pa = tPoints[a];
              const pb = tPoints[b];
              return [
                pa[0] + (pb[0] - pa[0]) * t,
                pa[1] + (pb[1] - pa[1]) * t,
                pa[2] + (pb[2] - pa[2]) * t,
              ];
            };

            const direction = [0, 0, 0];
            for (const index of positives) {
              direction[0] += tPoints[index][0];
              direction[1] += tPoints[index][1];
              direction[2] += tPoints[index][2];
            }
            for (const index of negatives) {
              direction[0] -= tPoints[index][0];
              direction[1] -= tPoints[index][1];
              direction[2] -= tPoints[index][2];
            }

            if (positives.length === 1) {
              const p0 = interpolate(positives[0], negatives[0]);
              const p1 = interpolate(positives[0], negatives[1]);
              const p2 = interpolate(positives[0], negatives[2]);
              addTriangle(p0, p1, p2, direction);
            } else if (negatives.length === 1) {
              const p0 = interpolate(negatives[0], positives[0]);
              const p1 = interpolate(negatives[0], positives[1]);
              const p2 = interpolate(negatives[0], positives[2]);
              addTriangle(p0, p1, p2, direction);
            } else {
              const p00 = interpolate(positives[0], negatives[0]);
              const p01 = interpolate(positives[0], negatives[1]);
              const p10 = interpolate(positives[1], negatives[0]);
              const p11 = interpolate(positives[1], negatives[1]);
              addTriangle(p00, p10, p11, direction);
              addTriangle(p00, p11, p01, direction);
            }
          }
        }
      }
    }

    if (indices.length === 0) return null;

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(positions, 3),
    );
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }

  buildSystemGeometry(func) {
    const residuals = (func.residuals || []).filter(
      (residual) => typeof residual === "function",
    );
    if (residuals.length < 2) return null;
    const range = this.effectiveRange(func);
    if (!range) return null;
    const segments = 34;
    const count = segments + 1;
    const { xMin, xMax, yMin, yMax, zMin, zMax } = range;
    const xSpan = xMax - xMin;
    const ySpan = yMax - yMin;
    const zSpan = zMax - zMin;
    const stepX = xSpan / segments;
    const stepY = ySpan / segments;
    const stepZ = zSpan / segments;
    const node = (i, j, k) => (k * count + j) * count + i;
    const totalNodes = count * count * count;
    const fields = residuals.map(() => new Float64Array(totalNodes));

    for (let k = 0; k < count; k += 1) {
      const z = zMin + stepZ * k;
      for (let j = 0; j < count; j += 1) {
        const y = yMin + stepY * j;
        for (let i = 0; i < count; i += 1) {
          const x = xMin + stepX * i;
          const index = node(i, j, k);
          for (let equation = 0; equation < residuals.length; equation += 1) {
            let value;
            try {
              value = residuals[equation](x, y, z);
            } catch {
              value = NaN;
            }
            fields[equation][index] = Number.isFinite(value) ? value : NaN;
          }
        }
      }
    }

    const linePositions = [];
    const pointPositions = [];
    const pointKeyTolerance = Math.max(xSpan, ySpan, zSpan) * 1e-4;
    const addDistinctPoint = (point) => {
      if (
        point.some((value) => !Number.isFinite(value)) ||
        pointPositions.length / 3 >= 600
      ) {
        return;
      }
      for (let index = 0; index < pointPositions.length; index += 3) {
        const dx = pointPositions[index] - point[0];
        const dy = pointPositions[index + 1] - point[1];
        const dz = pointPositions[index + 2] - point[2];
        if (Math.hypot(dx, dy, dz) <= pointKeyTolerance) return;
      }
      pointPositions.push(point[0], point[1], point[2]);
    };

    const baryToWorld = (tetraPoints, X) => {
      const u = X[0];
      const v = X[1];
      const w = X[2];
      const l0 = 1 - u - v - w;
      return [
        l0 * tetraPoints[0][0] + u * tetraPoints[1][0] +
          v * tetraPoints[2][0] + w * tetraPoints[3][0],
        l0 * tetraPoints[0][1] + u * tetraPoints[1][1] +
          v * tetraPoints[2][1] + w * tetraPoints[3][1],
        l0 * tetraPoints[0][2] + u * tetraPoints[1][2] +
          v * tetraPoints[2][2] + w * tetraPoints[3][2],
      ];
    };

    for (let k = 0; k < segments; k += 1) {
      for (let j = 0; j < segments; j += 1) {
        for (let i = 0; i < segments; i += 1) {
          const cornerPoints = [];
          const cornerIndices = [];
          let finite = true;
          for (let corner = 0; corner < 8; corner += 1) {
            const [dx, dy, dz] = CUBE_CORNERS[corner];
            const ci = i + dx;
            const cj = j + dy;
            const ck = k + dz;
            const index = node(ci, cj, ck);
            cornerIndices.push(index);
            cornerPoints.push([
              xMin + stepX * ci,
              yMin + stepY * cj,
              zMin + stepZ * ck,
            ]);
            for (let equation = 0; equation < fields.length; equation += 1) {
              if (!Number.isFinite(fields[equation][index])) {
                finite = false;
                break;
              }
            }
            if (!finite) break;
          }
          if (!finite) continue;

          for (const tetra of TETRAHEDRA) {
            const tetraPoints = tetra.map((corner) => cornerPoints[corner]);
            if (residuals.length === 2) {
              const f1 = tetra.map(
                (corner) => fields[0][cornerIndices[corner]],
              );
              const f2 = tetra.map(
                (corner) => fields[1][cornerIndices[corner]],
              );
              const a1 = f1[0];
              const a2 = f2[0];
              const n1 = [f1[1] - a1, f1[2] - a1, f1[3] - a1];
              const n2 = [f2[1] - a2, f2[2] - a2, f2[3] - a2];
              const dir = [
                n1[1] * n2[2] - n1[2] * n2[1],
                n1[2] * n2[0] - n1[0] * n2[2],
                n1[0] * n2[1] - n1[1] * n2[0],
              ];
              if (
                Math.abs(dir[0]) + Math.abs(dir[1]) + Math.abs(dir[2]) <
                1e-14
              ) {
                continue;
              }
              let bestPair = null;
              for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
                const det = n1[p] * n2[q] - n1[q] * n2[p];
                if (!bestPair || Math.abs(det) > Math.abs(bestPair.det)) {
                  bestPair = { p, q, det };
                }
              }
              if (!bestPair || Math.abs(bestPair.det) < 1e-14) continue;
              const { p, q, det } = bestPair;
              const rhs1 = -a1;
              const rhs2 = -a2;
              const solution = [0, 0, 0];
              solution[p] = (rhs1 * n2[q] - n1[q] * rhs2) / det;
              solution[q] = (n1[p] * rhs2 - rhs1 * n2[p]) / det;

              let lower = -Infinity;
              let upper = Infinity;
              const constraints = [
                [solution[0], dir[0]],
                [solution[1], dir[1]],
                [solution[2], dir[2]],
                [
                  1 - solution[0] - solution[1] - solution[2],
                  -(dir[0] + dir[1] + dir[2]),
                ],
              ];
              let empty = false;
              for (const [A, B] of constraints) {
                if (Math.abs(B) < 1e-14) {
                  if (A < -1e-9) {
                    empty = true;
                    break;
                  }
                  continue;
                }
                const bound = -A / B;
                if (B > 0) lower = Math.max(lower, bound);
                else upper = Math.min(upper, bound);
              }
              if (
                empty ||
                !Number.isFinite(lower) ||
                !Number.isFinite(upper) ||
                upper - lower < 1e-9
              ) {
                continue;
              }
              const Xa = [
                solution[0] + dir[0] * lower,
                solution[1] + dir[1] * lower,
                solution[2] + dir[2] * lower,
              ];
              const Xb = [
                solution[0] + dir[0] * upper,
                solution[1] + dir[1] * upper,
                solution[2] + dir[2] * upper,
              ];
              const a = baryToWorld(tetraPoints, Xa);
              const b = baryToWorld(tetraPoints, Xb);
              if (
                Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 1e-10
              ) {
                linePositions.push(...a, ...b);
              }
            } else {
              const equations = [];
              for (let equation = 0; equation < 3; equation += 1) {
                const values = tetra.map(
                  (corner) => fields[equation][cornerIndices[corner]],
                );
                const a = values[0];
                equations.push({
                  a,
                  n: [values[1] - a, values[2] - a, values[3] - a],
                });
              }
              const [e1, e2, e3] = equations;
              const c23 = [
                e2.n[1] * e3.n[2] - e2.n[2] * e3.n[1],
                e2.n[2] * e3.n[0] - e2.n[0] * e3.n[2],
                e2.n[0] * e3.n[1] - e2.n[1] * e3.n[0],
              ];
              const det =
                e1.n[0] * c23[0] + e1.n[1] * c23[1] + e1.n[2] * c23[2];
              if (Math.abs(det) < 1e-14) continue;
              const c31 = [
                e3.n[1] * e1.n[2] - e3.n[2] * e1.n[1],
                e3.n[2] * e1.n[0] - e3.n[0] * e1.n[2],
                e3.n[0] * e1.n[1] - e3.n[1] * e1.n[0],
              ];
              const c12 = [
                e1.n[1] * e2.n[2] - e1.n[2] * e2.n[1],
                e1.n[2] * e2.n[0] - e1.n[0] * e2.n[2],
                e1.n[0] * e2.n[1] - e1.n[1] * e2.n[0],
              ];
              const rhs1 = -e1.a;
              const rhs2 = -e2.a;
              const rhs3 = -e3.a;
              const X = [
                (rhs1 * c23[0] + rhs2 * c31[0] + rhs3 * c12[0]) / det,
                (rhs1 * c23[1] + rhs2 * c31[1] + rhs3 * c12[1]) / det,
                (rhs1 * c23[2] + rhs2 * c31[2] + rhs3 * c12[2]) / det,
              ];
              const eps = 1e-8;
              if (
                X[0] < -eps ||
                X[1] < -eps ||
                X[2] < -eps ||
                X[0] + X[1] + X[2] > 1 + eps
              ) {
                continue;
              }
              const point = baryToWorld(tetraPoints, X);
              let valid = true;
              for (let equation = 3; equation < residuals.length; equation += 1) {
                let value;
                try {
                  value = residuals[equation](point[0], point[1], point[2]);
                } catch {
                  valid = false;
                  break;
                }
                const tolerance =
                  1e-3 * (1 + Math.hypot(point[0], point[1], point[2]));
                if (!Number.isFinite(value) || Math.abs(value) > tolerance) {
                  valid = false;
                  break;
                }
              }
              if (valid) addDistinctPoint(point);
            }
          }
        }
      }
    }

    if (residuals.length === 2) {
      if (linePositions.length > 0) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute(
          "position",
          new THREE.Float32BufferAttribute(linePositions, 3),
        );
        return { kind: "line", geometry };
      }
      // 两个方程若成比例，解集与其中一个方程相同，绘制该隐式曲面
      const first = fields[0];
      const second = fields[1];
      let ratio = null;
      let consistent = true;
      let samples = 0;
      for (let index = 0; index < totalNodes; index += 37) {
        const a = first[index];
        const b = second[index];
        if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
        if (ratio === null) {
          if (Math.abs(a) > 1e-6) {
            ratio = b / a;
          } else if (Math.abs(b) > 1e-6) {
            consistent = false;
            break;
          } else {
            continue;
          }
        }
        if (Math.abs(b - ratio * a) > 1e-3 * (1 + Math.abs(a) + Math.abs(b))) {
          consistent = false;
          break;
        }
        samples += 1;
      }
      if (consistent && ratio !== null && samples > 0) {
        const geometry = this.buildImplicitGeometry({
          bounds: func.bounds,
          fn: residuals[0],
        });
        if (geometry) return { kind: "surface", geometry };
      }
      return null;
    }

    if (pointPositions.length === 0) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(pointPositions, 3),
    );
    return { kind: "points", geometry };
  }

  refreshFunctions() {
    if (!this.available) return;

    const activeIds = new Set(this.functions.map((func) => func.id));

    for (const [id, entry] of this.meshCache) {
      if (activeIds.has(id)) continue;
      if (entry.mesh) {
        this.functionGroup.remove(entry.mesh);
        disposeObject(entry.mesh);
      }
      this.meshCache.delete(id);
    }

    for (const func of this.functions) {
      const cached = this.meshCache.get(func.id);
      const canReuse =
        cached &&
        func.signature &&
        cached.signature === func.signature;

      if (canReuse) {
        if (cached.mesh) {
          cached.mesh.visible = func.visible !== false;
          const color = new THREE.Color(func.color);
          if (cached.mesh.material?.color) {
            cached.mesh.material.color.copy(color);
          }
          if (cached.mesh.material?.emissive) {
            cached.mesh.material.emissive.copy(
              color.clone().multiplyScalar(0.06),
            );
          }
        }
        continue;
      }

      if (cached?.mesh) {
        this.functionGroup.remove(cached.mesh);
        disposeObject(cached.mesh);
      }

      let mesh = null;

      if (func.mode === "system") {
        let built = null;
        try {
          built = this.buildSystemGeometry(func);
        } catch {
          built = null;
        }
        if (built) {
          if (built.kind === "surface") {
            mesh = new THREE.Mesh(
              built.geometry,
              this.materialFor(func, true),
            );
          } else if (built.kind === "points") {
            mesh = new THREE.Points(
              built.geometry,
              new THREE.PointsMaterial({
                color: new THREE.Color(func.color),
                size: 7,
                sizeAttenuation: false,
              }),
            );
          } else {
            mesh = new THREE.LineSegments(
              built.geometry,
              new THREE.LineBasicMaterial({
                color: new THREE.Color(func.color),
              }),
            );
          }
          mesh.visible = func.visible !== false;
          mesh.userData.functionId = func.id;
          this.functionGroup.add(mesh);
        }
      }

      if (func.fn) {
        let geometry = null;
        let flatShading = false;

        try {
          if (func.mode === "implicit") {
            geometry = this.buildImplicitGeometry(func);
            flatShading = true;
          } else {
            geometry = this.buildSurfaceGeometry(func);
          }
        } catch {
          geometry = null;
        }

        if (geometry) {
          const material = this.materialFor(func, flatShading);
          mesh = new THREE.Mesh(geometry, material);
          mesh.visible = func.visible !== false;
          mesh.userData.functionId = func.id;
          this.functionGroup.add(mesh);
        }
      }

      this.meshCache.set(func.id, {
        signature: func.signature || "",
        mesh,
      });
    }

    this.render();
  }

  getView() {
    if (!this.available) return null;
    return {
      position: this.camera.position.toArray(),
      target: this.controls.target.toArray(),
    };
  }

  setView(view) {
    if (!this.available || !view) return;
    const position = Array.isArray(view.position)
      ? view.position.map(Number)
      : null;
    const target = Array.isArray(view.target)
      ? view.target.map(Number)
      : null;

    if (
      position?.length === 3 &&
      position.every(Number.isFinite)
    ) {
      this.camera.position.set(position[0], position[1], position[2]);
    }
    if (target?.length === 3 && target.every(Number.isFinite)) {
      this.controls.target.set(target[0], target[1], target[2]);
    }
    this.controls.update();
    this.render();
  }

  resetView() {
    if (!this.available) return;
    this.frameRange();
    this.render();
    this.notifyViewChange();
  }

  zoomAtCenter(factor) {
    if (!this.available) return;
    const offset = this.camera.position.clone().sub(this.controls.target);
    const distance = clamp(
      offset.length() * factor,
      this.controls.minDistance,
      this.controls.maxDistance,
    );
    offset.setLength(distance);
    this.camera.position.copy(this.controls.target).add(offset);
    this.controls.update();
    this.render();
    this.scheduleViewNotify();
  }

  resize() {
    if (!this.available) return;
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    if (width === this.width && height === this.height) return;

    this.width = width;
    this.height = height;
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, 2),
    );
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.render();
  }

  render() {
    if (!this.available) return;
    this.needsRender = false;
    this.renderer.render(this.scene, this.camera);
  }

  animate() {
    if (!this.available) return;
    requestAnimationFrame(() => this.animate());
    const changed = this.controls.update();
    if (changed || this.needsRender) {
      this.render();
    }
  }

  notifyViewChange() {
    if (this.viewNotifyTimer !== null) {
      clearTimeout(this.viewNotifyTimer);
    }
    this.viewNotifyTimer = setTimeout(() => {
      this.viewNotifyTimer = null;
      this.onViewChange(this.getView());
    }, 140);
  }

  scheduleViewNotify() {
    this.notifyViewChange();
  }
}
