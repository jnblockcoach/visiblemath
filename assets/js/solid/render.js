import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  midpoint,
  polyhedronEdges,
  triangulateFaces,
} from "./math.js";
import { measurementDisplay, objectLabel } from "./model.js";

const DEFAULT_CAMERA_POSITION = new THREE.Vector3(11, -13, 9);
const DEFAULT_TARGET = new THREE.Vector3(0, 0, 0);
const DEFAULT_PROJECTION = "perspective";
const GRID_HALF_SIZE = 6;

function disposeObject(object) {
  object.traverse((child) => {
    if (child.geometry) child.geometry.dispose();
    if (child.material) {
      if (Array.isArray(child.material)) {
        for (const material of child.material) {
          if (material.map) material.map.dispose();
          material.dispose();
        }
      } else {
        if (child.material.map) child.material.map.dispose();
        child.material.dispose();
      }
    }
  });
}

function toVector(point) {
  return new THREE.Vector3(point.x, point.y, point.z);
}

function objectAnchor(object) {
  if (!object) return null;
  if (object.type === "point") {
    return { x: object.x, y: object.y, z: object.z };
  }
  if (["segment", "line", "ray"].includes(object.type)) {
    return midpoint(object.a, object.b);
  }
  if (object.type === "plane") return object.origin;
  if (object.type === "sphere" || object.type === "circle") {
    return object.center;
  }
  if (object.type === "polyhedron") return object.centroid;
  if (object.type === "section") return object.centroid;
  if (object.type === "measurement") return object.anchor;
  return null;
}


export class SolidRenderer {
  constructor(canvas, scene, options = {}) {
    this.canvas = canvas;
    this.model = scene;
    this.available = false;
    this.needsRender = true;
    this.selection = new Set();
    this.entries = new Map();
    this.labels = [];
    this.labelElements = new Map();
    this.pointEntries = [];
    this.options = {
      projection: DEFAULT_PROJECTION,
      grid: true,
      axes: true,
      hiddenLines: true,
      faceOpacity: 0.24,
      locked: false,
      ...options,
    };
    this.projection =
      this.options.projection === "orthographic"
        ? "orthographic"
        : "perspective";
    this.orthoHalfHeight = 9;
    this.width = 0;
    this.height = 0;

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

    this.threeScene = new THREE.Scene();
    this.camera = this.createCamera(
      this.projection,
      DEFAULT_CAMERA_POSITION,
    );

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.target.copy(DEFAULT_TARGET);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.09;
    this.controls.rotateSpeed = 0.8;
    this.controls.zoomSpeed = 0.95;
    this.controls.panSpeed = 0.75;
    this.controls.zoomToCursor = true;
    this.controls.minDistance = 0.2;
    this.controls.maxDistance = 200;
    this.controls.update();
    this.controls.addEventListener("change", () => {
      this.needsRender = true;
    });

    this.hemiLight = new THREE.HemisphereLight(0xffffff, 0x8f98a3, 1.1);
    this.threeScene.add(this.hemiLight);
    this.keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
    this.keyLight.position.set(8, -10, 14);
    this.threeScene.add(this.keyLight);
    this.fillLight = new THREE.DirectionalLight(0xffffff, 0.45);
    this.fillLight.position.set(-10, 8, 6);
    this.threeScene.add(this.fillLight);

    this.helperGroup = new THREE.Group();
    this.threeScene.add(this.helperGroup);
    this.gridGroup = null;
    this.axesGroup = null;
    this.objectsGroup = new THREE.Group();
    this.threeScene.add(this.objectsGroup);

    this.raycaster = new THREE.Raycaster();
    this.raycaster.params.Line.threshold = 0.12;

    this.labelLayer = document.createElement("div");
    this.labelLayer.className = "solid-label-layer";
    this.labelLayer.setAttribute("aria-hidden", "true");
    this.canvas.parentElement.append(this.labelLayer);

    this.buildHelpers();
    this.applyHelperOptions();
    this.resize();
    this.animate();
    if (this.model) this.sync(this.model);
  }

  showFallback() {
    const parent = this.canvas.parentElement;
    this.canvas.style.display = "none";
    if (!parent) return;
    const fallback = document.createElement("div");
    fallback.className = "plot-3d-fallback";
    fallback.innerHTML = `
      <strong>立体几何视图不可用</strong>
      <span>当前浏览器未能创建 WebGL 上下文，请使用支持 WebGL 的现代浏览器打开。</span>
    `;
    parent.append(fallback);
  }

