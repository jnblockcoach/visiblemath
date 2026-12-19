import {
  TAU,
  clamp,
  distanceFromPointToSegment,
  formatAngle,
  pointInPolygon,
} from "./geometry.js";
import { measurementDisplay, objectLabel } from "./model.js";

const COLORS = {
  selection: "#2563eb",
  invalid: "#dc2626",
};

function cssColor(styles, name, fallback) {
  return styles.getPropertyValue(name).trim() || fallback;
}

function withAlpha(color, alpha) {
  const hex = String(color).trim();
  if (/^#[0-9a-f]{6}$/i.test(hex)) {
    const value = Number.parseInt(hex.slice(1), 16);
    return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${
      value & 255
    }, ${alpha})`;
  }
  return color;
}

function clipSegmentToRect(a, b, rect) {
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dy = b.y - a.y;

  const clip = (p, q) => {
    if (Math.abs(p) < 1e-9) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };

  if (
    clip(-dx, a.x - rect.left) &&
    clip(dx, rect.right - a.x) &&
    clip(-dy, a.y - rect.top) &&
    clip(dy, rect.bottom - a.y)
  ) {
    return [
      { x: a.x + dx * t0, y: a.y + dy * t0 },
      { x: a.x + dx * t1, y: a.y + dy * t1 },
    ];
  }
  return null;
}

function roundedRectPath(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, width, height, radius);
  } else {
    ctx.rect(x, y, width, height);
  }
}

function rectContains(rect, point, padding = 0) {
  return (
    point.x >= rect.left - padding &&
    point.x <= rect.right + padding &&
    point.y >= rect.top - padding &&
    point.y <= rect.bottom + padding
  );
}

function angleInSweep(angle, start, sweep) {
  const relative = (angle - start + TAU) % TAU;
  return relative <= sweep + 1e-6;
}

export class GeometryRenderer {
  constructor(canvas, scene, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.scene = scene;
    this.onViewChange = options.onViewChange || (() => {});

    this.view = { cx: 0, cy: 0, scale: 52 };
    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.rafId = null;

    this.selection = new Set();
    this.hoverId = null;
    this.preview = null;
    this.measurementRects = new Map();

    this.options = {
      snap: true,
      ...options,
    };

    this.resize();
    this.bindEvents();
  }

  bindEvents() {
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.canvas);
    window.addEventListener("resize", () => this.resize());
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    const dpr = clamp(window.devicePixelRatio || 1, 1, 2.5);
    const pixelWidth = Math.round(width * dpr);
    const pixelHeight = Math.round(height * dpr);

    if (
      this.width === width &&
      this.height === height &&
      this.dpr === dpr &&
      this.canvas.width === pixelWidth &&
      this.canvas.height === pixelHeight
    ) {
      return;
    }

    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.canvas.width = pixelWidth;
    this.canvas.height = pixelHeight;
    this.requestRender();
  }

  requestRender() {
    if (this.rafId !== null) return;
    this.rafId = requestAnimationFrame(() => {
      this.rafId = null;
      this.render();
    });
  }

  setSelection(ids) {
    this.selection = new Set(ids);
    this.requestRender();
  }

  setHover(id) {
    if (this.hoverId === id) return;
    this.hoverId = id;
    this.requestRender();
  }

  setPreview(preview) {
    this.preview = preview;
    this.requestRender();
  }

  setOptions(options) {
    this.options = { ...this.options, ...options };
    this.requestRender();
  }

  setScene(scene) {
    this.scene = scene;
    this.requestRender();
  }

  getView() {
    return { ...this.view };
  }

  setView(view) {
    if (!view) return;
    const scale = Number(view.scale);
    const cx = Number(view.cx);
    const cy = Number(view.cy);
    this.view = {
      cx: Number.isFinite(cx) ? cx : 0,
      cy: Number.isFinite(cy) ? cy : 0,
      scale: Number.isFinite(scale) ? clamp(scale, 4, 800) : 52,
    };
    this.requestRender();
  }

  resetView() {
    this.view = { cx: 0, cy: 0, scale: 52 };
    this.emitViewChange();
    this.requestRender();
  }

  emitViewChange() {
    this.onViewChange(this.getView());
  }

  worldToScreen(point) {
    return {
      x: (point.x - this.view.cx) * this.view.scale + this.width / 2,
      y: this.height / 2 - (point.y - this.view.cy) * this.view.scale,
    };
  }

  screenToWorld(point) {
    return {
      x: this.view.cx + (point.x - this.width / 2) / this.view.scale,
      y: this.view.cy + (this.height / 2 - point.y) / this.view.scale,
    };
  }

  viewWorldRect(padding = 0) {
    const halfWidth = this.width / (2 * this.view.scale);
    const halfHeight = this.height / (2 * this.view.scale);
    return {
      left: this.view.cx - halfWidth - padding,
      right: this.view.cx + halfWidth + padding,
      top: this.view.cy + halfHeight + padding,
      bottom: this.view.cy - halfHeight - padding,
      xMin: this.view.cx - halfWidth - padding,
      xMax: this.view.cx + halfWidth + padding,
      yMin: this.view.cy - halfHeight - padding,
      yMax: this.view.cy + halfHeight + padding,
    };
  }

  panBy(dx, dy) {
    this.view.cx -= dx / this.view.scale;
    this.view.cy += dy / this.view.scale;
    this.emitViewChange();
    this.requestRender();
  }

  zoomAt(factor, screenX, screenY) {
    const newScale = clamp(this.view.scale * factor, 4, 800);
    if (newScale === this.view.scale) return;
    const anchor = this.screenToWorld({ x: screenX, y: screenY });
    this.view.scale = newScale;
    this.view.cx =
      anchor.x - (screenX - this.width / 2) / this.view.scale;
    this.view.cy =
      anchor.y + (screenY - this.height / 2) / this.view.scale;
    this.emitViewChange();
    this.requestRender();
  }

  zoomAtCenter(factor) {
    this.zoomAt(factor, this.width / 2, this.height / 2);
  }

  fitToContent(padding = 72) {
    const points = [];
    for (const object of this.scene.objects) {
      if (!object.visible || !object.valid) continue;
      if (object.type === "point") {
        points.push({ x: object.x, y: object.y });
      } else if (object.type === "circle") {
        points.push(
          { x: object.center.x - object.radius, y: object.center.y },
          { x: object.center.x + object.radius, y: object.center.y },
          { x: object.center.x, y: object.center.y - object.radius },
          { x: object.center.x, y: object.center.y + object.radius },
        );
      } else if (object.type === "polygon") {
        points.push(...object.vertices);
      } else if (object.type === "angle") {
        points.push(object.vertex, object.arm1, object.arm2);
      } else if (["segment", "line", "ray"].includes(object.type)) {
        points.push(object.a, object.b);
      } else if (object.type === "measurement") {
        points.push(object.anchor);
      }
    }

    if (points.length === 0) {
      this.resetView();
      return;
    }

    const xs = points.map((point) => point.x);
    const ys = points.map((point) => point.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const spanX = Math.max(maxX - minX, 1);
    const spanY = Math.max(maxY - minY, 1);
    const scaleX = (this.width - padding * 2) / spanX;
    const scaleY = (this.height - padding * 2) / spanY;
    this.view.scale = clamp(Math.min(scaleX, scaleY), 4, 800);
    this.view.cx = (minX + maxX) / 2;
    this.view.cy = (minY + maxY) / 2;
    this.emitViewChange();
    this.requestRender();
  }

  render() {
    const { ctx, width, height } = this;
    if (!ctx || !width || !height) return;

    const styles = getComputedStyle(this.canvas);
    const colors = {
      background: cssColor(styles, "--plot-bg", "#ffffff"),
      text: cssColor(styles, "--plot-text", "#767f8a"),
      textStrong: cssColor(styles, "--text", "#1b1f24"),
      overlay: cssColor(styles, "--overlay", "rgba(255,255,255,0.9)"),
      border: cssColor(styles, "--border", "#e6e8eb"),
      accent: cssColor(styles, "--accent", COLORS.selection),
    };

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = colors.background;
    ctx.fillRect(0, 0, width, height);

    this.measurementRects.clear();
    const visible = this.scene.objects.filter(
      (object) => object.visible && object.valid,
    );

    const polygons = visible.filter((object) => object.type === "polygon");
    const circles = visible.filter((object) => object.type === "circle");
    const lineLikes = visible.filter((object) =>
      ["segment", "line", "ray"].includes(object.type),
    );
    const angles = visible.filter((object) => object.type === "angle");
    const points = visible.filter((object) => object.type === "point");
    const measurements = visible.filter(
      (object) => object.type === "measurement",
    );

    for (const object of polygons) {
      this.drawPolygon(object, colors);
    }
    for (const object of circles) {
      this.drawCircle(object, colors);
    }
    for (const object of lineLikes) {
      this.drawLineLike(object, colors);
    }
    for (const object of angles) {
      this.drawAngle(object, colors);
    }
    for (const object of points) {
      this.drawPoint(object, colors);
    }
    for (const object of visible) {
      if (
        object.type !== "point" &&
        object.type !== "measurement" &&
        object.type !== "angle" &&
        (object.label || object.type === "circle")
      ) {
        this.drawObjectLabel(object, colors);
      }
    }
    for (const object of angles) {
      this.drawAngleLabel(object, colors);
    }
    for (const object of measurements) {
      this.drawMeasurement(object, colors);
    }

    this.drawPreview(colors);
  }

  drawText(text, x, y, colors) {
    const { ctx } = this;
    ctx.lineJoin = "round";
    ctx.strokeStyle = colors.background;
    ctx.lineWidth = 3;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = colors.text;
    ctx.fillText(text, x, y);
  }

  drawObjectLabel(object, colors) {
    const label =
      object.label ||
      (object.type === "circle" ? objectLabel(this.scene, object) : "");
    if (!label || object.style?.showLabel === false) return;
    const anchor = this.objectAnchor(object);
    if (!anchor) return;
    const screen = this.worldToScreen(anchor);
    const { ctx } = this;
    ctx.font =
      '600 12px ui-sans-serif, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    this.drawText(label, screen.x, screen.y - 8, colors);
  }

  objectAnchor(object) {
    if (object.type === "circle") {
      return { x: object.center.x, y: object.center.y + object.radius };
    }
    if (object.type === "polygon") return object.centroid;
    if (["segment", "line", "ray"].includes(object.type)) {
      return {
        x: (object.a.x + object.b.x) / 2,
        y: (object.a.y + object.b.y) / 2,
      };
    }
    return null;
  }

  drawSelectionGlow(object, colors) {
    if (!this.selection.has(object.id) && this.hoverId !== object.id) {
      return;
    }
    const { ctx } = this;
    ctx.save();
    ctx.strokeStyle = withAlpha(
      colors.accent,
      this.selection.has(object.id) ? 0.24 : 0.14,
    );
    ctx.lineWidth =
      (object.style?.width || 2) +
      (this.selection.has(object.id) ? 8 : 5);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    this.strokeLineLikePath(object);
    ctx.restore();
  }

  strokeLineLikePath(object) {
    const { ctx } = this;
    const clipped = this.clippedScreenLine(object);
    if (!clipped) return;
    ctx.beginPath();
    ctx.moveTo(clipped[0].x, clipped[0].y);
    ctx.lineTo(clipped[1].x, clipped[1].y);
    ctx.stroke();
  }

  clippedScreenLine(object) {
    const a = this.worldToScreen(object.a);
    const b = this.worldToScreen(object.b);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    const viewRect = {
      left: 0,
      top: 0,
      right: this.width,
      bottom: this.height,
    };

    if (length < 1e-6) return null;
    const unitX = dx / length;
    const unitY = dy / length;
    const extend = Math.hypot(this.width, this.height) * 2;

    let start = a;
    let end = b;
    if (object.type === "line") {
      start = { x: a.x - unitX * extend, y: a.y - unitY * extend };
      end = { x: a.x + unitX * extend, y: a.y + unitY * extend };
    } else if (object.type === "ray") {
      start = a;
      end = { x: a.x + unitX * extend, y: a.y + unitY * extend };
    }

    return clipSegmentToRect(start, end, viewRect);
  }

  applyLineStyle(object, colors, selected = false) {
    const { ctx } = this;
    ctx.strokeStyle = selected ? colors.accent : object.color;
    ctx.lineWidth = object.style?.width || 2;
    const dash = object.style?.dash || "solid";
    ctx.setLineDash(
      dash === "dashed" ? [7, 5] : dash === "dotted" ? [2, 4] : [],
    );
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
  }

  drawLineLike(object, colors) {
    const { ctx } = this;
    this.drawSelectionGlow(object, colors);
    const clipped = this.clippedScreenLine(object);
    if (!clipped) return;

    ctx.save();
    this.applyLineStyle(object, colors, false);
    ctx.beginPath();
    ctx.moveTo(clipped[0].x, clipped[0].y);
    ctx.lineTo(clipped[1].x, clipped[1].y);
    ctx.stroke();
    ctx.restore();

    if (this.selection.has(object.id)) {
      ctx.save();
      ctx.strokeStyle = colors.accent;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(clipped[0].x, clipped[0].y);
      ctx.lineTo(clipped[1].x, clipped[1].y);
      ctx.stroke();
      ctx.restore();
    }

    if (object.type === "ray") {
      const a = this.worldToScreen(object.a);
      const b = this.worldToScreen(object.b);
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      ctx.save();
      ctx.fillStyle = object.color;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(
        a.x + Math.cos(angle - 0.45) * 10,
        a.y + Math.sin(angle - 0.45) * 10,
      );
      ctx.lineTo(
        a.x + Math.cos(angle + 0.45) * 10,
        a.y + Math.sin(angle + 0.45) * 10,
      );
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  drawCircle(object, colors) {
    const { ctx } = this;
    const center = this.worldToScreen(object.center);
    const radius = object.radius * this.view.scale;
    if (radius < 0.4) return;

    if (this.selection.has(object.id) || this.hoverId === object.id) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(center.x, center.y, radius, 0, TAU);
      ctx.strokeStyle = withAlpha(
        colors.accent,
        this.selection.has(object.id) ? 0.24 : 0.14,
      );
      ctx.lineWidth =
        (object.style?.width || 2) +
        (this.selection.has(object.id) ? 8 : 5);
      ctx.stroke();
      ctx.restore();
    }

    const fillOpacity = object.style?.fillOpacity ?? 0.12;
    if (fillOpacity > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(center.x, center.y, radius, 0, TAU);
      ctx.fillStyle = withAlpha(object.color, fillOpacity);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    this.applyLineStyle(object, colors, false);
    ctx.beginPath();
    ctx.arc(center.x, center.y, radius, 0, TAU);
    ctx.stroke();
    ctx.restore();

    if (this.selection.has(object.id)) {
      ctx.save();
      ctx.strokeStyle = colors.accent;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(center.x, center.y, radius, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    if (object.subtype === "three-points") {
      ctx.save();
      ctx.strokeStyle = colors.text;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(center.x - 4, center.y);
      ctx.lineTo(center.x + 4, center.y);
      ctx.moveTo(center.x, center.y - 4);
      ctx.lineTo(center.x, center.y + 4);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawPolygon(object, colors) {
    const { ctx } = this;
    const vertices = object.vertices.map((point) =>
      this.worldToScreen(point),
    );
    if (vertices.length < 3) return;

    if (this.selection.has(object.id) || this.hoverId === object.id) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(vertices[0].x, vertices[0].y);
      for (let i = 1; i < vertices.length; i += 1) {
        ctx.lineTo(vertices[i].x, vertices[i].y);
      }
      ctx.closePath();
      ctx.strokeStyle = withAlpha(
        colors.accent,
        this.selection.has(object.id) ? 0.2 : 0.12,
      );
      ctx.lineWidth = (object.style?.width || 2) + 7;
      ctx.stroke();
      ctx.restore();
    }

    const fillOpacity = object.style?.fillOpacity ?? 0.12;
    if (fillOpacity > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(vertices[0].x, vertices[0].y);
      for (let i = 1; i < vertices.length; i += 1) {
        ctx.lineTo(vertices[i].x, vertices[i].y);
      }
      ctx.closePath();
      ctx.fillStyle = withAlpha(object.color, fillOpacity);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    this.applyLineStyle(object, colors, false);
    ctx.beginPath();
    ctx.moveTo(vertices[0].x, vertices[0].y);
    for (let i = 1; i < vertices.length; i += 1) {
      ctx.lineTo(vertices[i].x, vertices[i].y);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();

    if (this.selection.has(object.id)) {
      ctx.save();
      ctx.strokeStyle = colors.accent;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(vertices[0].x, vertices[0].y);
      for (let i = 1; i < vertices.length; i += 1) {
        ctx.lineTo(vertices[i].x, vertices[i].y);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    if (object.subtype === "transformed") {
      ctx.save();
      ctx.fillStyle = object.color;
      for (const vertex of vertices) {
        ctx.beginPath();
        ctx.arc(vertex.x, vertex.y, 2.5, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  drawAngle(object, colors) {
    const { ctx } = this;
    const vertex = this.worldToScreen(object.vertex);
    const arm1 = this.worldToScreen(object.arm1);
    const arm2 = this.worldToScreen(object.arm2);
    const radius = this.selection.has(object.id) ? 34 : 27;

    ctx.save();
    ctx.strokeStyle = withAlpha(object.color, 0.75);
    ctx.lineWidth = Math.max(1, (object.style?.width || 2) * 0.7);
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(vertex.x, vertex.y);
    ctx.lineTo(arm1.x, arm1.y);
    ctx.moveTo(vertex.x, vertex.y);
    ctx.lineTo(arm2.x, arm2.y);
    ctx.stroke();
    ctx.restore();

    if (this.selection.has(object.id) || this.hoverId === object.id) {
      ctx.save();
      ctx.strokeStyle = withAlpha(
        colors.accent,
        this.selection.has(object.id) ? 0.3 : 0.15,
      );
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(
        vertex.x,
        vertex.y,
        radius,
        -object.start - object.sweep,
        -object.start,
        false,
      );
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.strokeStyle = object.color;
    ctx.lineWidth = object.style?.width || 2;
    const dash = object.style?.dash || "solid";
    ctx.setLineDash(
      dash === "dashed" ? [7, 5] : dash === "dotted" ? [2, 4] : [],
    );
    ctx.beginPath();
    ctx.arc(
      vertex.x,
      vertex.y,
      radius,
      -object.start - object.sweep,
      -object.start,
      false,
    );
    ctx.stroke();
    ctx.restore();

    if (this.selection.has(object.id)) {
      ctx.save();
      ctx.strokeStyle = colors.accent;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(
        vertex.x,
        vertex.y,
        radius,
        -object.start - object.sweep,
        -object.start,
        false,
      );
      ctx.stroke();
      ctx.restore();
    }
  }

  drawAngleLabel(object, colors) {
    if (object.style?.showLabel === false) return;
    const vertex = this.worldToScreen(object.vertex);
    const mid = object.start + object.sweep / 2;
    const radius = 48;
    const x = vertex.x + Math.cos(mid) * radius;
    const y = vertex.y - Math.sin(mid) * radius;
    const { ctx } = this;
    ctx.font =
      '600 11px ui-sans-serif, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    this.drawText(formatAngle(object.angle, 1), x, y, colors);
  }

  drawPoint(object, colors) {
    const { ctx } = this;
    const screen = this.worldToScreen(object);
    const selected = this.selection.has(object.id);
    const hovered = this.hoverId === object.id;
    const size = (object.style?.pointSize || 5) + (selected ? 1.5 : 0);

    if (selected || hovered) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(screen.x, screen.y, size + (selected ? 7 : 5), 0, TAU);
      ctx.fillStyle = withAlpha(colors.accent, selected ? 0.18 : 0.1);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.beginPath();
    ctx.arc(screen.x, screen.y, size, 0, TAU);
    ctx.fillStyle = object.color;
    ctx.fill();
    ctx.strokeStyle = colors.background;
    ctx.lineWidth = 2;
    ctx.stroke();
    if (selected) {
      ctx.beginPath();
      ctx.arc(screen.x, screen.y, size + 4, 0, TAU);
      ctx.strokeStyle = colors.accent;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.restore();

    if (object.style?.showLabel !== false) {
      ctx.font =
        '600 12px ui-sans-serif, -apple-system, "Segoe UI", Roboto, sans-serif';
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";
      this.drawText(
        objectLabel(this.scene, object),
        screen.x + 8,
        screen.y - 6,
        colors,
      );
    }
  }

  measurementChipPosition(object) {
    const anchor = this.worldToScreen(object.anchor);
    if (object.kind === "distance" || object.kind === "length" || object.kind === "ratio") {
      return { x: anchor.x, y: anchor.y - 18 };
    }
    if (object.kind === "angle") {
      return { x: anchor.x, y: anchor.y - 34 };
    }
    if (object.kind === "area" || object.kind === "radius") {
      return { x: anchor.x, y: anchor.y - 30 };
    }
    return { x: anchor.x, y: anchor.y - 18 };
  }

  drawMeasurement(object, colors) {
    const { ctx } = this;
    const text = measurementDisplay(this.scene, object);
    const position = this.measurementChipPosition(object);
    if (
      position.x < -80 ||
      position.x > this.width + 80 ||
      position.y < -30 ||
      position.y > this.height + 30
    ) {
      return;
    }

    ctx.save();
    ctx.font =
      '600 11px ui-sans-serif, -apple-system, "Segoe UI", Roboto, sans-serif';
    const paddingX = 7;
    const textWidth = ctx.measureText(text).width;
    const width = textWidth + paddingX * 2;
    const height = 20;
    const left = position.x - width / 2;
    const top = position.y - height;

    roundedRectPath(ctx, left, top, width, height, 6);
    ctx.fillStyle = colors.overlay;
    ctx.fill();
    const emphasized =
      this.selection.has(object.id) || this.hoverId === object.id;
    ctx.strokeStyle = emphasized
      ? colors.accent
      : withAlpha(object.color, 0.55);
    ctx.lineWidth = emphasized ? 1.5 : 1;
    ctx.stroke();

    ctx.fillStyle = colors.textStrong;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, position.x, top + height / 2 + 0.5);
    ctx.restore();

    this.measurementRects.set(object.id, {
      left,
      top,
      right: left + width,
      bottom: top + height,
    });
  }

  drawPreview(colors) {
    const preview = this.preview;
    if (!preview) return;
    const { ctx } = this;

    ctx.save();
    ctx.strokeStyle = colors.accent;
    ctx.fillStyle = colors.accent;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 5]);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    if (preview.segments) {
      for (const [a, b] of preview.segments) {
        const from = this.worldToScreen(a);
        const to = this.worldToScreen(b);
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.stroke();
      }
    }

    if (preview.lines) {
      for (const [a, b] of preview.lines) {
        const clipped = this.clippedScreenLine({
          type: "line",
          a,
          b,
        });
        if (!clipped) continue;
        ctx.beginPath();
        ctx.moveTo(clipped[0].x, clipped[0].y);
        ctx.lineTo(clipped[1].x, clipped[1].y);
        ctx.stroke();
      }
    }

    if (preview.circle) {
      const center = this.worldToScreen(preview.circle.center);
      ctx.beginPath();
      ctx.arc(
        center.x,
        center.y,
        Math.max(1, preview.circle.radius * this.view.scale),
        0,
        TAU,
      );
      ctx.stroke();
    }

    if (preview.polygon) {
      const points = preview.polygon.map((point) =>
        this.worldToScreen(point),
      );
      if (points.length >= 2) {
        ctx.beginPath();
        ctx.moveTo(points[0].x, points[0].y);
        for (let i = 1; i < points.length; i += 1) {
          ctx.lineTo(points[i].x, points[i].y);
        }
        ctx.stroke();
      }
    }

    ctx.setLineDash([]);
    if (preview.points) {
      for (const point of preview.points) {
        const screen = this.worldToScreen(point);
        ctx.beginPath();
        ctx.arc(screen.x, screen.y, 4, 0, TAU);
        ctx.fillStyle = colors.accent;
        ctx.fill();
      }
    }

    if (preview.snap) {
      const screen = this.worldToScreen(preview.snap);
      ctx.beginPath();
      ctx.arc(screen.x, screen.y, 8, 0, TAU);
      ctx.strokeStyle = colors.accent;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    if (preview.marquee) {
      const { x1, y1, x2, y2 } = preview.marquee;
      const left = Math.min(x1, x2);
      const top = Math.min(y1, y2);
      const width = Math.abs(x2 - x1);
      const height = Math.abs(y2 - y1);
      ctx.fillStyle = withAlpha(colors.accent, 0.08);
      ctx.strokeStyle = withAlpha(colors.accent, 0.5);
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.fillRect(left, top, width, height);
      ctx.strokeRect(left, top, width, height);
    }

    if (preview.label) {
      ctx.setLineDash([]);
      ctx.font =
        '600 11px ui-sans-serif, -apple-system, "Segoe UI", Roboto, sans-serif';
      const text = preview.label.text;
      const textWidth = ctx.measureText(text).width;
      const x = preview.label.x ?? this.width / 2;
      const y = preview.label.y ?? 24;
      roundedRectPath(
        ctx,
        x - textWidth / 2 - 8,
        y - 10,
        textWidth + 16,
        20,
        6,
      );
      ctx.fillStyle = colors.overlay;
      ctx.fill();
      ctx.strokeStyle = colors.border;
      ctx.stroke();
      ctx.fillStyle = colors.textStrong;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, x, y + 0.5);
    }

    ctx.restore();
  }

  hitTest(screenX, screenY, options = {}) {
    const tolerance = options.tolerance ?? 8;
    const point = { x: screenX, y: screenY };

    // 度量标签优先，方便点击选中/删除。
    for (const [id, rect] of this.measurementRects) {
      if (rectContains(rect, point, 2)) {
        return this.scene.get(id);
      }
    }

    let bestPoint = null;
    let bestPointDistance = Infinity;
    for (const object of this.scene.objects) {
      if (!object.visible || !object.valid || object.type !== "point") {
        continue;
      }
      const screen = this.worldToScreen(object);
      const distance = Math.hypot(screen.x - screenX, screen.y - screenY);
      if (distance <= tolerance + 2 && distance < bestPointDistance) {
        bestPoint = object;
        bestPointDistance = distance;
      }
    }
    if (bestPoint) return bestPoint;

    let best = null;
    let bestDistance = tolerance;
    let fillCandidate = null;

    for (const object of this.scene.objects) {
      if (!object.visible || !object.valid) continue;

      if (["segment", "line", "ray"].includes(object.type)) {
        const clipped = this.clippedScreenLine(object);
        if (!clipped) continue;
        const distance = distanceFromPointToSegment(
          screenX,
          screenY,
          clipped[0].x,
          clipped[0].y,
          clipped[1].x,
          clipped[1].y,
        );
        if (distance < bestDistance) {
          best = object;
          bestDistance = distance;
        }
        continue;
      }

      if (object.type === "circle") {
        const center = this.worldToScreen(object.center);
        const radius = object.radius * this.view.scale;
        const distance = Math.abs(
          Math.hypot(screenX - center.x, screenY - center.y) - radius,
        );
        if (distance < bestDistance) {
          best = object;
          bestDistance = distance;
        }
        continue;
      }

      if (object.type === "angle") {
        const vertex = this.worldToScreen(object.vertex);
        const world = this.screenToWorld({ x: screenX, y: screenY });
        const radial = Math.hypot(
          screenX - vertex.x,
          screenY - vertex.y,
        );
        const arcRadius = 27;
        const angle = Math.atan2(
          world.y - object.vertex.y,
          world.x - object.vertex.x,
        );
        if (
          Math.abs(radial - arcRadius) < tolerance + 2 &&
          angleInSweep(angle, object.start, object.sweep)
        ) {
          best = object;
          bestDistance = Math.abs(radial - arcRadius);
        } else if (radial < tolerance + 5) {
          best = object;
          bestDistance = radial;
        }
        continue;
      }

      if (object.type === "polygon") {
        const world = this.screenToWorld({ x: screenX, y: screenY });
        const vertices = object.vertices;
        const inside = pointInPolygon(world, vertices);
        let edgeDistance = Infinity;
        for (let i = 0; i < vertices.length; i += 1) {
          const a = this.worldToScreen(vertices[i]);
          const b = this.worldToScreen(
            vertices[(i + 1) % vertices.length],
          );
          edgeDistance = Math.min(
            edgeDistance,
            distanceFromPointToSegment(
              screenX,
              screenY,
              a.x,
              a.y,
              b.x,
              b.y,
            ),
          );
        }
        if (edgeDistance < bestDistance) {
          best = object;
          bestDistance = edgeDistance;
        }
        if (inside && !fillCandidate) {
          fillCandidate = object;
        }
      }
    }

    return best || fillCandidate;
  }

  findPointNear(worldPoint, tolerancePx = 10) {
    let best = null;
    let bestDistance = tolerancePx;
    for (const object of this.scene.objects) {
      if (
        !object.visible ||
        !object.valid ||
        object.type !== "point"
      ) {
        continue;
      }
      const screen = this.worldToScreen(object);
      const target = this.worldToScreen(worldPoint);
      const distance = Math.hypot(
        screen.x - target.x,
        screen.y - target.y,
      );
      if (distance < bestDistance) {
        best = object;
        bestDistance = distance;
      }
    }
    return best;
  }

  objectsInRect(rect) {
    const result = [];
    const normalized = {
      left: Math.min(rect.x1, rect.x2),
      right: Math.max(rect.x1, rect.x2),
      top: Math.min(rect.y1, rect.y2),
      bottom: Math.max(rect.y1, rect.y2),
    };

    for (const object of this.scene.objects) {
      if (!object.visible || !object.valid) continue;
      const anchors = [];

      if (object.type === "point") {
        anchors.push(this.worldToScreen(object));
      } else if (object.type === "measurement") {
        const chip = this.measurementRects.get(object.id);
        if (chip) {
          if (
            chip.left <= normalized.right &&
            chip.right >= normalized.left &&
            chip.top <= normalized.bottom &&
            chip.bottom >= normalized.top
          ) {
            result.push(object);
          }
        }
        continue;
      } else if (object.type === "circle") {
        const center = this.worldToScreen(object.center);
        anchors.push(center);
        const radius = object.radius * this.view.scale;
        if (
          center.x + radius < normalized.left ||
          center.x - radius > normalized.right ||
          center.y + radius < normalized.top ||
          center.y - radius > normalized.bottom
        ) {
          continue;
        }
        result.push(object);
        continue;
      } else if (object.type === "polygon") {
        for (const vertex of object.vertices) {
          anchors.push(this.worldToScreen(vertex));
        }
        const centroid = this.worldToScreen(object.centroid);
        anchors.push(centroid);
      } else if (object.type === "angle") {
        anchors.push(this.worldToScreen(object.vertex));
      } else if (["segment", "line", "ray"].includes(object.type)) {
        anchors.push(
          this.worldToScreen(object.a),
          this.worldToScreen(object.b),
        );
      }

      if (
        anchors.some((point) =>
          rectContains(normalized, point, 2),
        )
      ) {
        result.push(object);
      }
    }

    return result;
  }

  toDataURL() {
    this.render();
    return this.canvas.toDataURL("image/png");
  }
}
