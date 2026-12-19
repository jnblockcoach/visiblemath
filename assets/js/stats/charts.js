/**
 * 统计图与概率分布图绘制。
 * 使用 Canvas 2D，根据当前主题读取 CSS 颜色。
 */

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

const clamp = (value, min, max) =>
  Math.min(max, Math.max(min, value));

function cssColor(styles, name, fallback) {
  return styles.getPropertyValue(name).trim() || fallback;
}

function niceStep(span, targetCount = 6) {
  const rough = span / Math.max(1, targetCount);
  if (!Number.isFinite(rough) || rough <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const normalized = rough / magnitude;
  const multiplier =
    normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return multiplier * magnitude;
}

function formatTick(value, step) {
  if (Math.abs(value) < Math.abs(step) * 1e-7) return "0";
  const abs = Math.abs(value);
  if (abs >= 1e6 || (abs > 0 && abs < 1e-4)) {
    return value
      .toExponential(1)
      .replace("e+", "e")
      .replace(/\.0e/, "e");
  }
  const decimals = clamp(
    Math.max(0, -Math.floor(Math.log10(step) + 1e-9)),
    0,
    6,
  );
  return value
    .toFixed(decimals)
    .replace(/(\.\d*?)0+$/, "$1")
    .replace(/\.$/, "")
    .replace(/^-0$/, "0");
}

function formatNumber(value, digits = 3) {
  if (!Number.isFinite(value)) return "—";
  if (Math.abs(value) < 1e-10) return "0";
  const rounded = Number(value.toFixed(digits));
  if (Math.abs(rounded) >= 1e6 || (rounded !== 0 && Math.abs(rounded) < 1e-4)) {
    return rounded.toExponential(3).replace("e+", "e");
  }
  return String(rounded);
}

function roundedRectPath(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, width, height, radius);
  } else {
    ctx.rect(x, y, width, height);
  }
}

function truncateText(ctx, text, maxWidth) {
  const value = String(text);
  if (ctx.measureText(value).width <= maxWidth) return value;
  let result = value;
  while (
    result.length > 1 &&
    ctx.measureText(`${result}…`).width > maxWidth
  ) {
    result = result.slice(0, -1);
  }
  return `${result}…`;
}

function niceDomain(values, { includeZero = false, target = 5 } = {}) {
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    min = 0;
    max = 1;
  }
  if (includeZero) {
    min = Math.min(0, min);
    max = Math.max(0, max);
  }
  if (min === max) {
    const padding = Math.max(1, Math.abs(min) * 0.1);
    min -= padding;
    max += padding;
    if (includeZero && min > 0) min = 0;
    if (includeZero && max < 0) max = 0;
  }
  const step = niceStep(max - min, target);
  return {
    min: Math.floor(min / step) * step,
    max: Math.ceil(max / step) * step,
    step,
  };
}

export class StatsChart {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.lastDraw = null;