  createCamera(mode, position) {
    const aspect =
      this.height > 0 && this.width > 0 ? this.width / this.height : 1;
    if (mode === "orthographic") {
      const halfHeight = this.orthoHalfHeight || 9;
      const camera = new THREE.OrthographicCamera(
        -halfHeight * aspect,
        halfHeight * aspect,
        halfHeight,
        -halfHeight,
        0.1,
        2000,
      );
      camera.up.set(0, 0, 1);
      camera.position.copy(position);
      camera.lookAt(DEFAULT_TARGET);
      return camera;
    }
    const camera = new THREE.PerspectiveCamera(40, aspect, 0.1, 2000);
    camera.up.set(0, 0, 1);
    camera.position.copy(position);
    camera.lookAt(DEFAULT_TARGET);
    return camera;
  }

  updateCameraProjection() {
    if (!this.available) return;
    const aspect =
      this.height > 0 ? Math.max(0.01, this.width / this.height) : 1;
    if (this.camera.isPerspectiveCamera) {
      this.camera.aspect = aspect;
    } else if (this.camera.isOrthographicCamera) {
      const h = this.orthoHalfHeight || 9;
      this.camera.left = -h * aspect;
      this.camera.right = h * aspect;
      this.camera.top = h;
      this.camera.bottom = -h;
    }
    this.camera.updateProjectionMatrix();
  }

  readColors() {
    const styles = getComputedStyle(this.canvas);
    const color = (name, fallback) =>
      styles.getPropertyValue(name).trim() || fallback;
    return {
      background: color("--plot-bg", "#ffffff"),
      grid: color("--plot-grid-major", "#dfe3e7"),
      axisX: color("--axis-x", "#d94f4f"),
      axisY: color("--axis-y", "#2f9d68"),
      axisZ: color("--axis-z", "#4f72e8"),
      text: color("--text", "#1b1f24"),
      textSoft: color("--text-soft", "#58616c"),
      accent: color("--accent", "#2563eb"),
      border: color("--border", "#e6e8eb"),
      overlay: color("--overlay", "rgba(255,255,255,0.9)"),
      muted: color("--muted", "#8a929d"),
    };
  }

  makeAxisLabel(text, color) {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const context = canvas.getContext("2d");
    context.fillStyle = color;
    context.font = '700 40px ui-sans-serif, "Segoe UI", sans-serif';
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(text, 32, 34);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(0.72, 0.72, 0.72);
    sprite.renderOrder = 20;
    return sprite;
  }

  buildHelpers() {
    if (!this.available) return;
    if (this.helperGroup) {
      this.threeScene.remove(this.helperGroup);
      disposeObject(this.helperGroup);
    }
    this.helperGroup = new THREE.Group();
    this.threeScene.add(this.helperGroup);
    this.gridGroup = new THREE.Group();
    this.axesGroup = new THREE.Group();
    this.helperGroup.add(this.gridGroup, this.axesGroup);

    const colors = this.readColors();
    const gridPositions = [];
    for (let value = -GRID_HALF_SIZE; value <= GRID_HALF_SIZE; value += 1) {
      if (value === 0) continue;
      gridPositions.push(
        -GRID_HALF_SIZE,
        value,
        0,
        GRID_HALF_SIZE,
        value,
        0,
        value,
        -GRID_HALF_SIZE,
        0,
        value,
        GRID_HALF_SIZE,
        0,
      );
    }
    const gridGeometry = new THREE.BufferGeometry();
    gridGeometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(gridPositions, 3),
    );
    const gridMaterial = new THREE.LineBasicMaterial({
      color: colors.grid,
      transparent: true,
      opacity: this.theme === "dark" ? 0.55 : 0.7,
    });
    this.gridGroup.add(new THREE.LineSegments(gridGeometry, gridMaterial));

