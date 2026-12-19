const MIN_SPAN = 1e-6;
const MAX_SPAN = 1e9;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function hexToRgb(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/** 选取 "好看" 的刻度间隔（1 / 2 / 5 × 10^n） */
function niceStep(span, targetCount) {
  const rough = span / Math.max(1, targetCount);
  if (!Number.isFinite(rough) || rough <= 0) return 1;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rough)));
  const normalized = rough / magnitude;
  const multiplier =
    normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return multiplier * magnitude;
}

function formatTick(value, step) {
  if (Math.abs(value) < step * 1e-6) return "0";

  const abs = Math.abs(value);
  if (abs >= 1e6 || abs < 1e-4) {
    return value
      .toExponential(1)
      .replace("e+", "e")
      .replace(/\.0e/, "e");
  }

  const decimals = clamp(
    Math.max(0, -Math.floor(Math.log10(step) + 1e-9)),
    0,
    8,
  );
  return value
    .toFixed(decimals)
    .replace(/(\.\d*?)0+$/, "$1")
    .replace(/\.$/, "")
    .replace(/^-0$/, "0");
}

function forEachTick(min, max, step, callback) {
  const start = Math.ceil(min / step - 1e-9);
  const end = Math.floor(max / step + 1e-9);
  for (let i = start; i <= end; i++) callback(i * step, i);
}

/**
 * 画布绘图器：负责坐标变换、网格、曲线以及平移 / 缩放交互。
 */
export class Plot {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.onViewChange = options.onViewChange || (() => {});
    this.onPointerMove = options.onPointerMove || (() => {});

    this.view = { cx: 0, cy: 0, span: 20 };
    this.gridMode =
      options.gridMode === "polar" ? "polar" : "cartesian";
    this.functions = [];
    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.rafId = null;

    this.pointers = new Map();
    this.mode = null;
    this.pan = null;
    this.pinch = null;