    this.resize();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
    window.addEventListener("resize", () => this.resize());
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    const dpr = clamp(window.devicePixelRatio || 1, 1, 2.5);
    if (
      width === this.width &&
      height === this.height &&
      dpr === this.dpr
    ) {
      return;
    }
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.lastDraw?.();
  }

  colors() {
    const styles = getComputedStyle(this.canvas);
    return {
      background: cssColor(styles, "--plot-bg", "#ffffff"),
      grid: cssColor(styles, "--plot-grid", "#eef0f2"),
      gridMajor: cssColor(styles, "--plot-grid-major", "#e0e4e8"),
      axis: cssColor(styles, "--plot-axis", "#a8b0b9"),
      text: cssColor(styles, "--plot-text", "#767f8a"),
      textStrong: cssColor(styles, "--text", "#1b1f24"),
      overlay: cssColor(styles, "--overlay", "rgba(255,255,255,0.9)"),
      border: cssColor(styles, "--border", "#e6e8eb"),
      accent: cssColor(styles, "--accent", "#2563eb"),
    };
  }

  begin() {
    const { ctx, width, height } = this;
    const colors = this.colors();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = colors.background;
    ctx.fillRect(0, 0, width, height);
    return colors;
  }

  renderData(view) {
    this.lastDraw = () => this.drawData(view);
    this.drawData(view);
  }

  renderDistribution(view) {
    this.lastDraw = () => this.drawDistributionView(view);
    this.drawDistributionView(view);
  }

  renderEmpty(message) {
    this.lastDraw = () => this.drawEmpty(message);
    this.drawEmpty(message);
  }

  drawEmpty(message) {
    const colors = this.begin();
    const { ctx, width, height } = this;
    ctx.fillStyle = colors.text;
    ctx.font =
      '12px ui-sans-serif, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(message, width / 2, height / 2);
  }

  drawTitle(text, colors) {
    const { ctx } = this;
    ctx.fillStyle = colors.textStrong;
    ctx.font =
      '600 13px ui-sans-serif, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(text, 66, 16);
  }

  drawNumericAxes(
    plot,
    xDomain,
    yDomain,
    colors,
    { xLabel, yLabel, xFormat, yFormat, yTicks, xTicks, xStepOverride } = {},
  ) {
    const { ctx } = this;
    const xStep =
      xStepOverride || niceStep(xDomain.max - xDomain.min, xTicks || 6);
    const yStep = yDomain.step || niceStep(yDomain.max - yDomain.min, yTicks || 5);
    const xMin = xDomain.min;
    const xMax = xDomain.max;
    const yMin = yDomain.min;
    const yMax = yDomain.max;
    const xPx = (value) =>
      plot.left + ((value - xMin) / (xMax - xMin || 1)) * plot.width;
    const yPx = (value) =>
      plot.bottom - ((value - yMin) / (yMax - yMin || 1)) * plot.height;

    ctx.save();
    ctx.font =
      '10px ui-sans-serif, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.textBaseline = "middle";

    const firstY = Math.ceil(yMin / yStep) * yStep;
    for (let value = firstY; value <= yMax + yStep * 1e-6; value += yStep) {
      const y = yPx(value);
      ctx.beginPath();
      ctx.moveTo(plot.left, y);
      ctx.lineTo(plot.right, y);
      ctx.strokeStyle =
        Math.abs(value) < yStep * 1e-6 ? colors.gridMajor : colors.grid;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = colors.text;
      ctx.textAlign = "right";
      ctx.fillText(
        yFormat ? yFormat(value) : formatTick(value, yStep),
        plot.left - 8,
        y,
      );
    }

    const firstX = Math.ceil(xMin / xStep) * xStep;
    for (let value = firstX; value <= xMax + xStep * 1e-6; value += xStep) {
      const x = xPx(value);
      ctx.beginPath();
      ctx.moveTo(x, plot.top);
      ctx.lineTo(x, plot.bottom);
      ctx.strokeStyle = colors.grid;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = colors.text;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(
        xFormat ? xFormat(value) : formatTick(value, xStep),
        x,
        plot.bottom + 8,
      );
    }

    ctx.beginPath();
    ctx.moveTo(plot.left, plot.top);
    ctx.lineTo(plot.left, plot.bottom);
    ctx.lineTo(plot.right, plot.bottom);
    ctx.strokeStyle = colors.axis;
    ctx.lineWidth = 1;
    ctx.stroke();

    if (xLabel) {
      ctx.fillStyle = colors.text;
      ctx.font =
        '10px ui-sans-serif, -apple-system, "Segoe UI", Roboto, sans-serif';
      ctx.textAlign = "right";
      ctx.textBaseline = "bottom";
      ctx.fillText(xLabel, plot.right, this.height - 4);
    }
    if (yLabel) {
      ctx.save();
      ctx.translate(14, plot.top + plot.height / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = colors.text;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(yLabel, 0, 0);
      ctx.restore();
    }
    ctx.restore();

    return { xPx, yPx };
  }

  drawCategoryAxes(categories, plot, yDomain, colors, yLabel) {
    const { ctx } = this;
    const yStep = yDomain.step;
    const yPx = (value) =>
      plot.bottom -
      ((value - yDomain.min) / (yDomain.max - yDomain.min || 1)) *
        plot.height;
    const slot = plot.width / Math.max(1, categories.length);
    const xPx = (index) => plot.left + slot * (index + 0.5);

    ctx.save();
    ctx.font =
      '10px ui-sans-serif, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.textBaseline = "middle";
    const firstY = Math.ceil(yDomain.min / yStep) * yStep;
    for (let value = firstY; value <= yDomain.max + yStep * 1e-6; value += yStep) {
      const y = yPx(value);
      ctx.beginPath();
      ctx.moveTo(plot.left, y);
      ctx.lineTo(plot.right, y);
      ctx.strokeStyle =
        Math.abs(value) < yStep * 1e-6 ? colors.gridMajor : colors.grid;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = colors.text;
      ctx.textAlign = "right";
      ctx.fillText(formatTick(value, yStep), plot.left - 8, y);
    }
    ctx.beginPath();
    ctx.moveTo(plot.left, plot.top);
    ctx.lineTo(plot.left, plot.bottom);
    ctx.lineTo(plot.right, plot.bottom);
    ctx.strokeStyle = colors.axis;
    ctx.stroke();

    ctx.fillStyle = colors.text;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const maxLabelWidth = Math.max(26, slot - 4);
    for (let index = 0; index < categories.length; index += 1) {
      const label = truncateText(ctx, categories[index].label, maxLabelWidth);
      ctx.fillText(label, xPx(index), plot.bottom + 8);
    }

    if (yDomain.min <= 0 && yDomain.max >= 0) {
      const zero = yPx(0);
      ctx.beginPath();
      ctx.moveTo(plot.left, zero);
      ctx.lineTo(plot.right, zero);
      ctx.strokeStyle = colors.axis;
      ctx.stroke();
    }
    if (yLabel) {
      ctx.save();
      ctx.translate(14, plot.top + plot.height / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = colors.text;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(yLabel, 0, 0);
      ctx.restore();
    }
    ctx.restore();
    return { xPx, yPx, slot };
  }

  drawData(view) {
    const { type } = view;
    if (type === "bar") this.drawBar(view);
    else if (type === "line") this.drawLine(view);
    else if (type === "pie") this.drawPie(view);
    else if (type === "histogram") this.drawHistogram(view);
    else if (type === "box") this.drawBox(view);
    else if (type === "scatter" || type === "trend") this.drawScatter(view);
    else this.drawEmpty("选择图表类型");
  }

  drawBar(view) {
    const categories = view.categories || [];
    if (categories.length === 0) {
      this.drawEmpty("暂无可绘制的数据");
      return;
    }
    const colors = this.begin();
    this.drawTitle(view.title || "条形图", colors);
    const values = categories.map((item) => item.value);
    const yDomain = niceDomain(values, { includeZero: true });
    const plot = {
      left: 58,
      right: this.width - 18,
      top: 44,
      bottom: this.height - 44,
      width: this.width - 76,
      height: this.height - 88,
    };
    const { xPx, yPx, slot } = this.drawCategoryAxes(
      categories,
      plot,
      yDomain,
      colors,
      view.yLabel || "数值",
    );
    const { ctx } = this;
    const zero = yPx(clamp(0, yDomain.min, yDomain.max));
    const barWidth = Math.max(3, Math.min(54, slot * 0.62));
    for (let index = 0; index < categories.length; index += 1) {
      const value = categories[index].value;
      const x = xPx(index);
      const y = yPx(value);
      ctx.fillStyle = PALETTE[index % PALETTE.length];
      const top = Math.min(zero, y);
      const height = Math.max(1, Math.abs(y - zero));
      roundedRectPath(ctx, x - barWidth / 2, top, barWidth, height, 3);
      ctx.fill();
    }
  }

  drawLine(view) {
    const categories = view.categories || [];
    if (categories.length === 0) {
      this.drawEmpty("暂无可绘制的数据");
      return;
    }
    const colors = this.begin();
    this.drawTitle(view.title || "折线图", colors);
    const values = categories.map((item) => item.value);
    const yDomain = niceDomain(values, { includeZero: true });
    const plot = {
      left: 58,
      right: this.width - 18,
      top: 44,
      bottom: this.height - 44,
      width: this.width - 76,
      height: this.height - 88,
    };
    const { xPx, yPx } = this.drawCategoryAxes(
      categories,
      plot,
      yDomain,
      colors,
      view.yLabel || "数值",
    );
    const { ctx } = this;
    ctx.save();
    ctx.beginPath();
    for (let index = 0; index < categories.length; index += 1) {
      const x = xPx(index);
      const y = yPx(categories[index].value);
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = colors.accent;
    ctx.lineWidth = 2;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.stroke();
    for (let index = 0; index < categories.length; index += 1) {
      const x = xPx(index);
      const y = yPx(categories[index].value);
      ctx.beginPath();
      ctx.arc(x, y, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = colors.accent;
      ctx.fill();
      ctx.strokeStyle = colors.background;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.restore();
  }

  drawPie(view) {
    const categories = (view.categories || []).filter(
      (item) => Number.isFinite(item.value) && item.value > 0,
    );
    if (categories.length === 0) {
      this.drawEmpty("扇形图需要至少一个正值数据");
      return;
    }
    const colors = this.begin();
    this.drawTitle(view.title || "扇形图", colors);
    const { ctx, width, height } = this;
    const total = categories.reduce((sum, item) => sum + item.value, 0);
    const legendWidth = Math.min(180, width * 0.34);
    const cx = Math.max(90, (width - legendWidth) / 2);
    const cy = height / 2 + 8;
    const radius = Math.max(
      26,
      Math.min(height * 0.33, (width - legendWidth) * 0.38),
    );
    let start = -Math.PI / 2;
    for (let index = 0; index < categories.length; index += 1) {
      const item = categories[index];
      const sweep = (item.value / total) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, start, start + sweep);
      ctx.closePath();
      ctx.fillStyle = PALETTE[index % PALETTE.length];
      ctx.fill();
      ctx.strokeStyle = colors.background;
      ctx.lineWidth = 2;
      ctx.stroke();
      start += sweep;
    }
    ctx.save();
    ctx.font =
      '10.5px ui-sans-serif, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.textBaseline = "middle";
    const legendX = width - legendWidth + 4;
    const lineHeight = 19;
    const maxItems = Math.max(1, Math.floor((height - 50) / lineHeight));
    for (let index = 0; index < Math.min(categories.length, maxItems); index += 1) {
      const item = categories[index];
      const y = 42 + index * lineHeight;
      ctx.fillStyle = PALETTE[index % PALETTE.length];
      ctx.beginPath();
      ctx.arc(legendX + 5, y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = colors.text;
      ctx.textAlign = "left";
      const percent = (item.value / total) * 100;
      const label = truncateText(
        ctx,
        `${item.label}  ${formatNumber(percent, 1)}%`,
        legendWidth - 18,
      );
      ctx.fillText(label, legendX + 15, y);
    }
    ctx.restore();
  }

  drawHistogram(view) {
    const bins = view.bins || [];
    if (bins.length === 0) {
      this.drawEmpty("暂无可绘制的数据");
      return;
    }
    const colors = this.begin();
    this.drawTitle(view.title || "直方图", colors);
    const xDomain = {
      min: bins[0].start,
      max: bins[bins.length - 1].end,
    };
    const maxCount = Math.max(1, ...bins.map((bin) => bin.count));
    const yStep = Math.max(1, Math.ceil(niceStep(maxCount, 5)));
    const yDomain = {
      min: 0,
      max: Math.ceil(maxCount / yStep) * yStep,
      step: yStep,
    };
    const plot = {
      left: 58,
      right: this.width - 18,
      top: 44,
      bottom: this.height - 44,
      width: this.width - 76,
      height: this.height - 88,
    };
    const { xPx, yPx } = this.drawNumericAxes(
      plot,
      xDomain,
      yDomain,
      colors,
      {
        xLabel: view.xLabel || "数值",
        yLabel: "频数",
        xTicks: 6,
        yTicks: 5,
      },
    );
    const { ctx } = this;
    const width = xPx(xDomain.max) - xPx(xDomain.min);
    const binWidth = width / bins.length;
    for (let index = 0; index < bins.length; index += 1) {
      const bin = bins[index];
      const x = xPx(bin.start);
      const y = yPx(bin.count);
      ctx.fillStyle = PALETTE[0];
      ctx.globalAlpha = 0.78;
      ctx.fillRect(
        x + 1,
        y,
        Math.max(1, binWidth - 2),
        plot.bottom - y,
      );
      ctx.globalAlpha = 1;
    }
  }

  drawBox(view) {
    const box = view.box;
    if (!box) {
      this.drawEmpty("暂无可绘制的数据");
      return;
    }
    const colors = this.begin();
    this.drawTitle(view.title || "箱线图", colors);
    const values = [
      box.min,
      box.max,
      ...(box.outliers || []),
    ];
    const yDomain = niceDomain(values, { includeZero: false, target: 5 });
    const plot = {
      left: 58,
      right: this.width - 18,
      top: 44,
      bottom: this.height - 44,
      width: this.width - 76,
      height: this.height - 88,
    };
    const { yPx } = this.drawNumericAxes(
      plot,
      { min: 0, max: 1 },
      yDomain,
      colors,
      {
        yLabel: view.yLabel || "数值",
        xTicks: 1,
        yTicks: 5,
        xFormat: () => "",
      },
    );
    const { ctx } = this;
    const centerX = (plot.left + plot.right) / 2;
    const boxWidth = Math.min(150, plot.width * 0.28);
    const drawLine = (y, x1, x2, width = 1.4, dash = []) => {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x1, y);
      ctx.lineTo(x2, y);
      ctx.strokeStyle = colors.textStrong;
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      ctx.stroke();
      ctx.restore();
    };
    const yQ1 = yPx(box.q1);
    const yQ3 = yPx(box.q3);
    const yMedian = yPx(box.median);
    const yLow = yPx(box.lowerWhisker);
    const yHigh = yPx(box.upperWhisker);
    drawLine(yHigh, centerX - boxWidth / 2, centerX + boxWidth / 2, 1.4);
    drawLine(yLow, centerX - boxWidth / 2, centerX + boxWidth / 2, 1.4);
    drawLine(yHigh, centerX, centerX, 1.2, [3, 3]);
    drawLine(yLow, centerX, centerX, 1.2, [3, 3]);
    ctx.save();
    ctx.fillStyle = "rgba(37, 99, 235, 0.12)";
    ctx.strokeStyle = colors.accent;
    ctx.lineWidth = 1.5;
    roundedRectPath(
      ctx,
      centerX - boxWidth / 2,
      yQ3,
      boxWidth,
      Math.max(1, yQ1 - yQ3),
      4,
    );
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    drawLine(yMedian, centerX - boxWidth / 2, centerX + boxWidth / 2, 2.4);
    ctx.fillStyle = colors.accent;
    for (const outlier of box.outliers || []) {
      ctx.beginPath();
      ctx.arc(centerX, yPx(outlier), 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = colors.text;
    ctx.font =
      '9.5px ui-sans-serif, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const labels = [
      ["上须", box.upperWhisker, yHigh],
      ["Q3", box.q3, yQ3],
      ["中位数", box.median, yMedian],
      ["Q1", box.q1, yQ1],
      ["下须", box.lowerWhisker, yLow],
    ];
    for (const [label, value, y] of labels) {
      ctx.fillText(
        `${label} ${formatNumber(value, 2)}`,
        centerX + boxWidth / 2 + 12,
        y,
      );
    }
  }

  drawScatter(view) {
    const points = (view.points || []).filter(
      (point) => Number.isFinite(point.x) && Number.isFinite(point.y),
    );
    if (points.length === 0) {
      this.drawEmpty("暂无可绘制的数据");
      return;
    }
    const colors = this.begin();
    this.drawTitle(view.title || (view.type === "trend" ? "趋势图" : "散点图"), colors);
    const xs = points.map((point) => point.x);
    const ys = points.map((point) => point.y);
    const xDomain = niceDomain(xs, { includeZero: false, target: 5 });
    const yDomain = niceDomain(ys, { includeZero: false, target: 5 });
    const plot = {
      left: 58,
      right: this.width - 18,
      top: 44,
      bottom: this.height - 44,
      width: this.width - 76,
      height: this.height - 88,
    };
    const { xPx, yPx } = this.drawNumericAxes(
      plot,
      xDomain,
      yDomain,
      colors,
      {
        xLabel: view.xLabel || "X",
        yLabel: view.yLabel || "Y",
        xTicks: 6,
        yTicks: 5,
      },
    );
    const { ctx } = this;
    ctx.save();
    for (const point of points) {
      ctx.beginPath();
      ctx.arc(xPx(point.x), yPx(point.y), 3.2, 0, Math.PI * 2);
      ctx.fillStyle = colors.accent;
      ctx.globalAlpha = 0.75;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    if (view.fit?.ok) {
      const min = Math.max(xDomain.min, Math.min(...xs));
      const max = Math.min(xDomain.max, Math.max(...xs));
      ctx.save();
      ctx.beginPath();
      ctx.rect(plot.left, plot.top, plot.width, plot.height);
      ctx.clip();
      ctx.beginPath();
      let started = false;
      for (let index = 0; index <= 180; index += 1) {
        const x = min + ((max - min) * index) / 180;
        const y = view.fit.predict(x);
        if (!Number.isFinite(y)) {
          started = false;
          continue;
        }
        const px = xPx(x);
        const py = yPx(y);
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
      ctx.strokeStyle = "#e11d48";
      ctx.lineWidth = 2;
      ctx.lineJoin = "round";
      ctx.stroke();
      ctx.restore();

      if (view.fit.equation) {
        const text = `${view.fit.equation}   R² = ${formatNumber(view.fit.r2, 4)}`;
        ctx.save();
        ctx.font =
          '10px ui-sans-serif, -apple-system, "Segoe UI", Roboto, sans-serif';
        ctx.textAlign = "right";
        ctx.textBaseline = "top";
        ctx.fillStyle = colors.textStrong;
        ctx.fillText(text, plot.right - 4, plot.top + 6);
        ctx.restore();
      }
    }
  }

  drawDistributionView(view) {
    const { distribution, params, range, mode } = view;
    if (!distribution || !range) {
      this.drawEmpty("暂无分布数据");
      return;
    }
    const discrete = distribution.type === "discrete";
    const colors = this.begin();
    this.drawTitle(view.title || distribution.name, colors);
    const isCdf = mode === "cdf";
    let values = [];
    let points = [];

    if (discrete) {
      const min = Math.round(range.min);
      const max = Math.round(range.max);
      for (let k = min; k <= max; k += 1) {
        points.push({
          x: k,
          y: isCdf
            ? distribution.cdf(k, params)
            : distribution.pmf(k, params),
        });
      }
    } else {
      const samples = 360;
      for (let index = 0; index <= samples; index += 1) {
        const x = range.min + ((range.max - range.min) * index) / samples;
        const y = isCdf
          ? distribution.cdf(x, params)
          : distribution.pdf(x, params);
        if (Number.isFinite(x) && Number.isFinite(y)) {
          points.push({ x, y });
        }
      }
    }

    if (isCdf) {
      values = points.map((point) => point.y);
    } else {
      values = points.map((point) => point.y);
    }
    let yDomain;
    if (isCdf) {
      yDomain = { min: 0, max: 1, step: 0.2 };
    } else {
      const finiteValues = values.filter((value) => Number.isFinite(value));
      const maxValue = finiteValues.length ? Math.max(...finiteValues) : 1;
      yDomain = niceDomain([0, maxValue], {
        includeZero: true,
        target: 5,
      });
      yDomain.min = 0;
    }
    const plot = {
      left: 58,
      right: this.width - 18,
      top: 44,
      bottom: this.height - 54,
      width: this.width - 76,
      height: this.height - 98,
    };
    const xDomain = niceDomain([range.min, range.max], {
      includeZero: false,
      target: 6,
    });
    const xStepOverride = discrete
      ? Math.max(1, Math.ceil(niceStep(xDomain.max - xDomain.min, 7)))
      : undefined;
    const { xPx, yPx } = this.drawNumericAxes(
      plot,
      xDomain,
      yDomain,
      colors,
      {
        xLabel: "x",
        yLabel: isCdf ? "F(x)" : distribution.type === "discrete" ? "概率 P(X=x)" : "概率密度 f(x)",
        xTicks: 7,
        yTicks: 5,
        xStepOverride,
        xFormat: (value) =>
          discrete ? String(Math.round(value)) : formatTick(value, xStepOverride || niceStep(xDomain.max - xDomain.min, 7)),
        yFormat: (value) => formatTick(value, yDomain.step),
      },
    );

    const { ctx } = this;
    const highlight = view.highlight;
    const inHighlight = (x) => {
      if (!highlight) return false;
      if (highlight.type === "point") {
        return Math.abs(x - highlight.x) < (discrete ? 0.5 : 1e-9);
      }
      if (highlight.type === "range") {
        return x >= highlight.a - (discrete ? 0.5 : 1e-9) &&
          x <= highlight.b + (discrete ? 0.5 : 1e-9);
      }
      if (highlight.type === "left") {
        return discrete ? x <= highlight.x : x <= highlight.x;
      }
      if (highlight.type === "right") {
        return discrete ? x >= highlight.x : x >= highlight.x;
      }
      return false;
    };

    if (!isCdf) {
      const finitePoints = points.filter((point) => Number.isFinite(point.y));
      if (discrete) {
        const slot =
          plot.width / Math.max(1, Math.round(range.max) - Math.round(range.min) + 1);
        const barWidth = Math.max(1.5, Math.min(18, slot * 0.72));
        for (const point of finitePoints) {
          const x = xPx(point.x);
          const y = yPx(point.y);
          ctx.fillStyle = inHighlight(point.x)
            ? "#e11d48"
            : colors.accent;
          ctx.globalAlpha = inHighlight(point.x) ? 0.95 : 0.72;
          ctx.fillRect(
            x - barWidth / 2,
            y,
            barWidth,
            Math.max(0.8, plot.bottom - y),
          );
          ctx.globalAlpha = 1;
        }
      } else {
        // 连续分布：先填充曲线下方，再画曲线。
        ctx.save();
        ctx.beginPath();
        let started = false;
        for (const point of finitePoints) {
          const x = xPx(point.x);
          const y = yPx(point.y);
          if (!started) {
            ctx.moveTo(x, plot.bottom);
            ctx.lineTo(x, y);
            started = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
        if (started) {
          const last = finitePoints[finitePoints.length - 1];
          ctx.lineTo(xPx(last.x), plot.bottom);
          ctx.closePath();
          ctx.fillStyle = "rgba(37, 99, 235, 0.08)";
          ctx.fill();
        }
        ctx.restore();

        if (highlight && highlight.type !== "point") {
          const a = highlight.type === "range"
            ? highlight.a
            : highlight.type === "right"
              ? highlight.x
              : range.min;
          const b = highlight.type === "range"
            ? highlight.b
            : highlight.type === "left"
              ? highlight.x
              : range.max;
          const start = Math.max(a, xDomain.min);
          const end = Math.min(b, xDomain.max);
          if (Number.isFinite(start) && Number.isFinite(end) && start < end) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(
              xPx(start),
              plot.top,
              Math.max(0, xPx(end) - xPx(start)),
              plot.height,
            );
            ctx.clip();
            ctx.beginPath();
            let started = false;
            for (const point of finitePoints) {
              const x = xPx(point.x);
              const y = yPx(point.y);
              if (!started) {
                ctx.moveTo(x, plot.bottom);
                ctx.lineTo(x, y);
                started = true;
              } else {
                ctx.lineTo(x, y);
              }
            }
            if (started) {
              const last = finitePoints[finitePoints.length - 1];
              ctx.lineTo(xPx(last.x), plot.bottom);
              ctx.closePath();
              ctx.fillStyle = "rgba(225, 29, 72, 0.2)";
              ctx.fill();
            }
            ctx.restore();
          }
        }

        ctx.save();
        ctx.beginPath();
        let curveStarted = false;
        for (const point of finitePoints) {
          const x = xPx(point.x);
          const y = yPx(point.y);
          if (!curveStarted) {
            ctx.moveTo(x, y);
            curveStarted = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.strokeStyle = colors.accent;
        ctx.lineWidth = 2;
        ctx.lineJoin = "round";
        ctx.stroke();
        ctx.restore();
      }
    } else if (discrete) {
      // 离散 CDF 使用阶梯线：先水平延伸到下一个 x，再竖直跳变。
      ctx.save();
      ctx.beginPath();
      if (points.length > 0) {
        ctx.moveTo(xPx(points[0].x), yPx(points[0].y));
        for (let index = 1; index < points.length; index += 1) {
          const previous = points[index - 1];
          const point = points[index];
          ctx.lineTo(xPx(point.x), yPx(previous.y));
          ctx.lineTo(xPx(point.x), yPx(point.y));
        }
      }
      ctx.strokeStyle = colors.accent;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.save();
      ctx.beginPath();
      let started = false;
      for (const point of points) {
        const x = xPx(point.x);
        const y = yPx(point.y);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.strokeStyle = colors.accent;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    if (
      highlight &&
      Number.isFinite(highlight.x) &&
      highlight.x >= xDomain.min &&
      highlight.x <= xDomain.max
    ) {
      ctx.save();
      ctx.strokeStyle = "#e11d48";
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(xPx(highlight.x), plot.top);
      ctx.lineTo(xPx(highlight.x), plot.bottom);
      ctx.stroke();
      ctx.restore();
    }
    if (highlight?.type === "range") {
      ctx.save();
      ctx.strokeStyle = "#e11d48";
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 3]);
      for (const value of [highlight.a, highlight.b]) {
        if (
          !Number.isFinite(value) ||
          value < xDomain.min ||
          value > xDomain.max
        ) {
          continue;
        }
        const x = xPx(value);
        ctx.beginPath();
        ctx.moveTo(x, plot.top);
        ctx.lineTo(x, plot.bottom);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}