    const axes = [
      {
        color: colors.axisX,
        from: [-GRID_HALF_SIZE, 0, 0],
        to: [GRID_HALF_SIZE, 0, 0],
        labelPosition: new THREE.Vector3(GRID_HALF_SIZE + 0.6, 0, 0),
        label: "x",
      },
      {
        color: colors.axisY,
        from: [0, -GRID_HALF_SIZE, 0],
        to: [0, GRID_HALF_SIZE, 0],
        labelPosition: new THREE.Vector3(0, GRID_HALF_SIZE + 0.6, 0),
        label: "y",
      },
      {
        color: colors.axisZ,
        from: [0, 0, -GRID_HALF_SIZE],
        to: [0, 0, GRID_HALF_SIZE],
        labelPosition: new THREE.Vector3(0, 0, GRID_HALF_SIZE + 0.6),
        label: "z",
      },
    ];
    for (const axis of axes) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute(
        "position",
        new THREE.Float32BufferAttribute([...axis.from, ...axis.to], 3),
      );
      const material = new THREE.LineBasicMaterial({
        color: axis.color,
        transparent: true,
        opacity: 0.95,
      });
      this.axesGroup.add(new THREE.Line(geometry, material));
      const label = this.makeAxisLabel(axis.label, axis.color);
      label.position.copy(axis.labelPosition);
      this.axesGroup.add(label);
    }
    this.applyHelperOptions();
  }

  applyHelperOptions() {
    if (!this.available) return;
    if (this.gridGroup) this.gridGroup.visible = this.options.grid !== false;
    if (this.axesGroup) this.axesGroup.visible = this.options.axes !== false;
  }

  setTheme(theme) {
    this.theme = theme === "dark" ? "dark" : "light";
    if (!this.available) return;
    this.buildHelpers();
    this.applySelection();
    this.requestRender();
  }

  requestRender() {
    this.needsRender = true;
  }

  animate() {
    if (!this.available) return;
    requestAnimationFrame(() => this.animate());
    const changed = this.controls.update();
    if (changed || this.needsRender) {
      this.render();
    }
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
    this.updateCameraProjection();
    this.render();
  }

  getViewDirection() {
    if (!this.available) {
      return { x: 8, y: -10, z: 8 };
    }
    const direction = new THREE.Vector3();
    this.camera.getWorldDirection(direction);
    return { x: direction.x, y: direction.y, z: direction.z };
  }

  getRay(clientX, clientY) {
    if (!this.available) return null;
    const rect = this.canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * 2 - 1;
    const y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(new THREE.Vector2(x, y), this.camera);
    const { origin, direction } = this.raycaster.ray;
    return {
      origin: { x: origin.x, y: origin.y, z: origin.z },
      direction: { x: direction.x, y: direction.y, z: direction.z },
    };
  }

  pickObject(clientX, clientY) {
    if (!this.available) return null;
    const rect = this.canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * 2 - 1;
    const y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.camera.updateMatrixWorld();
    this.threeScene.updateMatrixWorld();
    this.raycaster.setFromCamera(new THREE.Vector2(x, y), this.camera);
    const hits = this.raycaster.intersectObjects(
      this.objectsGroup.children,
      true,
    );
    for (const hit of hits) {
      if (hit.object.userData.noPick) continue;
      if (!hit.object.visible) continue;
      const objectId = hit.object.userData.objectId;
      if (!objectId) continue;
      const object = this.model?.get(objectId);
      if (!object?.visible) continue;
      return {
        objectId,
        object,
        point: { x: hit.point.x, y: hit.point.y, z: hit.point.z },
        distance: hit.distance,
      };
    }
    return null;
  }

  setSelection(ids) {
    this.selection = new Set(ids || []);
    this.applySelection();
    this.requestRender();
  }

  applySelection() {
    if (!this.available) return;
    const colors = this.readColors();
    for (const entry of this.entries.values()) {
      const selected = this.selection.has(entry.objectId);
      const color = selected ? colors.accent : entry.object.color;
      for (const material of entry.materials) {
        if (material.userData.depthOnly) continue;
        material.color.set(color);
      }
    }
  }

  setOptions(partial = {}) {
    if (!this.available) {
      this.options = { ...this.options, ...partial };
      return;
    }
    if (partial.projection && partial.projection !== this.projection) {
      this.setProjection(partial.projection);
    }
    const previous = { ...this.options };
    this.options = { ...this.options, ...partial };
    this.options.projection = this.projection;
    if (this.options.locked !== previous.locked) {
      this.controls.enabled = !this.options.locked;
    }
    this.applyHelperOptions();
    this.applyHiddenLines();
    this.applyOpacity();
    if (this.options.projection && this.options.projection !== this.projection) {
      this.setProjection(this.options.projection);
    }
    this.requestRender();
  }

  getOptions() {
    return { ...this.options };
  }

  applyHiddenLines() {
    if (!this.available) return;
    for (const entry of this.entries.values()) {
      for (const mesh of entry.depthMeshes) {
        mesh.visible = this.options.hiddenLines !== false;
      }
    }
  }

  applyOpacity() {
    if (!this.available) return;
    const opacity = Math.max(
      0,
      Math.min(0.85, Number(this.options.faceOpacity) || 0),
    );
    for (const entry of this.entries.values()) {
      for (const material of entry.materials) {
        if (!material.userData.faceMaterial) continue;
        const factor = material.userData.opacityFactor ?? 1;
        material.opacity = opacity * factor;
      }
    }
  }

  setProjection(mode) {
    if (!this.available) return;
    const next = mode === "orthographic" ? "orthographic" : "perspective";
    if (next === this.projection) return;
    const target = this.controls.target.clone();
    const position = this.camera.position.clone();
    const direction = position.clone().sub(target);
    let distance = direction.length();
    if (!(distance > 1e-6)) {
      direction.copy(DEFAULT_CAMERA_POSITION).normalize();
      distance = 18;
    } else {
      direction.normalize();
    }

    if (next === "orthographic") {
      const halfFov = (this.camera.fov * Math.PI) / 360;
      this.orthoHalfHeight = distance * Math.tan(halfFov);
      const aspect = this.height > 0 ? this.width / this.height : 1;
      const camera = new THREE.OrthographicCamera(
        -this.orthoHalfHeight * aspect,
        this.orthoHalfHeight * aspect,
        this.orthoHalfHeight,
        -this.orthoHalfHeight,
        0.1,
        2000,
      );
      camera.position.copy(position);
      camera.up.set(0, 0, 1);
      camera.lookAt(target);
      camera.updateProjectionMatrix();
      this.camera = camera;
    } else {
      const halfFov = (40 * Math.PI) / 360;
      const oldZoom = this.camera.zoom || 1;
      const newDistance = this.orthoHalfHeight
        ? (this.orthoHalfHeight / oldZoom) / Math.tan(halfFov)
        : distance;
      const newPosition = target.clone().addScaledVector(direction, newDistance);
      const camera = new THREE.PerspectiveCamera(
        40,
        this.height > 0 ? this.width / this.height : 1,
        0.1,
        2000,
      );
      camera.position.copy(newPosition);
      camera.up.set(0, 0, 1);
      camera.lookAt(target);
      camera.updateProjectionMatrix();
      this.camera = camera;
    }
    this.controls.object = this.camera;
    this.projection = next;
    this.options.projection = next;
    this.updateCameraProjection();
    this.controls.update();
    this.requestRender();
  }

  setPresetView(name) {
    if (!this.available) return;
    const target = this.controls.target.clone();
    const distance = Math.max(
      3,
      this.camera.position.distanceTo(target) || 18,
    );
    const directions = {
      front: new THREE.Vector3(0, -1, 0),
      top: new THREE.Vector3(0, -0.01, 1),
      left: new THREE.Vector3(-1, 0, 0),
      right: new THREE.Vector3(1, 0, 0),
      isometric: new THREE.Vector3(1, -1, 0.8),
    };
    const direction = (directions[name] || directions.isometric).clone().normalize();
    this.camera.position.copy(target).addScaledVector(direction, distance);
    this.camera.up.set(0, 0, 1);
    this.camera.lookAt(target);
    this.controls.update();
    this.requestRender();
  }

  resetView() {
    if (!this.available) return;
    this.controls.target.copy(DEFAULT_TARGET);
    this.camera.position.copy(DEFAULT_CAMERA_POSITION);
    this.camera.up.set(0, 0, 1);
    if (this.camera.isOrthographicCamera) this.camera.zoom = 1;
    this.camera.lookAt(DEFAULT_TARGET);
    this.updateCameraProjection();
    this.controls.update();
    this.requestRender();
  }

  getView() {
    if (!this.available) return null;
    return {
      projection: this.projection,
      position: this.camera.position.toArray(),
      target: this.controls.target.toArray(),
      zoom: this.camera.zoom || 1,
      orthoHalfHeight: this.orthoHalfHeight,
    };
  }

  setView(view) {
    if (!this.available || !view) return;
    const target = Array.isArray(view.target) && view.target.every(Number.isFinite)
      ? new THREE.Vector3(...view.target)
      : DEFAULT_TARGET.clone();
    const position = Array.isArray(view.position) && view.position.every(Number.isFinite)
      ? new THREE.Vector3(...view.position)
      : DEFAULT_CAMERA_POSITION.clone();
    const mode = view.projection === "orthographic" ? "orthographic" : "perspective";
    if (Number.isFinite(Number(view.orthoHalfHeight))) {
      this.orthoHalfHeight = Number(view.orthoHalfHeight) || 9;
    }
    if (mode !== this.projection) {
      this.projection = mode;
      this.options.projection = mode;
      const aspect = this.height > 0 ? this.width / this.height : 1;
      if (mode === "orthographic") {
        this.camera = new THREE.OrthographicCamera(
          -this.orthoHalfHeight * aspect,
          this.orthoHalfHeight * aspect,
          this.orthoHalfHeight,
          -this.orthoHalfHeight,
          0.1,
          2000,
        );
      } else {
        this.camera = new THREE.PerspectiveCamera(
          40,
          aspect,
          0.1,
          2000,
        );
      }
      this.controls.object = this.camera;
    }
    this.camera.position.copy(position);
    this.controls.target.copy(target);
    this.camera.up.set(0, 0, 1);
    if (this.camera.isOrthographicCamera) {
      this.camera.zoom = Number(view.zoom) || 1;
    }
    this.camera.lookAt(target);
    this.updateCameraProjection();
    this.controls.update();
    this.requestRender();
  }

  objectMeshSignature(object) {
    const n = (value) =>
      Number.isFinite(value) ? String(value) : "NaN";
    const point = (value) =>
      value
        ? `${n(value.x)},${n(value.y)},${n(value.z)}`
        : "";
    switch (object.type) {
      case "point":
        return `point|${point(object)}`;
      case "segment":
      case "line":
      case "ray":
        return `${object.type}|${point(object.a)}|${point(object.b)}`;
      case "plane":
        return `plane|${point(object.normal)}|${n(object.d)}|${point(
          object.u,
        )}|${point(object.v)}`;
      case "sphere":
        return `sphere|${point(object.center)}|${n(object.radius)}`;
      case "circle":
        return `circle|${point(object.center)}|${n(object.radius)}|${point(
          object.u,
        )}|${point(object.v)}`;
      case "polyhedron": {
        const vertices = (object.vertices || []).map(point).join(";");
        const faces = (object.faces || [])
          .map((face) => face.join(","))
          .join(";");
        return `polyhedron|${vertices}|${faces}`;
      }
      case "section":
        return `section|${(object.vertices || []).map(point).join(";")}`;
      case "measurement":
        return "measurement";
      default:
        return `${object.type}|${object.id}`;
    }
  }

  removeEntry(id) {
    const entry = this.entries.get(id);
    if (!entry) return;
    const children = new Set([...entry.meshes, ...entry.depthMeshes]);
    for (const child of children) {
      this.objectsGroup.remove(child);
      disposeObject(child);
    }
    this.entries.delete(id);
    this.signatures?.delete(id);
  }

  sync(scene) {
    this.model = scene;
    if (!this.available) return;
    if (!this.signatures) this.signatures = new Map();
    const desired = new Set(
      scene.objects
        .filter((object) => object.visible && object.valid)
        .map((object) => object.id),
    );
    for (const id of [...this.entries.keys()]) {
      if (!desired.has(id)) this.removeEntry(id);
    }
    for (const id of [...this.signatures.keys()]) {
      if (!desired.has(id)) this.signatures.delete(id);
    }

    for (const object of scene.objects) {
      if (!object.visible || !object.valid) continue;
      const signature = this.objectMeshSignature(object);
      const existing = this.entries.get(object.id);
      if (existing && this.signatures.get(object.id) === signature) {
        existing.object = object;
        continue;
      }
      if (existing) this.removeEntry(object.id);
      this.createObjectMeshes(object);
      this.signatures.set(object.id, signature);
    }

    this.pointEntries = [];
    for (const entry of this.entries.values()) {
      if (entry.object?.type === "point" && entry.meshes[0]) {
        this.pointEntries.push({
          mesh: entry.meshes[0],
          object: entry.object,
        });
      }
    }

    this.syncLabels(scene);
    this.applySelection();
    this.applyHiddenLines();
    this.applyOpacity();
    this.requestRender();
  }

  registerMaterial(entry, material, object, options = {}) {
    material.userData.baseColor = object.color;
    if (options.faceMaterial) {
      material.userData.faceMaterial = true;
      material.userData.opacityFactor = options.opacityFactor ?? 1;
    }
    if (options.depthOnly) {
      material.userData.depthOnly = true;
    }
    entry.materials.push(material);
    return material;
  }

  createObjectMeshes(object) {
    const entry = {
      objectId: object.id,
      object,
      materials: [],
      depthMeshes: [],
      meshes: [],
    };
    this.entries.set(object.id, entry);

    if (object.type === "point") {
      const geometry = new THREE.SphereGeometry(1, 14, 10);
      const material = this.registerMaterial(
        entry,
        new THREE.MeshBasicMaterial({ color: object.color }),
        object,
      );
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(object.x, object.y, object.z);
      mesh.userData.objectId = object.id;
      mesh.renderOrder = 2;
      this.objectsGroup.add(mesh);
      entry.meshes.push(mesh);
      return;
    }

    if (["segment", "line", "ray"].includes(object.type)) {
      const direction = new THREE.Vector3(
        object.b.x - object.a.x,
        object.b.y - object.a.y,
        object.b.z - object.a.z,
      );
      if (direction.lengthSq() < 1e-12) return;
      direction.normalize();
      const a = new THREE.Vector3(object.a.x, object.a.y, object.a.z);
      const b = new THREE.Vector3(object.b.x, object.b.y, object.b.z);
      let start = a;
      let end = b;
      const extent = 120;
      if (object.type === "line") {
        start = a.clone().addScaledVector(direction, -extent);
        end = b.clone().addScaledVector(direction, extent);
      } else if (object.type === "ray") {
        start = a;
        end = b.clone().addScaledVector(direction, extent);
      }
      const geometry = new THREE.BufferGeometry().setFromPoints([start, end]);
      const material = this.registerMaterial(
        entry,
        new THREE.LineBasicMaterial({ color: object.color }),
        object,
      );
      const line = new THREE.Line(geometry, material);
      line.userData.objectId = object.id;
      this.objectsGroup.add(line);
      entry.meshes.push(line);
      return;
    }

    if (object.type === "plane") {
      const center = new THREE.Vector3(
        object.normal.x * object.d,
        object.normal.y * object.d,
        object.normal.z * object.d,
      );
      const u = new THREE.Vector3(object.u.x, object.u.y, object.u.z);
      const v = new THREE.Vector3(object.v.x, object.v.y, object.v.z);
      const size = 9;
      const corners = [
        center.clone().addScaledVector(u, -size).addScaledVector(v, -size),
        center.clone().addScaledVector(u, size).addScaledVector(v, -size),
        center.clone().addScaledVector(u, size).addScaledVector(v, size),
        center.clone().addScaledVector(u, -size).addScaledVector(v, size),
      ];
      const faceGeometry = new THREE.BufferGeometry();
      faceGeometry.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(
          corners.flatMap((corner) => [corner.x, corner.y, corner.z]),
          3,
        ),
      );
      faceGeometry.setIndex([0, 1, 2, 0, 2, 3]);
      faceGeometry.computeVertexNormals();
      const faceMaterial = this.registerMaterial(
        entry,
        new THREE.MeshLambertMaterial({
          color: object.color,
          transparent: true,
          opacity: 0.18,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
        object,
        { faceMaterial: true, opacityFactor: 0.7 },
      );
      const mesh = new THREE.Mesh(faceGeometry, faceMaterial);
      mesh.userData.objectId = object.id;
      this.objectsGroup.add(mesh);
      entry.meshes.push(mesh);

      const borderGeometry = new THREE.BufferGeometry().setFromPoints([
        ...corners,
        corners[0],
      ]);
      const borderMaterial = this.registerMaterial(
        entry,
        new THREE.LineBasicMaterial({
          color: object.color,
          transparent: true,
          opacity: 0.8,
        }),
        object,
      );
      const border = new THREE.Line(borderGeometry, borderMaterial);
      border.userData.objectId = object.id;
      this.objectsGroup.add(border);
      entry.meshes.push(border);
      return;
    }

    if (object.type === "sphere") {
      const geometry = new THREE.SphereGeometry(object.radius, 32, 20);
      const faceMaterial = this.registerMaterial(
        entry,
        new THREE.MeshLambertMaterial({
          color: object.color,
          transparent: true,
          opacity: 0.14,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
        object,
        { faceMaterial: true, opacityFactor: 0.65 },
      );
      const mesh = new THREE.Mesh(geometry, faceMaterial);
      mesh.position.set(object.center.x, object.center.y, object.center.z);
      mesh.userData.objectId = object.id;
      this.objectsGroup.add(mesh);
      entry.meshes.push(mesh);

      const depthGeometry = new THREE.SphereGeometry(
        object.radius,
        24,
        16,
      );
      const depthMaterial = new THREE.MeshBasicMaterial({
        colorWrite: false,
        depthWrite: true,
        side: THREE.DoubleSide,
      });
      depthMaterial.userData.depthOnly = true;
      const depthMesh = new THREE.Mesh(depthGeometry, depthMaterial);
      depthMesh.position.copy(mesh.position);
      depthMesh.renderOrder = -10;
      depthMesh.userData.noPick = true;
      this.objectsGroup.add(depthMesh);
      entry.depthMeshes.push(depthMesh);

      const center = mesh.position;
      const circles = [
        ["x", "y"],
        ["x", "z"],
        ["y", "z"],
      ];
      for (const [firstAxis, secondAxis] of circles) {
        const points = [];
        for (let index = 0; index <= 64; index += 1) {
          const angle = (index / 64) * Math.PI * 2;
          const point = new THREE.Vector3();
          point[firstAxis] = Math.cos(angle) * object.radius;
          point[secondAxis] = Math.sin(angle) * object.radius;
          point.add(center);
          points.push(point);
        }
        const circleGeometry = new THREE.BufferGeometry().setFromPoints(points);
        const circleMaterial = this.registerMaterial(
          entry,
          new THREE.LineBasicMaterial({
            color: object.color,
            transparent: true,
            opacity: 0.42,
          }),
          object,
        );
        const circle = new THREE.Line(circleGeometry, circleMaterial);
        circle.userData.objectId = object.id;
        this.objectsGroup.add(circle);
        entry.meshes.push(circle);
      }
      return;
    }

    if (object.type === "circle") {
      const points = [];
      for (let index = 0; index <= 72; index += 1) {
        const angle = (index / 72) * Math.PI * 2;
        points.push(
          new THREE.Vector3(
            object.center.x +
              (object.u.x * Math.cos(angle) + object.v.x * Math.sin(angle)) *
                object.radius,
            object.center.y +
              (object.u.y * Math.cos(angle) + object.v.y * Math.sin(angle)) *
                object.radius,
            object.center.z +
              (object.u.z * Math.cos(angle) + object.v.z * Math.sin(angle)) *
                object.radius,
          ),
        );
      }
      const geometry = new THREE.BufferGeometry().setFromPoints(points);
      const material = this.registerMaterial(
        entry,
        new THREE.LineBasicMaterial({ color: object.color }),
        object,
      );
      const line = new THREE.Line(geometry, material);
      line.userData.objectId = object.id;
      this.objectsGroup.add(line);
      entry.meshes.push(line);
      return;
    }

    if (object.type === "polyhedron") {
      const vertices = object.vertices;
      const triangles = object.triangles || triangulateFaces(object.faces);
      const positions = [];
      for (const [ia, ib, ic] of triangles) {
        positions.push(
          vertices[ia].x,
          vertices[ia].y,
          vertices[ia].z,
          vertices[ib].x,
          vertices[ib].y,
          vertices[ib].z,
          vertices[ic].x,
          vertices[ic].y,
          vertices[ic].z,
        );
      }
      const faceGeometry = new THREE.BufferGeometry();
      faceGeometry.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(positions, 3),
      );
      faceGeometry.computeVertexNormals();
      const faceMaterial = this.registerMaterial(
        entry,
        new THREE.MeshLambertMaterial({
          color: object.color,
          transparent: true,
          opacity: 0.24,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
        object,
        { faceMaterial: true, opacityFactor: 1 },
      );
      const faceMesh = new THREE.Mesh(faceGeometry, faceMaterial);
      faceMesh.userData.objectId = object.id;
      this.objectsGroup.add(faceMesh);
      entry.meshes.push(faceMesh);

      const depthMaterial = new THREE.MeshBasicMaterial({
        colorWrite: false,
        depthWrite: true,
        side: THREE.DoubleSide,
      });
      depthMaterial.userData.depthOnly = true;
      const depthMesh = new THREE.Mesh(faceGeometry, depthMaterial);
      depthMesh.renderOrder = -10;
      depthMesh.userData.noPick = true;
      this.objectsGroup.add(depthMesh);
      entry.depthMeshes.push(depthMesh);

      const edges = object.edges || polyhedronEdges(object.faces);
      const edgePositions = [];
      for (const [ia, ib] of edges) {
        const a = vertices[ia];
        const b = vertices[ib];
        edgePositions.push(a.x, a.y, a.z, b.x, b.y, b.z);
      }
      const edgeGeometry = new THREE.BufferGeometry();
      edgeGeometry.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(edgePositions, 3),
      );
      const edgeMaterial = this.registerMaterial(
        entry,
        new THREE.LineBasicMaterial({ color: object.color }),
        object,
      );
      const edgeLines = new THREE.LineSegments(edgeGeometry, edgeMaterial);
      edgeLines.userData.objectId = object.id;
      this.objectsGroup.add(edgeLines);
      entry.meshes.push(edgeLines);
      return;
    }

    if (object.type === "section") {
      const vertices = object.vertices;
      if (vertices.length < 3) return;
      const positions = [];
      for (let index = 1; index < vertices.length - 1; index += 1) {
        const a = vertices[0];
        const b = vertices[index];
        const c = vertices[index + 1];
        positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      }
      const faceGeometry = new THREE.BufferGeometry();
      faceGeometry.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(positions, 3),
      );
      faceGeometry.computeVertexNormals();
      const faceMaterial = this.registerMaterial(
        entry,
        new THREE.MeshLambertMaterial({
          color: object.color,
          transparent: true,
          opacity: 0.22,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
        object,
        { faceMaterial: true, opacityFactor: 0.9 },
      );
      const faceMesh = new THREE.Mesh(faceGeometry, faceMaterial);
      faceMesh.userData.objectId = object.id;
      this.objectsGroup.add(faceMesh);
      entry.meshes.push(faceMesh);

      const borderGeometry = new THREE.BufferGeometry().setFromPoints(
        [...vertices, vertices[0]].map(toVector),
      );
      const borderMaterial = this.registerMaterial(
        entry,
        new THREE.LineBasicMaterial({ color: object.color }),
        object,
      );
      const border = new THREE.Line(borderGeometry, borderMaterial);
      border.userData.objectId = object.id;
      this.objectsGroup.add(border);
      entry.meshes.push(border);
    }
  }

  syncLabels(scene) {
    if (!this.available) return;
    const used = new Set();
    const labels = [];

    const ensureLabel = (object, text, kind) => {
      const id = object.id;
      used.add(id);
      let element = this.labelElements.get(id);
      if (!element) {
        element = document.createElement("div");
        this.labelElements.set(id, element);
        this.labelLayer.append(element);
      }
      element.className = `solid-label solid-label-${kind}`;
      element.textContent = text;
      labels.push({ id, element, object, kind });
    };

    for (const object of scene.objects) {
      if (!object.visible || !object.valid) continue;
      if (object.type === "measurement") {
        ensureLabel(object, measurementDisplay(scene, object), "measurement");
      } else if (object.type === "point") {
        ensureLabel(object, objectLabel(scene, object), "point");
      } else if (object.label) {
        ensureLabel(object, object.label, "object");
      }
    }

    for (const [id, element] of [...this.labelElements]) {
      if (used.has(id)) continue;
      element.remove();
      this.labelElements.delete(id);
    }
    this.labels = labels;
  }

  updateLabels() {
    if (!this.available) return;
    const cameraDirection = new THREE.Vector3();
    this.camera.getWorldDirection(cameraDirection);
    const cameraPosition = this.camera.position;

    for (const label of this.labels) {
      const anchor = objectAnchor(label.object);
      if (!anchor) {
        label.visible = false;
        label.element.style.display = "none";
        continue;
      }
      const world = new THREE.Vector3(anchor.x, anchor.y, anchor.z);
      if (this.camera.isPerspectiveCamera) {
        const toPoint = world.clone().sub(cameraPosition);
        if (toPoint.dot(cameraDirection) <= 0) {
          label.visible = false;
          label.element.style.display = "none";
          continue;
        }
      }
      const projected = world.clone().project(this.camera);
      if (
        !Number.isFinite(projected.x) ||
        !Number.isFinite(projected.y) ||
        projected.z < -1 ||
        projected.z > 1
      ) {
        label.visible = false;
        label.element.style.display = "none";
        continue;
      }
      const x = (projected.x * 0.5 + 0.5) * this.width;
      const y = (-projected.y * 0.5 + 0.5) * this.height;
      const offsetX = label.kind === "point" ? 9 : 0;
      const offsetY = label.kind === "measurement" ? -14 : label.kind === "point" ? -8 : -8;
      label.x = x + offsetX;
      label.y = y + offsetY;
      label.visible = true;
      label.element.style.left = `${label.x}px`;
      label.element.style.top = `${label.y}px`;
      label.element.style.display = "";
    }
  }

  updatePointScales() {
    if (!this.available) return;
    let worldPerPixel;
    if (this.camera.isPerspectiveCamera) {
      worldPerPixel = (pixelPoint, targetDistance) => {
        const distance = targetDistance;
        return (
          (2 * distance * Math.tan((this.camera.fov * Math.PI) / 360)) /
          Math.max(1, this.height)
        );
      };
      for (const entry of this.pointEntries) {
        const distance = this.camera.position.distanceTo(entry.mesh.position);
        const scale = worldPerPixel(entry.mesh.position, distance) * (entry.object.style.pointSize || 7);
        entry.mesh.scale.setScalar(Math.max(0.001, scale));
      }
    } else {
      const scale =
        ((2 * this.orthoHalfHeight) /
          Math.max(0.001, this.camera.zoom) /
          Math.max(1, this.height));
      for (const entry of this.pointEntries) {
        const current = scale * (entry.object.style.pointSize || 7);
        entry.mesh.scale.setScalar(Math.max(0.001, current));
      }
    }
  }

  render() {
    if (!this.available) return;
    this.needsRender = false;
    this.updatePointScales();
    this.renderer.render(this.threeScene, this.camera);
    this.updateLabels();
  }

  exportPNG() {
    if (!this.available) return null;
    this.render();
    const ratio = this.renderer.getPixelRatio();
    const source = this.renderer.domElement;
    const canvas = document.createElement("canvas");
    canvas.width = source.width;
    canvas.height = source.height;
    const context = canvas.getContext("2d");
    const colors = this.readColors();
    context.fillStyle = colors.background;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(source, 0, 0);
    context.save();
    context.scale(ratio, ratio);
    context.font =
      '600 12px ui-sans-serif, -apple-system, "Segoe UI", Roboto, sans-serif';
    context.textBaseline = "middle";
    context.textAlign = "center";
    for (const label of this.labels) {
      if (!label.visible) continue;
      const text = label.element.textContent || "";
      const metrics = context.measureText(text);
      if (label.kind === "measurement") {
        const width = metrics.width + 12;
        const height = 18;
        const left = label.x - width / 2;
        const top = label.y - height / 2;
        context.fillStyle = colors.overlay;
        context.fillRect(left, top, width, height);
        context.strokeStyle = colors.border;
        context.lineWidth = 1;
        context.strokeRect(left, top, width, height);
        context.fillStyle = colors.text;
        context.fillText(text, label.x, label.y + 0.5);
      } else {
        context.lineJoin = "round";
        context.strokeStyle = colors.background;
        context.lineWidth = 3.5;
        context.strokeText(text, label.x, label.y);
        context.fillStyle = colors.text;
        context.fillText(text, label.x, label.y);
      }
    }
    context.restore();
    return canvas.toDataURL("image/png");
  }
}