    this.resize();
    this.bindEvents();

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
    window.addEventListener("resize", () => this.resize());
  }

  /* ------------------------------ 视图与尺寸 ----------------------------- */

  get xSpan() {
    return this.view.span;
  }

  get ySpan() {
    if (!this.width) return this.view.span;
    return this.view.span * (this.height / this.width);
  }

  get xMin() {
    return this.view.cx - this.xSpan / 2;
  }

  get xMax() {
    return this.view.cx + this.xSpan / 2;
  }

  get yMin() {
    return this.view.cy - this.ySpan / 2;
  }

  get yMax() {
    return this.view.cy + this.ySpan / 2;
  }

  getView() {
    return { ...this.view };
  }

  setView(view) {
    if (!view) return;
    const span = Number(view.span);
    const cx = Number(view.cx);
    const cy = Number(view.cy);
    this.view = {
      cx: Number.isFinite(cx) ? clamp(cx, -1e12, 1e12) : 0,
      cy: Number.isFinite(cy) ? clamp(cy, -1e12, 1e12) : 0,
      span: Number.isFinite(span) ? clamp(span, MIN_SPAN, MAX_SPAN) : 20,
    };
    this.requestRender();
  }

  resetView() {
    this.view = { cx: 0, cy: 0, span: 20 };
    this.emitViewChange();
    this.requestRender();
  }

  setFunctions(functions) {
    this.functions = functions;
    this.requestRender();
  }

  setGridMode(mode) {
    const next = mode === "polar" ? "polar" : "cartesian";
    if (this.gridMode === next) return;
    this.gridMode = next;
    this.requestRender();
  }

  getGridMode() {
    return this.gridMode;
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

  emitViewChange() {
    this.onViewChange(this.getView());
  }

  /* ------------------------------- 坐标变换 ------------------------------ */

  pxToX(px) {
    return this.view.cx + (px / this.width - 0.5) * this.xSpan;
  }

  pxToY(py) {
    return this.view.cy + (0.5 - py / this.height) * this.ySpan;
  }

  xToPx(x) {
    return ((x - this.xMin) / this.xSpan) * this.width;
  }

  yToPx(y) {
    return ((this.yMax - y) / this.ySpan) * this.height;
  }

  /* -------------------------------- 绘图 -------------------------------- */

  render() {
    const { ctx, width: w, height: h } = this;
    if (!w || !h) return;

    const styles = getComputedStyle(this.canvas);
    const color = (name, fallback) =>
      styles.getPropertyValue(name).trim() || fallback;

    const colors = {
      background: color("--plot-bg", "#ffffff"),
      grid: color("--plot-grid", "#eceff2"),
      gridMajor: color("--plot-grid-major", "#dfe3e7"),
      axis: color("--plot-axis", "#9aa2ac"),
      text: color("--plot-text", "#6f7883"),
    };

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = colors.background;
    ctx.fillRect(0, 0, w, h);

    const xMajor = niceStep(this.xSpan, Math.max(2, w / 90));
    const yMajor = niceStep(this.ySpan, Math.max(2, h / 68));
    const xMinor = xMajor / 5;
    const yMinor = yMajor / 5;

    if (this.gridMode === "polar") {
      this.drawPolarGrid(colors);
    } else {
      this.drawGrid(xMinor, yMinor, xMajor, yMajor, colors);
    }

    // 曲线画在网格上、坐标轴下
    this.drawCurves();

    this.drawAxes(colors);
    if (this.gridMode === "polar") {
      this.drawPolarLabels(colors);
    } else {
      this.drawTicksAndLabels(xMajor, yMajor, colors);
    }
  }

  drawGrid(xMinor, yMinor, xMajor, yMajor, colors) {
    const { ctx, width: w, height: h } = this;
    const minorVisibleX = (xMinor / this.xSpan) * w >= 7;
    const minorVisibleY = (yMinor / this.ySpan) * h >= 7;

    if (minorVisibleX) {
      ctx.beginPath();
      forEachTick(this.xMin, this.xMax, xMinor, (value, index) => {
        if (index % 5 === 0) return;
        const px = Math.round(this.xToPx(value)) + 0.5;
        ctx.moveTo(px, 0);
        ctx.lineTo(px, h);
      });
      ctx.strokeStyle = colors.grid;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    if (minorVisibleY) {
      ctx.beginPath();
      forEachTick(this.yMin, this.yMax, yMinor, (value, index) => {
        if (index % 5 === 0) return;
        const py = Math.round(this.yToPx(value)) + 0.5;
        ctx.moveTo(0, py);
        ctx.lineTo(w, py);
      });
      ctx.strokeStyle = colors.grid;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    ctx.beginPath();
    forEachTick(this.xMin, this.xMax, xMajor, (value) => {
      const px = Math.round(this.xToPx(value)) + 0.5;
      ctx.moveTo(px, 0);
      ctx.lineTo(px, h);
    });
    forEachTick(this.yMin, this.yMax, yMajor, (value) => {
      const py = Math.round(this.yToPx(value)) + 0.5;
      ctx.moveTo(0, py);
      ctx.lineTo(w, py);
    });
    ctx.strokeStyle = colors.gridMajor;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  polarGeometry() {
    const origin = { x: this.xToPx(0), y: this.yToPx(0) };
    const corners = [
      { x: this.xMin, y: this.yMin },
      { x: this.xMin, y: this.yMax },
      { x: this.xMax, y: this.yMin },
      { x: this.xMax, y: this.yMax },
    ];
    let maxRadius = 0;
    let minRadius = Infinity;
    for (const corner of corners) {
      const radius = Math.hypot(corner.x, corner.y);
      maxRadius = Math.max(maxRadius, radius);
      minRadius = Math.min(minRadius, radius);
    }
    const stepsPerMajor = 5;
    const major = niceStep(Math.max(maxRadius, 1e-9), 6);
    const minor = major / stepsPerMajor;
    const scale = this.width / this.xSpan;
    return { origin, minRadius, maxRadius, major, minor, scale };
  }

  drawPolarGrid(colors) {
    const { ctx } = this;
    const { origin, minRadius, maxRadius, major, minor, scale } =
      this.polarGeometry();
    if (!(maxRadius > 0) || !(scale > 0)) return;

    const minorVisible = minor * scale >= 7;
    if (minorVisible) {
      ctx.save();
      ctx.beginPath();
      const startIndex = Math.max(1, Math.floor(minRadius / minor));
      const count = Math.ceil(maxRadius / minor);
      for (let i = startIndex; i <= count; i += 1) {
        if (i % 5 === 0) continue;
        const radius = i * minor * scale;
        if (radius < 0.5) continue;
        ctx.moveTo(origin.x + radius, origin.y);
        ctx.arc(origin.x, origin.y, radius, 0, Math.PI * 2);
      }
      ctx.strokeStyle = colors.grid;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.beginPath();
    const majorStart = Math.max(1, Math.floor(minRadius / major));
    const majorCount = Math.ceil(maxRadius / major);
    for (let i = majorStart; i <= majorCount; i += 1) {
      const radius = i * major * scale;
      if (radius < 0.5) continue;
      ctx.moveTo(origin.x + radius, origin.y);
      ctx.arc(origin.x, origin.y, radius, 0, Math.PI * 2);
    }
    ctx.strokeStyle = colors.gridMajor;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    const spokeCount = 24;
    const extend = maxRadius * scale + 4;
    for (const majorSpoke of [false, true]) {
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < spokeCount; i += 1) {
        const majorLine = i % 2 === 0;
        if (majorLine !== majorSpoke) continue;
        const angle = (i * Math.PI * 2) / spokeCount;
        const dx = Math.cos(angle) * extend;
        const dy = Math.sin(angle) * extend;
        ctx.moveTo(origin.x, origin.y);
        ctx.lineTo(origin.x + dx, origin.y - dy);
      }
      ctx.strokeStyle = majorSpoke ? colors.gridMajor : colors.grid;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }
  }

  drawPolarLabels(colors) {
    const { ctx, width, height } = this;
    const { origin, maxRadius, major, scale } = this.polarGeometry();
    if (!(maxRadius > 0) || !(scale > 0)) return;

    ctx.save();
    ctx.font =
      '10px ui-sans-serif, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillStyle = colors.text;

    const majorCount = Math.ceil(maxRadius / major);
    for (let i = 1; i <= majorCount; i += 1) {
      const radius = i * major;
      const x = origin.x + radius * scale;
      if (x < 18 || x > width - 18) continue;
      if (origin.y < 12 || origin.y > height - 12) continue;
      this.drawText(formatTick(radius, major), x, origin.y - 4, colors);
    }

    const labelRadius =
      major * Math.max(1, Math.floor((maxRadius / major) * 0.58));
    const labelScale = labelRadius * scale;
    if (labelScale * 0.52 > 26) {
      ctx.textBaseline = "middle";
      for (let degree = 0; degree < 360; degree += 30) {
        const angle = (degree * Math.PI) / 180;
        const x = origin.x + Math.cos(angle) * labelScale;
        const y = origin.y - Math.sin(angle) * labelScale;
        if (x < 16 || x > width - 16 || y < 12 || y > height - 12) {
          continue;
        }
        this.drawText(`${degree}°`, x, y, colors);
      }
    }
    ctx.restore();
  }

  drawAxes(colors) {
    const { ctx, width: w, height: h } = this;
    const xAxisVisible = this.yMin <= 0 && this.yMax >= 0;
    const yAxisVisible = this.xMin <= 0 && this.xMax >= 0;

    ctx.beginPath();
    if (xAxisVisible) {
      const py = Math.round(this.yToPx(0)) + 0.5;
      ctx.moveTo(0, py);
      ctx.lineTo(w, py);
    }
    if (yAxisVisible) {
      const px = Math.round(this.xToPx(0)) + 0.5;
      ctx.moveTo(px, 0);
      ctx.lineTo(px, h);
    }
    ctx.strokeStyle = colors.axis;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  drawTicksAndLabels(xStep, yStep, colors) {
    const { ctx, width: w, height: h } = this;
    const xAxisVisible = this.yMin <= 0 && this.yMax >= 0;
    const yAxisVisible = this.xMin <= 0 && this.xMax >= 0;
    const axisY = this.yToPx(0);
    const axisX = this.xToPx(0);

    ctx.font =
      '11px ui-sans-serif, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.lineWidth = 1;
    ctx.strokeStyle = colors.axis;
    ctx.fillStyle = colors.text;

    // 坐标轴上的短刻度
    ctx.beginPath();
    if (xAxisVisible) {
      forEachTick(this.xMin, this.xMax, xStep, (value) => {
        const px = Math.round(this.xToPx(value)) + 0.5;
        ctx.moveTo(px, Math.round(axisY) - 3.5);
        ctx.lineTo(px, Math.round(axisY) + 3.5);
      });
    }
    if (yAxisVisible) {
      forEachTick(this.yMin, this.yMax, yStep, (value) => {
        const py = Math.round(this.yToPx(value)) + 0.5;
        ctx.moveTo(Math.round(axisX) - 3.5, py);
        ctx.lineTo(Math.round(axisX) + 3.5, py);
      });
    }
    ctx.stroke();

    // x 轴刻度文字
    let labelY;
    let labelBaseline;
    if (xAxisVisible && axisY < h - 26) {
      labelY = axisY + 15;
      labelBaseline = "middle";
    } else if (xAxisVisible) {
      labelY = axisY - 8;
      labelBaseline = "bottom";
    } else {
      labelY = h - 9;
      labelBaseline = "bottom";
    }

    ctx.textAlign = "center";
    ctx.textBaseline = labelBaseline;
    forEachTick(this.xMin, this.xMax, xStep, (value) => {
      if (Math.abs(value) < xStep * 1e-6) return;
      const px = this.xToPx(value);
      if (px < 14 || px > w - 14) return;
      this.drawText(formatTick(value, xStep), px, labelY, colors);
    });

    // y 轴刻度文字
    let labelX;
    let labelAlign;
    if (yAxisVisible && axisX < w - 54) {
      labelX = axisX + 7;
      labelAlign = "left";
    } else if (yAxisVisible) {
      labelX = axisX - 7;
      labelAlign = "right";
    } else {
      labelX = 8;
      labelAlign = "left";
    }

    ctx.textAlign = labelAlign;
    ctx.textBaseline = "middle";
    forEachTick(this.yMin, this.yMax, yStep, (value) => {
      if (Math.abs(value) < yStep * 1e-6) return;
      const py = this.yToPx(value);
      if (py < 8 || py > h - 8) return;
      this.drawText(formatTick(value, yStep), labelX, py, colors);
    });

    // 原点只标一个 0
    if (xAxisVisible && yAxisVisible) {
      let ox = axisX + 6;
      let align = "left";
      let oy = axisY + 15;
      if (ox > w - 14) {
        ox = axisX - 6;
        align = "right";
      }
      if (oy > h - 8) oy = axisY - 8;
      ctx.textAlign = align;
      ctx.textBaseline = "middle";
      this.drawText("0", ox, oy, colors);
    }
  }

  drawText(text, x, y, colors) {
    const { ctx } = this;
    ctx.lineJoin = "round";
    ctx.strokeStyle = colors.background;
    ctx.lineWidth = 3.5;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = colors.text;
    ctx.fillText(text, x, y);
  }

  getBoundsClip(func) {
    const bounds = func.bounds;
    if (!bounds) return null;
    const hasXMin = Number.isFinite(bounds.xMin);
    const hasXMax = Number.isFinite(bounds.xMax);
    const hasYMin = Number.isFinite(bounds.yMin);
    const hasYMax = Number.isFinite(bounds.yMax);
    if (!hasXMin && !hasXMax && !hasYMin && !hasYMax) return null;

    const left = hasXMin ? this.xToPx(bounds.xMin) : 0;
    const right = hasXMax ? this.xToPx(bounds.xMax) : this.width;
    const top = hasYMax ? this.yToPx(bounds.yMax) : 0;
    const bottom = hasYMin ? this.yToPx(bounds.yMin) : this.height;
    return {
      left,
      top,
      width: right - left,
      height: bottom - top,
      empty: right <= left || bottom <= top,
    };
  }

  withFunctionClip(func, draw) {
    const { ctx } = this;
    const clip = this.getBoundsClip(func);
    if (clip?.empty) return;
    ctx.save();
    if (clip) {
      ctx.beginPath();
      ctx.rect(clip.left, clip.top, clip.width, clip.height);
      ctx.clip();
    }
    draw();
    ctx.restore();
  }

  drawCurves() {
    const { ctx, width: w, height: h } = this;
    const visible = this.functions.filter(
      (func) =>
        func.visible &&
        (typeof func.fn === "function" ||
          (func.mode === "parametric" &&
            typeof func.fnX === "function" &&
            typeof func.fnY === "function") ||
          (func.mode === "system" &&
            Array.isArray(func.residuals) &&
            func.residuals.length > 0)),
    );

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();

    const gridCount = visible.reduce(
      (count, func) =>
        count +
        (func.mode === "implicit" || func.mode === "inequality" ? 1 : 0),
      0,
    );
    const implicitGrid = gridCount ? this.makeImplicitGrid(gridCount) : null;

    // 区域填充统一先画，保证所有曲线和边界位于填充之上
    for (const func of visible) {
      if (func.mode === "inequality") {
        this.withFunctionClip(func, () =>
          this.drawInequalityFill(func, implicitGrid),
        );
      }
    }

    for (const func of visible) {
      this.withFunctionClip(func, () => {
        if (func.mode === "inequality") {
          this.drawImplicitCurve(func, implicitGrid, {
            dashed: Boolean(func.strict),
          });
        } else if (func.mode === "implicit") {
          this.drawImplicitCurve(func, implicitGrid);
        } else if (func.mode === "polar") {
          this.drawPolarCurve(func);
        } else if (func.mode === "parametric") {
          this.drawParametricCurve(func);
        } else if (func.mode === "explicit-x") {
          this.drawExplicitXCurve(func);
        } else if (func.mode === "system") {
          this.drawSystemSolutions(func);
        } else {
          this.drawExplicitCurve(func);
        }
      });
    }

    ctx.restore();
  }

  extractContourSegments(values, cols, rows, xMin, yMin, dx, dy) {
    const segments = [];
    const index = (i, j) => j * (cols + 1) + i;
    for (let j = 0; j < rows; j += 1) {
      const y0 = yMin + j * dy;
      const y1 = y0 + dy;
      for (let i = 0; i < cols; i += 1) {
        const x0 = xMin + i * dx;
        const x1 = x0 + dx;
        const vTL = values[index(i, j + 1)];
        const vTR = values[index(i + 1, j + 1)];
        const vBR = values[index(i + 1, j)];
        const vBL = values[index(i, j)];
        if (
          !Number.isFinite(vTL) ||
          !Number.isFinite(vTR) ||
          !Number.isFinite(vBR) ||
          !Number.isFinite(vBL)
        ) {
          continue;
        }
        const sTL = vTL >= 0;
        const sTR = vTR >= 0;
        const sBR = vBR >= 0;
        const sBL = vBL >= 0;
        if (sTL === sTR && sTR === sBR && sBR === sBL) continue;

        const points = [];
        if (sTL !== sTR) {
          const t = vTL / (vTL - vTR);
          points.push({ edge: 0, x: x0 + dx * t, y: y1 });
        }
        if (sTR !== sBR) {
          const t = vTR / (vTR - vBR);
          points.push({ edge: 1, x: x1, y: y1 - dy * t });
        }
        if (sBL !== sBR) {
          const t = vBL / (vBL - vBR);
          points.push({ edge: 2, x: x0 + dx * t, y: y0 });
        }
        if (sTL !== sBL) {
          const t = vTL / (vTL - vBL);
          points.push({ edge: 3, x: x0, y: y1 - dy * t });
        }

        if (points.length === 2) {
          segments.push([points[0], points[1]]);
        } else if (points.length === 4) {
          const centerPositive = (vTL + vTR + vBR + vBL) / 4 >= 0;
          if (centerPositive) {
            if (sTL) {
              segments.push([points[0], points[1]]);
              segments.push([points[2], points[3]]);
            } else {
              segments.push([points[0], points[3]]);
              segments.push([points[1], points[2]]);
            }
          } else if (sTL) {
            segments.push([points[0], points[3]]);
            segments.push([points[1], points[2]]);
          } else {
            segments.push([points[0], points[1]]);
            segments.push([points[2], points[3]]);
          }
        }
      }
    }
    return segments;
  }

  intersectContourSegments(first, second) {
    const [a1, a2] = first;
    const [b1, b2] = second;
    if (
      Math.max(a1.x, a2.x) < Math.min(b1.x, b2.x) - 1e-9 ||
      Math.max(b1.x, b2.x) < Math.min(a1.x, a2.x) - 1e-9 ||
      Math.max(a1.y, a2.y) < Math.min(b1.y, b2.y) - 1e-9 ||
      Math.max(b1.y, b2.y) < Math.min(a1.y, a2.y) - 1e-9
    ) {
      return null;
    }
    const rX = a2.x - a1.x;
    const rY = a2.y - a1.y;
    const sX = b2.x - b1.x;
    const sY = b2.y - b1.y;
    const denominator = rX * sY - rY * sX;
    if (Math.abs(denominator) < 1e-12) return null;
    const qX = b1.x - a1.x;
    const qY = b1.y - a1.y;
    const t = (qX * sY - qY * sX) / denominator;
    const u = (qX * rY - qY * rX) / denominator;
    if (t < -1e-6 || t > 1 + 1e-6 || u < -1e-6 || u > 1 + 1e-6) {
      return null;
    }
    return { x: a1.x + t * rX, y: a1.y + t * rY };
  }

  refineSystemRoot(residuals, seedX, seedY, span) {
    let x = seedX;
    let y = seedY;
    const h = Math.max(1e-7, span * 1e-6);
    for (let iteration = 0; iteration < 20; iteration += 1) {
      let values;
      try {
        values = residuals.map((residual) => residual(x, y));
      } catch {
        return null;
      }
      if (values.some((value) => !Number.isFinite(value))) return null;

      const gradients = [];
      for (let index = 0; index < residuals.length; index += 1) {
        let fx;
        let fy;
        try {
          fx = residuals[index](x + h, y);
          fy = residuals[index](x, y + h);
        } catch {
          return null;
        }
        if (!Number.isFinite(fx) || !Number.isFinite(fy)) return null;
        gradients.push({
          gx: (fx - values[index]) / h,
          gy: (fy - values[index]) / h,
        });
      }

      let best = null;
      for (let i = 0; i < residuals.length; i += 1) {
        for (let j = i + 1; j < residuals.length; j += 1) {
          const det =
            gradients[i].gx * gradients[j].gy -
            gradients[i].gy * gradients[j].gx;
          if (!best || Math.abs(det) > Math.abs(best.det)) {
            best = { i, j, det };
          }
        }
      }
      if (!best || Math.abs(best.det) < 1e-14) return null;
      const a = gradients[best.i].gx;
      const b = gradients[best.i].gy;
      const c = gradients[best.j].gx;
      const d = gradients[best.j].gy;
      const e = values[best.i];
      const f = values[best.j];
      const dx = (-e * d + b * f) / best.det;
      const dy = (-a * f + e * c) / best.det;
      if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
      x += dx;
      y += dy;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      if (Math.hypot(dx, dy) <= 1e-10 * (1 + Math.abs(x) + Math.abs(y))) {
        break;
      }
    }

    let finalValues;
    try {
      finalValues = residuals.map((residual) => residual(x, y));
    } catch {
      return null;
    }
    const tolerance = 1e-5 * (1 + Math.hypot(x, y));
    if (
      finalValues.some(
        (value) => !Number.isFinite(value) || Math.abs(value) > tolerance,
      )
    ) {
      return null;
    }
    return { x, y };
  }

  solveSystemSolutions(func, xMin, xMax, yMin, yMax) {
    const residuals = func.residuals;
    if (!Array.isArray(residuals) || residuals.length === 0) return [];
    const cols = Math.max(
      40,
      Math.min(100, Math.round(this.width / 10)),
    );
    const rows = Math.max(
      40,
      Math.min(100, Math.round(this.height / 10)),
    );
    const dx = (xMax - xMin) / cols;
    const dy = (yMax - yMin) / rows;
    const index = (i, j) => j * (cols + 1) + i;

    const fields = residuals.map((residual) => {
      const values = new Float64Array((cols + 1) * (rows + 1));
      for (let j = 0; j <= rows; j += 1) {
        const y = yMin + j * dy;
        for (let i = 0; i <= cols; i += 1) {
          const x = xMin + i * dx;
          let value;
          try {
            value = residual(x, y);
          } catch {
            value = NaN;
          }
          values[index(i, j)] = Number.isFinite(value) ? value : NaN;
        }
      }
      return values;
    });

    const segmentsList = fields.map((values) =>
      this.extractContourSegments(values, cols, rows, xMin, yMin, dx, dy),
    );

    const candidates = [];
    const baseSegments = segmentsList[0];
    for (let other = 1; other < residuals.length; other += 1) {
      const otherSegments = segmentsList[other];
      for (const first of baseSegments) {
        for (const second of otherSegments) {
          const point = this.intersectContourSegments(first, second);
          if (point) candidates.push(point);
        }
      }
    }

    const span = Math.max(xMax - xMin, yMax - yMin);
    const dedupeTolerance = Math.max(
      1e-6,
      Math.hypot(xMax - xMin, yMax - yMin) * 1e-5,
    );
    const solutions = [];
    for (const candidate of candidates) {
      const refined = this.refineSystemRoot(
        residuals,
        candidate.x,
        candidate.y,
        span,
      );
      if (!refined) continue;
      if (
        refined.x < xMin - dedupeTolerance ||
        refined.x > xMax + dedupeTolerance ||
        refined.y < yMin - dedupeTolerance ||
        refined.y > yMax + dedupeTolerance
      ) {
        continue;
      }
      if (
        solutions.some(
          (point) =>
            Math.hypot(point.x - refined.x, point.y - refined.y) <
            dedupeTolerance,
        )
      ) {
        continue;
      }
      solutions.push(refined);
      if (solutions.length >= 500) break;
    }

    if (solutions.length === 0 && baseSegments.length > 0) {
      // 若所有方程沿第一条曲线都近似为零，则整条曲线都是解集
      const sampleCount = Math.min(baseSegments.length, 60);
      let coincident = true;
      for (let other = 1; other < residuals.length; other += 1) {
        const values = fields[other];
        let scale = 1;
        for (let i = 0; i < values.length; i += 1) {
          const value = values[i];
          if (Number.isFinite(value)) {
            scale = Math.max(scale, Math.abs(value));
          }
        }
        let nearZero = 0;
        let total = 0;
        for (let s = 0; s < sampleCount; s += 1) {
          const segment =
            baseSegments[Math.floor((s * baseSegments.length) / sampleCount)];
          const mx = (segment[0].x + segment[1].x) / 2;
          const my = (segment[0].y + segment[1].y) / 2;
          let value;
          try {
            value = residuals[other](mx, my);
          } catch {
            value = NaN;
          }
          if (!Number.isFinite(value)) continue;
          total += 1;
          if (Math.abs(value) <= 1e-2 * scale) nearZero += 1;
        }
        if (total === 0 || nearZero / total < 0.8) {
          coincident = false;
          break;
        }
      }
      if (coincident) {
        return { curve: baseSegments, points: [] };
      }
    }

    return { curve: null, points: solutions };
  }

  drawSystemSolutions(func) {
    const bounds = func.bounds || {};
    const xMin = Number.isFinite(bounds.xMin)
      ? Math.max(this.xMin, bounds.xMin)
      : this.xMin;
    const xMax = Number.isFinite(bounds.xMax)
      ? Math.min(this.xMax, bounds.xMax)
      : this.xMax;
    const yMin = Number.isFinite(bounds.yMin)
      ? Math.max(this.yMin, bounds.yMin)
      : this.yMin;
    const yMax = Number.isFinite(bounds.yMax)
      ? Math.min(this.yMax, bounds.yMax)
      : this.yMax;
    if (!(xMax > xMin) || !(yMax > yMin)) return;

    const result = this.solveSystemSolutions(
      func,
      xMin,
      xMax,
      yMin,
      yMax,
    );
    const { ctx } = this;
    if (result.curve) {
      ctx.save();
      ctx.beginPath();
      for (const [a, b] of result.curve) {
        ctx.moveTo(this.xToPx(a.x), this.yToPx(a.y));
        ctx.lineTo(this.xToPx(b.x), this.yToPx(b.y));
      }
      ctx.strokeStyle = func.color;
      ctx.lineWidth = 2;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.stroke();
      ctx.restore();
      return;
    }
    if (result.points.length === 0) return;
    ctx.save();
    for (const point of result.points) {
      const px = this.xToPx(point.x);
      const py = this.yToPx(point.y);
      if (
        !Number.isFinite(px) ||
        !Number.isFinite(py) ||
        px < -12 ||
        px > this.width + 12 ||
        py < -12 ||
        py > this.height + 12
      ) {
        continue;
      }
      ctx.beginPath();
      ctx.arc(px, py, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = func.color;
      ctx.globalAlpha = 0.22;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(px, py, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = func.color;
      ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  drawExplicitCurve(func) {
    const { ctx, width: w, height: h } = this;
    const asymptoteThreshold = this.ySpan * 2;
    const bounds = func.bounds || {};
    const xStart = Number.isFinite(bounds.xMin)
      ? Math.max(this.xMin, bounds.xMin)
      : this.xMin;
    const xEnd = Number.isFinite(bounds.xMax)
      ? Math.min(this.xMax, bounds.xMax)
      : this.xMax;
    if (!(xEnd > xStart)) return;
    const samples = Math.max(
      2,
      Math.ceil(((xEnd - xStart) / this.xSpan) * w),
    );

    ctx.beginPath();

    let started = false;
    let prevY = NaN;
    let prevPy = NaN;

    for (let i = 0; i <= samples; i++) {
      const ratio = i / samples;
      const x = xStart + ratio * (xEnd - xStart);
      const px = this.xToPx(x);

      let y;
      try {
        y = func.fn(x);
      } catch {
        started = false;
        continue;
      }

      if (!Number.isFinite(y)) {
        started = false;
        prevY = NaN;
        continue;
      }

      const py = this.yToPx(y);
      if (!Number.isFinite(py) || Math.abs(py) > 1e6) {
        started = false;
        prevY = NaN;
        continue;
      }

      if (!started) {
        ctx.moveTo(px, py);
        started = true;
      } else {
        const bigJump = Math.abs(py - prevPy) > h * 2;
        const signFlip = (prevY < 0 && y > 0) || (prevY > 0 && y < 0);
        const bothFar =
          Math.min(Math.abs(prevY), Math.abs(y)) > asymptoteThreshold;
        // 跳过竖直渐近线两侧的连线
        if (bigJump && signFlip && bothFar) {
          ctx.moveTo(px, py);
        } else {
          ctx.lineTo(px, py);
        }
      }

      prevY = y;
      prevPy = py;
    }

    ctx.strokeStyle = func.color;
    ctx.lineWidth = 2;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.stroke();
  }

  drawExplicitXCurve(func) {
    const { ctx, width: w, height: h } = this;
    const asymptoteThreshold = this.xSpan * 2;
    const bounds = func.bounds || {};
    const yStart = Number.isFinite(bounds.yMin)
      ? Math.max(this.yMin, bounds.yMin)
      : this.yMin;
    const yEnd = Number.isFinite(bounds.yMax)
      ? Math.min(this.yMax, bounds.yMax)
      : this.yMax;
    if (!(yEnd > yStart)) return;
    const samples = Math.max(
      2,
      Math.ceil(((yEnd - yStart) / this.ySpan) * h),
    );

    ctx.beginPath();

    let started = false;
    let prevX = NaN;
    let prevPx = NaN;

    for (let i = 0; i <= samples; i++) {
      const ratio = i / samples;
      const y = yStart + ratio * (yEnd - yStart);
      const py = this.yToPx(y);

      let x;
      try {
        x = func.fn(0, y);
      } catch {
        started = false;
        prevX = NaN;
        continue;
      }
      if (!Number.isFinite(x)) {
        started = false;
        prevX = NaN;
        continue;
      }
      const px = this.xToPx(x);
      if (!Number.isFinite(px) || Math.abs(px) > 1e6) {
        started = false;
        prevX = NaN;
        continue;
      }

      if (!started) {
        ctx.moveTo(px, py);
        started = true;
      } else {
        const bigJump = Math.abs(px - prevPx) > w * 2;
        const signFlip =
          (prevX < 0 && x > 0) || (prevX > 0 && x < 0);
        const bothFar =
          Math.min(Math.abs(prevX), Math.abs(x)) > asymptoteThreshold;
        if (bigJump && signFlip && bothFar) {
          ctx.moveTo(px, py);
        } else {
          ctx.lineTo(px, py);
        }
      }

      prevX = x;
      prevPx = px;
    }

    ctx.strokeStyle = func.color;
    ctx.lineWidth = 2;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.stroke();
  }

  getCurveRange(func) {
    const min = Number(func.range?.min);
    const max = Number(func.range?.max);
    if (Number.isFinite(min) && Number.isFinite(max) && max > min) {
      return { min, max };
    }
    return { min: 0, max: Math.PI * 2 };
  }

  curveSampleCount(span) {
    const periods = Math.max(1, Math.abs(span) / (Math.PI * 2));
    return Math.max(
      1800,
      Math.min(16000, Math.ceil(this.width * 2.5 * periods)),
    );
  }

  drawPolarCurve(func) {
    const range = this.getCurveRange(func);
    const samples = this.curveSampleCount(range.max - range.min);
    this.drawSampledCurve(func, range, samples, (theta) => {
      let radius;
      try {
        radius = func.fn(theta, 0);
      } catch {
        return null;
      }
      if (!Number.isFinite(radius)) return null;
      const x = radius * Math.cos(theta);
      const y = radius * Math.sin(theta);
      return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
    });
  }

  drawParametricCurve(func) {
    const range = this.getCurveRange(func);
    const samples = this.curveSampleCount(range.max - range.min);
    this.drawSampledCurve(func, range, samples, (t) => {
      let x;
      let y;
      try {
        x = func.fnX(t, 0);
        y = func.fnY(t, 0);
      } catch {
        return null;
      }
      return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
    });
  }

  drawSampledCurve(func, range, samples, evaluate) {
    const { ctx, width, height } = this;
    const maxJump = Math.max(width, height) * 1.5;
    let started = false;
    let previousX = NaN;
    let previousY = NaN;

    ctx.beginPath();
    for (let i = 0; i <= samples; i += 1) {
      const parameter =
        range.min + ((range.max - range.min) * i) / samples;
      const point = evaluate(parameter);
      if (!point) {
        started = false;
        continue;
      }

      const px = this.xToPx(point.x);
      const py = this.yToPx(point.y);
      if (
        !Number.isFinite(px) ||
        !Number.isFinite(py) ||
        Math.abs(px) > 1e6 ||
        Math.abs(py) > 1e6
      ) {
        started = false;
        continue;
      }

      if (!started) {
        ctx.moveTo(px, py);
        started = true;
      } else {
        const jump = Math.hypot(px - previousX, py - previousY);
        if (jump > maxJump) {
          ctx.moveTo(px, py);
        } else {
          ctx.lineTo(px, py);
        }
      }

      previousX = px;
      previousY = py;
    }

    ctx.strokeStyle = func.color;
    ctx.lineWidth = 2;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.setLineDash([]);
    ctx.stroke();
  }

  makeImplicitGrid(count) {
    // 控制总采样预算，隐式曲线越多，单条曲线网格越粗，避免拖动时卡顿
    const targetSamples = Math.max(
      22000,
      170000 / Math.max(1, count),
    );
    const step = Math.max(
      2,
      Math.sqrt((this.width * this.height) / targetSamples),
    );
    const cols = Math.max(2, Math.ceil(this.width / step));
    const rows = Math.max(2, Math.ceil(this.height / step));

    return {
      cols,
      rows,
      stepX: this.width / cols,
      stepY: this.height / rows,
    };
  }

  drawInequalityFill(func, grid) {
    if (!grid || !func.operator) return;

    const { ctx, width: w, height: h } = this;
    const { cols, rows } = grid;

    if (
      !this._inequalityMask ||
      this._inequalityMask.width !== cols ||
      this._inequalityMask.height !== rows
    ) {
      const canvas = document.createElement("canvas");
      canvas.width = cols;
      canvas.height = rows;
      const maskContext = canvas.getContext("2d");
      this._inequalityMask = {
        width: cols,
        height: rows,
        canvas,
        context: maskContext,
        image: maskContext.createImageData(cols, rows),
      };
    }

    const mask = this._inequalityMask;
    const data = mask.image.data;
    data.fill(0);

    const [red, green, blue] = hexToRgb(func.color);
    const alpha = 42;
    const operator = func.operator;

    for (let row = 0; row < rows; row++) {
      const y = this.yMax - ((row + 0.5) / rows) * this.ySpan;

      for (let col = 0; col < cols; col++) {
        const x = this.xMin + ((col + 0.5) / cols) * this.xSpan;
        const value = func.fn(x, y);

        let inside = false;
        if (Number.isFinite(value)) {
          if (operator === "<") inside = value < 0;
          else if (operator === "<=") inside = value <= 0;
          else if (operator === ">") inside = value > 0;
          else if (operator === ">=") inside = value >= 0;
        }

        if (!inside) continue;

        const index = (row * cols + col) * 4;
        data[index] = red;
        data[index + 1] = green;
        data[index + 2] = blue;
        data[index + 3] = alpha;
      }
    }

    mask.context.putImageData(mask.image, 0, 0);

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(
      mask.canvas,
      0,
      0,
      cols,
      rows,
      0,
      0,
      w,
      h,
    );
    ctx.restore();
  }

  drawImplicitCurve(func, grid, options = {}) {
    if (!grid) return;

    const { ctx, width: w, height: h } = this;
    const { cols, rows, stepX, stepY } = grid;

    if (
      !this._implicitBuffers ||
      this._implicitBuffers[0].length !== cols + 1
    ) {
      this._implicitBuffers = [
        new Float64Array(cols + 1),
        new Float64Array(cols + 1),
      ];
    }

    const hCount = (rows + 1) * cols;
    const vCount = rows * (cols + 1);
    const edgeCount = hCount + vCount;
    const graphKey = `${cols}x${rows}`;

    if (!this._implicitGraph || this._implicitGraph.key !== graphKey) {
      this._implicitGraph = {
        key: graphKey,
        degree: new Uint8Array(edgeCount),
        next1: new Int32Array(edgeCount),
        next2: new Int32Array(edgeCount),
        edgeX: new Float32Array(edgeCount),
        edgeY: new Float32Array(edgeCount),
        edgeIds: new Int32Array(4),
      };
    }

    const graph = this._implicitGraph;
    const degree = graph.degree;
    const next1 = graph.next1;
    const next2 = graph.next2;
    const edgeX = graph.edgeX;
    const edgeY = graph.edgeY;
    const edgeIds = graph.edgeIds;

    degree.fill(0);

    let prev = this._implicitBuffers[0];
    let current = this._implicitBuffers[1];
    let segmentCount = 0;

    const registerNeighbor = (edge, neighbor) => {
      if (degree[edge] === 0) {
        next1[edge] = neighbor;
        degree[edge] = 1;
      } else if (degree[edge] === 1) {
        next2[edge] = neighbor;
        degree[edge] = 2;
      }
    };

    const connect = (a, b) => {
      if (a === b) return;
      registerNeighbor(a, b);
      registerNeighbor(b, a);
      segmentCount += 1;
    };

    for (let i = 0; i <= cols; i++) {
      const x = this.xMin + (i / cols) * this.xSpan;
      prev[i] = func.fn(x, this.yMax);
    }

    for (let row = 0; row < rows; row++) {
      const yTop = this.yMax - (row / rows) * this.ySpan;
      const yBottom = this.yMax - ((row + 1) / rows) * this.ySpan;
      const pyTop = (row / rows) * h;
      const pyBottom = ((row + 1) / rows) * h;
      const yCenter = (yTop + yBottom) / 2;
      const topRow = row * cols;
      const bottomRow = (row + 1) * cols;
      const verticalOffset = hCount + row * (cols + 1);

      for (let i = 0; i <= cols; i++) {
        const x = this.xMin + (i / cols) * this.xSpan;
        current[i] = func.fn(x, yBottom);
      }

      for (let col = 0; col < cols; col++) {
        const vTL = prev[col];
        const vTR = prev[col + 1];
        const vBL = current[col];
        const vBR = current[col + 1];

        if (
          !Number.isFinite(vTL) ||
          !Number.isFinite(vTR) ||
          !Number.isFinite(vBL) ||
          !Number.isFinite(vBR)
        ) {
          continue;
        }

        const sTL = vTL >= 0;
        const sTR = vTR >= 0;
        const sBR = vBR >= 0;
        const sBL = vBL >= 0;

        if (sTL === sTR && sTR === sBR && sBR === sBL) continue;

        let count = 0;

        if (sTL !== sTR) {
          const id = topRow + col;
          const t = vTL / (vTL - vTR);
          edgeX[id] = col * stepX + stepX * t;
          edgeY[id] = pyTop;
          edgeIds[count++] = id;
        }
        if (sTR !== sBR) {
          const id = verticalOffset + col + 1;
          const t = vTR / (vTR - vBR);
          edgeX[id] = (col + 1) * stepX;
          edgeY[id] = pyTop + stepY * t;
          edgeIds[count++] = id;
        }
        if (sBL !== sBR) {
          const id = bottomRow + col;
          const t = vBL / (vBL - vBR);
          edgeX[id] = col * stepX + stepX * t;
          edgeY[id] = pyBottom;
          edgeIds[count++] = id;
        }
        if (sTL !== sBL) {
          const id = verticalOffset + col;
          const t = vTL / (vTL - vBL);
          edgeX[id] = col * stepX;
          edgeY[id] = pyTop + stepY * t;
          edgeIds[count++] = id;
        }

        if (count === 2) {
          connect(edgeIds[0], edgeIds[1]);
        } else if (count === 4) {
          // 马鞍形歧义：用格子中心的值决定两段曲线如何连接
          // 注意这里必须使用世界坐标，而不是画布像素坐标
          const centerX = this.xMin + ((col + 0.5) / cols) * this.xSpan;
          const centerValue = func.fn(centerX, yCenter);
          const centerPositive = Number.isFinite(centerValue)
            ? centerValue >= 0
            : sTL;

          if (centerPositive) {
            if (sTL) {
              connect(edgeIds[0], edgeIds[1]);
              connect(edgeIds[2], edgeIds[3]);
            } else {
              connect(edgeIds[0], edgeIds[3]);
              connect(edgeIds[1], edgeIds[2]);
            }
          } else if (sTL) {
            connect(edgeIds[0], edgeIds[3]);
            connect(edgeIds[1], edgeIds[2]);
          } else {
            connect(edgeIds[0], edgeIds[1]);
            connect(edgeIds[2], edgeIds[3]);
          }
        }
      }

      const swap = prev;
      prev = current;
      current = swap;
    }

    if (segmentCount === 0) return;

    const takeNeighbor = (edge) => {
      if (degree[edge] === 0) return -1;

      const neighbor = next1[edge];
      if (neighbor < 0) {
        degree[edge] = 0;
        return -1;
      }

      // 从 edge 的邻接表中移除 neighbor
      if (degree[edge] > 1) {
        next1[edge] = next2[edge];
        next2[edge] = -1;
      } else {
        next1[edge] = -1;
      }
      degree[edge] -= 1;

      // 从 neighbor 的邻接表中移除 edge
      if (next1[neighbor] === edge) {
        if (degree[neighbor] > 1) {
          next1[neighbor] = next2[neighbor];
          next2[neighbor] = -1;
        } else {
          next1[neighbor] = -1;
        }
      } else if (next2[neighbor] === edge) {
        next2[neighbor] = -1;
      }
      if (degree[neighbor] > 0) degree[neighbor] -= 1;

      return neighbor;
    };

    ctx.beginPath();

    // 将折线简化到亚像素误差内，显著减少复杂方程需要栅格化的线段数
    const toleranceSquared = 0.3 * 0.3;
    const pathX = [];
    const pathY = [];
    const stack = [];
    let keep = new Uint8Array(1024);
    let drawnSegments = 0;

    const simplifyPath = () => {
      const length = pathX.length;
      if (length <= 2) return;

      if (keep.length < length) {
        keep = new Uint8Array(length);
      } else {
        keep.fill(0, 0, length);
      }
      keep[0] = 1;
      keep[length - 1] = 1;

      stack.length = 0;
      stack.push(0, length - 1);

      while (stack.length > 0) {
        const end = stack.pop();
        const start = stack.pop();
        const ax = pathX[start];
        const ay = pathY[start];
        const bx = pathX[end];
        const by = pathY[end];
        const dx = bx - ax;
        const dy = by - ay;
        const lengthSquared = dx * dx + dy * dy;

        let farthest = -1;
        let maxDistance = toleranceSquared;

        for (let i = start + 1; i < end; i++) {
          let distance;
          if (lengthSquared === 0) {
            const px = pathX[i] - ax;
            const py = pathY[i] - ay;
            distance = px * px + py * py;
          } else {
            const cross = (pathX[i] - ax) * dy - (pathY[i] - ay) * dx;
            distance = (cross * cross) / lengthSquared;
          }
          if (distance > maxDistance) {
            maxDistance = distance;
            farthest = i;
          }
        }

        if (farthest !== -1) {
          keep[farthest] = 1;
          stack.push(start, farthest, farthest, end);
        }
      }

      let write = 0;
      for (let i = 0; i < length; i++) {
        if (!keep[i]) continue;
        pathX[write] = pathX[i];
        pathY[write] = pathY[i];
        write += 1;
      }
      pathX.length = write;
      pathY.length = write;
    };

    const walk = (startEdge) => {
      pathX.length = 0;
      pathY.length = 0;
      pathX.push(edgeX[startEdge]);
      pathY.push(edgeY[startEdge]);

      let edge = startEdge;

      while (degree[edge] > 0) {
        const neighbor = takeNeighbor(edge);
        if (neighbor < 0) break;
        pathX.push(edgeX[neighbor]);
        pathY.push(edgeY[neighbor]);
        edge = neighbor;
      }

      simplifyPath();
      if (pathX.length < 2) return;

      ctx.moveTo(pathX[0], pathY[0]);
      for (let i = 1; i < pathX.length; i++) {
        ctx.lineTo(pathX[i], pathY[i]);
        drawnSegments += 1;
      }
    };

    // 先画开放曲线，避免从中间断开；再处理闭合环
    for (let edge = 0; edge < edgeCount; edge++) {
      if (degree[edge] === 1) walk(edge);
    }
    for (let edge = 0; edge < edgeCount; edge++) {
      if (degree[edge] > 0) walk(edge);
    }

    if (drawnSegments === 0) return;

    ctx.save();
    ctx.strokeStyle = func.color;
    ctx.lineWidth = 2;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.setLineDash(options.dashed ? [6, 4] : []);
    ctx.stroke();
    ctx.restore();
  }

  /* ------------------------------- 交互事件 ------------------------------ */

  bindEvents() {
    const canvas = this.canvas;

    canvas.addEventListener("pointerdown", (event) => this.handlePointerDown(event));
    canvas.addEventListener("pointermove", (event) => this.handlePointerMove(event));
    canvas.addEventListener("pointerup", (event) => this.handlePointerEnd(event));
    canvas.addEventListener("pointercancel", (event) => this.handlePointerEnd(event));
    canvas.addEventListener("pointerleave", () => {
      if (this.pointers.size === 0) this.onPointerMove(null);
    });
    canvas.addEventListener(
      "wheel",
      (event) => this.handleWheel(event),
      { passive: false },
    );
  }

  eventPoint(event) {
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = this.width / (rect.width || 1);
    const scaleY = this.height / (rect.height || 1);
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    };
  }

  handlePointerDown(event) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.preventDefault();

    try {
      this.canvas.setPointerCapture(event.pointerId);
    } catch {
      /* 忽略不支持捕获的环境 */
    }

    const point = this.eventPoint(event);
    this.pointers.set(event.pointerId, point);

    if (this.pointers.size === 1) {
      this.beginPan(point);
    } else if (this.pointers.size === 2) {
      this.beginPinch();
    }

    this.emitPointer(point);
  }

  handlePointerMove(event) {
    const point = this.eventPoint(event);

    if (!this.pointers.has(event.pointerId)) {
      this.emitPointer(point);
      return;
    }

    this.pointers.set(event.pointerId, point);

    if (this.pointers.size === 1 && this.mode === "pan") {
      const { startX, startY, cx, cy, ySpan } = this.pan;
      this.view.cx = cx - ((point.x - startX) / this.width) * this.xSpan;
      this.view.cy =
        cy + ((point.y - startY) / this.height) * ySpan;
      this.emitViewChange();
      this.requestRender();
    } else if (this.pointers.size >= 2) {
      if (this.mode !== "pinch") this.beginPinch();
      this.updatePinch();
    }

    this.emitPointer(point);
  }

  handlePointerEnd(event) {
    try {
      this.canvas.releasePointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }

    this.pointers.delete(event.pointerId);

    if (this.pointers.size >= 2) {
      this.beginPinch();
    } else if (this.pointers.size === 1) {
      const [point] = this.pointers.values();
      this.beginPan(point);
    } else {
      this.mode = null;
      this.pan = null;
      this.pinch = null;
      this.canvas.classList.remove("is-dragging");
    }
  }

  beginPan(point) {
    this.mode = "pan";
    this.canvas.classList.add("is-dragging");
    this.pan = {
      startX: point.x,
      startY: point.y,
      cx: this.view.cx,
      cy: this.view.cy,
      span: this.view.span,
      ySpan: this.ySpan,
    };
    this.pinch = null;
  }

  beginPinch() {
    const [a, b] = [...this.pointers.values()];
    if (!a || !b) return;

    this.mode = "pinch";
    this.canvas.classList.add("is-dragging");
    this.pan = null;

    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;

    this.pinch = {
      startDistance: Math.max(
        1,
        Math.hypot(a.x - b.x, a.y - b.y),
      ),
      span: this.view.span,
      anchorX: this.pxToX(midX),
      anchorY: this.pxToY(midY),
    };
  }

  updatePinch() {
    const [a, b] = [...this.pointers.values()];
    if (!a || !b || !this.pinch) return;

    const distance = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;

    const newSpan = clamp(
      this.pinch.span * (this.pinch.startDistance / distance),
      MIN_SPAN,
      MAX_SPAN,
    );
    const newYSpan = newSpan * (this.height / this.width);

    this.view.span = newSpan;
    this.view.cx = this.pinch.anchorX - (midX / this.width - 0.5) * newSpan;
    this.view.cy =
      this.pinch.anchorY - (0.5 - midY / this.height) * newYSpan;

    this.emitViewChange();
    this.requestRender();
  }

  handleWheel(event) {
    event.preventDefault();
    if (event.deltaY === 0) return;

    const point = this.eventPoint(event);
    let delta = event.deltaY;
    if (event.deltaMode === 1) delta *= 16;
    else if (event.deltaMode === 2) delta *= this.height;

    delta = clamp(delta, -250, 250);
    const factor = Math.exp(delta * 0.0015);

    this.zoomAt(factor, point.x, point.y);
    this.emitPointer(point);
  }

  zoomAt(factor, px, py) {
    const newSpan = clamp(this.view.span * factor, MIN_SPAN, MAX_SPAN);
    if (newSpan === this.view.span) return;

    const anchorX = this.pxToX(px);
    const anchorY = this.pxToY(py);
    const newYSpan = newSpan * (this.height / this.width);

    this.view.span = newSpan;
    this.view.cx = anchorX - (px / this.width - 0.5) * newSpan;
    this.view.cy = anchorY - (0.5 - py / this.height) * newYSpan;

    this.emitViewChange();
    this.requestRender();
  }

  zoomAtCenter(factor) {
    this.zoomAt(factor, this.width / 2, this.height / 2);
  }

  emitPointer(point) {
    this.onPointerMove({
      x: this.pxToX(point.x),
      y: this.pxToY(point.y),
    });
  }
}
