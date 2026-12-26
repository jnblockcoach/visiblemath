/**
 * y = f(x) 的数值函数分析。
 *
 * 说明：除特别标注外，结论来自数值采样、差分和数值求根；
 * 对无法可靠判断的项目会返回 HARD 提示。
 */

import { compileAstForAnalysis } from "./math.js?v=1.0.1";

export const ANALYSIS_HARD =
  "由于太过困难，这项分析使计算机无能为力。";

const ANALYSIS_MIN = -10;
const ANALYSIS_MAX = 10;
const SAMPLE_COUNT = 12001;
const MAX_ASYMPTOTE_POINTS = 10;
const TRIG_FUNCS = new Set(["sin", "cos", "tan", "sec", "csc", "cot"]);
const STEP_FUNCS = new Set([
  "floor",
  "ceil",
  "round",
  "trunc",
  "sign",
  "sgn",
]);
const NON_SMOOTH_FUNCS = new Set([
  ...STEP_FUNCS,
  "abs",
  "min",
  "max",
  "mod",
  "cbrt",
]);

function isIntegerExponent(node) {
  if (!node) return false;
  if (node.type === "number") {
    return Number.isInteger(node.value);
  }
  if (node.type === "unary" && (node.op === "-" || node.op === "+")) {
    return isIntegerExponent(node.argument);
  }
  return false;
}

function isPositiveConstantNode(node) {
  if (!node) return false;
  if (node.type === "number") return node.value > 0;
  if (node.type === "constant") {
    return node.name === "e" || node.name === "pi";
  }
  if (node.type === "unary" && node.op === "+") {
    return isPositiveConstantNode(node.argument);
  }
  return false;
}

const approx = (value, digits = 4) => {
  if (!Number.isFinite(value)) return value > 0 ? "+∞" : "-∞";
  if (Math.abs(value) < 5e-7) return "0";
  const abs = Math.abs(value);
  if (abs >= 1e6 || abs < 1e-4) {
    return value.toExponential(3).replace("e+", "e");
  }
  return String(Number(value.toFixed(digits)));
};

function formatPi(value) {
  if (Math.abs(value) < 1e-9) return "0";
  const ratio = value / Math.PI;
  for (let denominator = 1; denominator <= 12; denominator++) {
    const numerator = Math.round(ratio * denominator);
    if (Math.abs(ratio - numerator / denominator) < 1e-8) {
      const sign = numerator < 0 ? "-" : "";
      const top = Math.abs(numerator);
      if (top === 0) return "0";
      if (denominator === 1) {
        return `${sign}${top === 1 ? "" : top}π`;
      }
      return `${sign}${top === 1 ? "" : top}π/${denominator}`;
    }
  }
  return approx(value);
}

function formatInterval(a, b, leftOpen, rightOpen) {
  const left =
    a === -Infinity ? "(-∞" : `${leftOpen ? "(" : "["}${approx(a)}`;
  const right =
    b === Infinity ? "+∞)" : `${approx(b)}${rightOpen ? ")" : "]"}`;
  return `${left}, ${right}`;
}

function formatOpenInterval(a, b) {
  return formatInterval(a, b, true, true);
}

function joinIntervals(intervals) {
  return intervals
    .map(([a, b]) => formatOpenInterval(a, b))
    .join(" ∪ ");
}

function canonicalOffset(offset, spacing) {
  let value = offset % spacing;
  if (value < 0) value += spacing;
  const tolerance = 1e-7 * Math.max(1, Math.abs(spacing));
  if (Math.abs(value) < tolerance || Math.abs(value - spacing) < tolerance) {
    return 0;
  }
  return value;
}

function formatAsymptoteFamily(offset, spacing) {
  const base = canonicalOffset(offset, spacing);
  const offsetText = formatPi(base);
  const spacingText = formatPi(spacing);

  let formula;
  if (base === 0) {
    formula = `x = k·${spacingText}`;
  } else if (spacingText === "π") {
    formula = `x = ${offsetText} + kπ`;
  } else {
    formula = `x = ${offsetText} + k·${spacingText}`;
  }
  return `${formula}，k∈ℤ`;
}

/** 若整组点构成等比间距的等差数列，返回间距信息。 */
function uniformProgression(values) {
  if (values.length < 4) return null;
  const spacing = values[1] - values[0];
  if (!(spacing > 1e-4)) return null;

  const tolerance = 1e-4 * Math.max(1, Math.abs(spacing));
  for (let i = 2; i < values.length; i += 1) {
    if (Math.abs(values[i] - values[i - 1] - spacing) > tolerance) {
      return null;
    }
  }
  return { offset: values[0], spacing };
}

function pointText(x, y) {
  return `(${approx(x)}, ${approx(y)})`;
}

function dedupeSorted(values, tolerance = 1e-7) {
  const sorted = [...values].sort((a, b) => a - b);
  const result = [];
  for (const value of sorted) {
    if (
      result.length === 0 ||
      Math.abs(value - result[result.length - 1]) > tolerance
    ) {
      result.push(value);
    }
  }
  return result;
}

function walkAst(node, visitor) {
  if (!node) return;
  visitor(node);

  if (node.type === "unary") {
    walkAst(node.argument, visitor);
  } else if (node.type === "binary") {
    walkAst(node.left, visitor);
    walkAst(node.right, visitor);
  } else if (node.type === "call") {
    for (const arg of node.args) walkAst(arg, visitor);
  }
}

function collectStructure(ast) {
  const trigCalls = [];
  const denominatorNodes = [];
  let hasStep = false;
  let hasNonSmooth = false;
  let hasDivision = false;

  if (!ast) {
    return {
      trigCalls,
      denominatorNodes,
      hasStep,
      hasNonSmooth,
      hasDivision,
    };
  }

  walkAst(ast, (node) => {
    if (node.type === "binary" && (node.op === "/" || node.op === "%")) {
      hasDivision = true;
      denominatorNodes.push(node.right);
    }
    if (node.type === "binary" && node.op === "%") {
      hasNonSmooth = true;
    }
    if (
      node.type === "binary" &&
      node.op === "^" &&
      !isIntegerExponent(node.right) &&
      !isPositiveConstantNode(node.left)
    ) {
      hasNonSmooth = true;
    }
    if (node.type === "call") {
      if (TRIG_FUNCS.has(node.name)) trigCalls.push(node);
      if (STEP_FUNCS.has(node.name)) hasStep = true;
      if (NON_SMOOTH_FUNCS.has(node.name)) hasNonSmooth = true;
      if (node.name === "mod") hasDivision = true;
    }
  });

  return {
    trigCalls,
    denominatorNodes,
    hasStep,
    hasNonSmooth,
    hasDivision,
  };
}

function bisectDefined(definedAt, xa, xb, validA) {
  let lo = xa;
  let hi = xb;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    const valid = definedAt(mid);
    if (valid === validA) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return (lo + hi) / 2;
}

function bisectRoot(fn, xa, xb) {
  let lo = xa;
  let hi = xb;
  let flo = fn(lo);
  for (let i = 0; i < 70; i++) {
    const mid = (lo + hi) / 2;
    const fm = fn(mid);
    if (fm === null || !Number.isFinite(fm)) {
      // 数值不稳定时直接停止
      return mid;
    }
    if (fm === 0) return mid;
    if ((flo < 0 && fm > 0) || (flo > 0 && fm < 0)) {
      hi = mid;
    } else {
      lo = mid;
      flo = fm;
    }
  }
  return (lo + hi) / 2;
}

function goldenExtremum(fn, a, b, mode) {
  const ratio = (Math.sqrt(5) - 1) / 2;
  let lo = a;
  let hi = b;
  let c = hi - ratio * (hi - lo);
  let d = lo + ratio * (hi - lo);
  let fc = fn(c);
  let fd = fn(d);

  if (fc === null || fd === null) return (a + b) / 2;

  for (let i = 0; i < 60; i++) {
    const cBetter = mode === "max" ? fc > fd : fc < fd;
    if (cBetter) {
      hi = d;
      d = c;
      fd = fc;
      c = hi - ratio * (hi - lo);
      fc = fn(c);
      if (fc === null) break;
    } else {
      lo = c;
      c = d;
      fc = fd;
      d = lo + ratio * (hi - lo);
      fd = fn(d);
      if (fd === null) break;
    }
  }

  return (lo + hi) / 2;
}

function findRoots(fn, min, max, count = 3500) {
  const roots = [];
  let previousX = null;
  let previousY = null;

  for (let i = 0; i <= count; i++) {
    const x = min + ((max - min) * i) / count;
    const y = fn(x);

    if (y === null || !Number.isFinite(y)) {
      previousX = null;
      previousY = null;
      continue;
    }

    if (Math.abs(y) < 1e-12) {
      roots.push(x);
    } else if (
      previousY !== null &&
      ((previousY < 0 && y > 0) || (previousY > 0 && y < 0))
    ) {
      roots.push(bisectRoot(fn, previousX, x));
    }

    previousX = x;
    previousY = y;
  }

  return dedupeSorted(
    roots.filter((x) => Number.isFinite(x) && x >= min && x <= max),
    1e-6,
  );
}

class FunctionAnalysis {
  constructor({ fn, ast, parameters = {} }) {
    this.rawFn = fn;
    this.ast = ast;
    this.parameters = parameters;
    this.structure = collectStructure(ast);
    this.xs = new Float64Array(SAMPLE_COUNT);
    this.ys = new Float64Array(SAMPLE_COUNT);
    this.valid = new Uint8Array(SAMPLE_COUNT);
    this.validRuns = [];
    this.slopes = new Float64Array(SAMPLE_COUNT);
    this.slopeValid = new Uint8Array(SAMPLE_COUNT);
    this.extrema = [];
    this.inflections = [];
    this.trigInfo = [];
    this.trigFamilies = [];
    this.period = null;
    this.buildSamples();
  }

  value(x) {
    try {
      const value = this.rawFn(x);
      return Number.isFinite(value) ? value : null;
    } catch {
      return null;
    }
  }

  /** 用于定义域/尾部探测：±Infinity 仍视为有定义，NaN 才是无定义 */
  valueExtended(x) {
    try {
      const value = this.rawFn(x);
      return Number.isNaN(value) ? null : value;
    } catch {
      return null;
    }
  }

  defined(x) {
    return this.valueExtended(x) !== null;
  }

  buildSamples() {
    const dx = (ANALYSIS_MAX - ANALYSIS_MIN) / (SAMPLE_COUNT - 1);
    let runStart = -1;

    for (let i = 0; i < SAMPLE_COUNT; i++) {
      const x = ANALYSIS_MIN + i * dx;
      const value = this.value(x);
      this.xs[i] = x;
      this.ys[i] = value === null ? NaN : value;
      this.valid[i] = value === null ? 0 : 1;

      if (this.valid[i]) {
        if (runStart === -1) runStart = i;
      } else if (runStart !== -1) {
        this.validRuns.push({ start: runStart, end: i - 1 });
        runStart = -1;
      }
    }

    if (runStart !== -1) {
      this.validRuns.push({ start: runStart, end: SAMPLE_COUNT - 1 });
    }

    // 斜率
    for (let i = 0; i < SAMPLE_COUNT - 1; i++) {
      if (!this.valid[i] || !this.valid[i + 1]) continue;
      const dxv = this.xs[i + 1] - this.xs[i];
      const dy = this.ys[i + 1] - this.ys[i];
      if (dxv > 0) {
        this.slopes[i] = dy / dxv;
        this.slopeValid[i] = 1;
      }
    }
  }

  typicalScale() {
    let max = 1;
    for (let i = 0; i < SAMPLE_COUNT; i += 8) {
      if (this.valid[i] && Number.isFinite(this.ys[i])) {
        max = Math.max(max, Math.abs(this.ys[i]));
      }
    }
    return max;
  }

  slopeEpsilon() {
    return 1e-7;
  }

  sampleRange() {
    let min = Infinity;
    let max = -Infinity;
    let found = false;

    for (let i = 0; i < SAMPLE_COUNT; i++) {
      if (!this.valid[i]) continue;
      found = true;
      min = Math.min(min, this.ys[i]);
      max = Math.max(max, this.ys[i]);
    }

    return found ? { min, max } : null;
  }

  extendOuterBoundary(edgeX, direction) {
    const probes = [20, 100, 1000].map(
      (distance) => edgeX + direction * distance,
    );
    let lastDefined = edgeX;
    let foundUndefined = false;

    for (const probe of probes) {
      if (this.defined(probe)) {
        if (foundUndefined) return { uncertain: true };
        lastDefined = probe;
      } else if (!foundUndefined) {
        foundUndefined = true;
      }
    }

    if (!foundUndefined) return { infinite: true };

    return {
      boundary: bisectDefined(
        (x) => this.defined(x),
        lastDefined,
        probes[probes.findIndex((x) => !this.defined(x))],
        true,
      ),
    };
  }

  buildDomainIntervals() {
    if (!this.validRuns.length) {
      return { hard: true, intervals: [] };
    }

    const intervals = [];
    let uncertain = false;

    for (const run of this.validRuns) {
      let a;
      let leftOpen = true;
      let b;
      let rightOpen = true;

      if (run.start > 0) {
        const invalidX = this.xs[run.start - 1];
        const validX = this.xs[run.start];
        a = bisectDefined(
          (x) => this.defined(x),
          invalidX,
          validX,
          false,
        );
      } else {
        const ext = this.extendOuterBoundary(ANALYSIS_MIN, -1);
        if (ext.infinite) {
          a = -Infinity;
        } else if (ext.uncertain) {
          uncertain = true;
          a = ANALYSIS_MIN;
        } else {
          a = ext.boundary;
        }
      }

      if (run.end < SAMPLE_COUNT - 1) {
        const validX = this.xs[run.end];
        const invalidX = this.xs[run.end + 1];
        b = bisectDefined(
          (x) => this.defined(x),
          validX,
          invalidX,
          true,
        );
      } else {
        const ext = this.extendOuterBoundary(ANALYSIS_MAX, 1);
        if (ext.infinite) {
          b = Infinity;
        } else if (ext.uncertain) {
          uncertain = true;
          b = ANALYSIS_MAX;
        } else {
          b = ext.boundary;
        }
      }

      if (Number.isFinite(a)) {
        leftOpen = this.value(Math.round(a * 1e7) / 1e7) === null;
      }
      if (Number.isFinite(b)) {
        rightOpen = this.value(Math.round(b * 1e7) / 1e7) === null;
      }

      if (b > a + 1e-12) {
        intervals.push({ a, b, leftOpen, rightOpen });
      }
    }

    return { hard: uncertain && intervals.length === 0, intervals };
  }

  collectExclusions() {
    const exclusions = [];
    let tooMany = false;

    const constraints = [];

    for (const denominator of this.structure.denominatorNodes) {
      try {
        const compiled = compileAstForAnalysis(denominator);
        constraints.push((x) => {
          const value = compiled(x, this.parameters);
          return Number.isFinite(value) ? value : null;
        });
      } catch {
        /* ignore */
      }
    }

    for (const call of this.structure.trigCalls) {
      if (!["tan", "sec", "cot", "csc"].includes(call.name)) continue;
      try {
        const compiled = compileAstForAnalysis(call.args[0]);
        constraints.push((x) => {
          const value = compiled(x, this.parameters);
          if (!Number.isFinite(value)) return null;
          return ["tan", "sec"].includes(call.name)
            ? Math.cos(value)
            : Math.sin(value);
        });
      } catch {
        /* ignore */
      }
    }

    for (const constraint of constraints) {
      const roots = findRoots(constraint, -100, 100, 5000);
      // 求根会把 tan 等函数的极点以及被分母抵消的零点一并找出。
      // 对每个候选点检查原函数：只有无定义或真正发散的位置才属于定义域排除点。
      const meaningful = roots.filter(
        (x) => this.value(x) === null || this.isInfiniteAt(x),
      );
      if (meaningful.length > 20) tooMany = true;
      exclusions.push(...meaningful);
      if (exclusions.length > 30) {
        tooMany = true;
        break;
      }
    }

    return {
      tooMany,
      points: dedupeSorted(exclusions, 1e-5),
    };
  }

  analyzeTrigStructure() {
    let hard = false;

    for (const call of this.structure.trigCalls) {
      try {
        const compiled = compileAstForAnalysis(call.args[0]);
        const points = [-0.73, 0.41, 1.87];
        const values = points.map((x) => {
          const value = compiled(x, this.parameters);
          return Number.isFinite(value) ? value : null;
        });

        if (values.some((value) => value === null)) {
          hard = true;
          continue;
        }

        const slope1 = (values[1] - values[0]) / (points[1] - points[0]);
        const slope2 = (values[2] - values[1]) / (points[2] - points[1]);
        const tolerance =
          1e-6 * Math.max(1, Math.abs(slope1), Math.abs(slope2));

        if (Math.abs(slope1 - slope2) > tolerance) {
          hard = true;
          continue;
        }

        if (Math.abs(slope1) < 1e-10) continue;
        const intercept = values[0] - slope1 * points[0];
        const basePeriod =
          (call.name === "tan" || call.name === "cot"
            ? Math.PI
            : Math.PI * 2) / Math.abs(slope1);

        this.trigInfo.push({
          name: call.name,
          slope: slope1,
          intercept,
          basePeriod,
        });

        if (
          ["tan", "sec", "cot", "csc"].includes(call.name)
        ) {
          const spacing = Math.PI / Math.abs(slope1);
          const rootBase =
            (["tan", "sec"].includes(call.name)
              ? Math.PI / 2
              : 0) - intercept;
          const rawOffset = rootBase / slope1;
          let offset = ((rawOffset % spacing) + spacing) % spacing;
          if (Math.abs(offset) < 1e-9 || Math.abs(offset - spacing) < 1e-9) {
            offset = 0;
          }
          this.trigFamilies.push({
            offset,
            spacing,
            source: call.name,
          });
        }
      } catch {
        hard = true;
      }
    }

    return hard;
  }

  analyzePeriod() {
    if (this.trigInfo.length === 0) {
      if (this.structure.hasStep) {
        return { hard: true };
      }
      return { value: null };
    }

    const candidates = new Set();
    for (const info of this.trigInfo) {
      const base = info.basePeriod;
      for (let n = 1; n <= 10; n++) {
        const period = base * n;
        if (period >= 0.05 && period <= 40) {
          candidates.add(Number(period.toPrecision(12)));
        }
        const divided = base / n;
        if (divided >= 0.05 && divided <= 40) {
          candidates.add(Number(divided.toPrecision(12)));
        }
      }
    }

    const sorted = [...candidates].sort((a, b) => a - b);
    let validSamples = 0;
    const testPoints = [];
    for (let i = 0; i < 90; i++) {
      testPoints.push(-9.6 + (19.2 * i) / 89);
    }

    for (const period of sorted) {
      let pairs = 0;
      let good = true;

      for (const x of testPoints) {
        const a = this.value(x);
        const b = this.value(x + period);
        if (a === null || b === null) continue;
        pairs += 1;
        const tolerance =
          2e-5 * (1 + Math.abs(a) + Math.abs(b));
        if (Math.abs(a - b) > tolerance) {
          good = false;
        }
      }

      if (pairs >= 35) validSamples += 1;
      if (good && pairs >= 35) {
        return { value: period };
      }
    }

    return { value: null, uncertain: validSamples === 0 };
  }

  analyzeSymmetry() {
    let pairs = 0;
    let even = true;
    let odd = true;

    for (let i = 0; i < 80; i++) {
      const x = 0.05 + (9.5 * i) / 79;
      const a = this.value(x);
      const b = this.value(-x);
      if (a === null || b === null) continue;
      if (Math.abs(a) > 1e8 || Math.abs(b) > 1e8) continue;

      pairs += 1;
      const scale = 1 + Math.abs(a) + Math.abs(b);
      if (Math.abs(a - b) > 2e-5 * scale) even = false;
      if (Math.abs(a + b) > 2e-5 * scale) odd = false;
    }

    if (pairs < 8) return { insufficient: true, pairs };
    return { even, odd, pairs };
  }

  findRoots() {
    const roots = [];

    for (let i = 0; i < SAMPLE_COUNT; i++) {
      if (!this.valid[i]) continue;
      if (Math.abs(this.ys[i]) < 1e-10) roots.push(this.xs[i]);
    }

    for (let i = 0; i < SAMPLE_COUNT - 1; i++) {
      if (!this.valid[i] || !this.valid[i + 1]) continue;
      const a = this.ys[i];
      const b = this.ys[i + 1];
      if ((a < 0 && b > 0) || (a > 0 && b < 0)) {
        if (Math.abs(a) > 1e7 || Math.abs(b) > 1e7) continue;
        const root = bisectRoot(
          (x) => this.value(x),
          this.xs[i],
          this.xs[i + 1],
        );
        const residual = this.value(root);
        if (residual !== null && Math.abs(residual) < 1e-4) {
          roots.push(root);
        }
      }
    }

    for (const extremum of this.extrema) {
      if (Math.abs(extremum.y) < 1e-6) roots.push(extremum.x);
    }

    return dedupeSorted(roots, 1e-5).filter(
      (root) => root >= ANALYSIS_MIN && root <= ANALYSIS_MAX,
    );
  }

  findExtremaAndShape() {
    const eps = this.slopeEpsilon();
    const extrema = [];

    for (let i = 0; i < SAMPLE_COUNT - 2; i++) {
      if (!this.slopeValid[i] || !this.slopeValid[i + 1]) continue;
      const left = this.slopes[i];
      const right = this.slopes[i + 1];

      let mode = null;
      if (left > eps && right < -eps) mode = "max";
      else if (left < -eps && right > eps) mode = "min";
      if (!mode) continue;

      const a = this.xs[i];
      const b = this.xs[i + 2];
      const x = goldenExtremum(
        (t) => this.value(t),
        a,
        b,
        mode,
      );
      const y = this.value(x);
      if (y === null || Math.abs(y) > 1e7) continue;

      if (
        extrema.length === 0 ||
        Math.abs(x - extrema[extrema.length - 1].x) > 1e-4
      ) {
        extrema.push({ x, y, type: mode });
      }
    }

    // 拐点：用二阶差分寻找曲率符号变化
    const inflections = [];
    const d2At = (x) => {
      const h = 1e-3 * Math.max(1, Math.abs(x));
      const yp2 = this.value(x + 2 * h);
      const yp1 = this.value(x + h);
      const y0 = this.value(x);
      const ym1 = this.value(x - h);
      const ym2 = this.value(x - 2 * h);
      if (
        yp2 === null || yp1 === null || y0 === null ||
        ym1 === null || ym2 === null
      ) {
        return null;
      }
      return (
        (-yp2 + 16 * yp1 - 30 * y0 + 16 * ym1 - ym2) /
        (12 * h * h)
      );
    };

    let previous = null;
    for (let i = 1; i < SAMPLE_COUNT - 1; i += 2) {
      const x = this.xs[i];
      const d2 = d2At(x);
      if (d2 === null || !Number.isFinite(d2)) {
        previous = null;
        continue;
      }

      if (previous && d2 !== 0) {
        const a = previous.x;
        const b = x;
        const fa = previous.d2;
        const fb = d2;
        if (
          (fa < -1e-8 && fb > 1e-8) ||
          (fa > 1e-8 && fb < -1e-8)
        ) {
          let lo = a;
          let hi = b;
          let flo = fa;
          for (let k = 0; k < 50; k++) {
            const mid = (lo + hi) / 2;
            const fm = d2At(mid);
            if (fm === null) break;
            if ((flo < 0 && fm > 0) || (flo > 0 && fm < 0)) {
              hi = mid;
            } else {
              lo = mid;
              flo = fm;
            }
          }
          const root = (lo + hi) / 2;
          const y = this.value(root);
          if (
            y !== null &&
            Math.abs(y) < 1e8 &&
            (inflections.length === 0 ||
              Math.abs(root - inflections[inflections.length - 1].x) > 1e-4)
          ) {
            inflections.push({ x: root, y });
          }
        }
      }

      previous = { x, d2 };
    }

    this.extrema = extrema;
    this.inflections = inflections;
  }

  buildIntervalLists(roots, extraBoundaries = []) {
    const boundaries = dedupeSorted(
      [...extraBoundaries, ...roots].filter(
        (x) =>
          Number.isFinite(x) &&
          x >= ANALYSIS_MIN &&
          x <= ANALYSIS_MAX,
      ),
      1e-5,
    );

    const edges = [ANALYSIS_MIN, ...boundaries, ANALYSIS_MAX];
    return edges;
  }

  signIntervals(roots, verticals) {
    const edges = this.buildIntervalLists(roots, verticals);
    const positive = [];
    const negative = [];

    for (let i = 0; i < edges.length - 1; i++) {
      const a = edges[i];
      const b = edges[i + 1];
      if (b - a < 1e-8) continue;
      const mid = (a + b) / 2;
      const value = this.value(mid);
      if (value === null) continue;
      const target = value > 0 ? positive : value < 0 ? negative : null;
      if (target) target.push([a, b]);
    }

    return { positive, negative };
  }

  monotonicityIntervals() {
    const eps = this.slopeEpsilon();
    const intervals = [];
    let current = null;

    for (let i = 0; i < SAMPLE_COUNT - 1; i++) {
      if (!this.slopeValid[i]) {
        if (current) {
          intervals.push(current);
          current = null;
        }
        continue;
      }

      const slope = this.slopes[i];
      const direction =
        slope > eps ? "increasing" : slope < -eps ? "decreasing" : "flat";

      if (!current || current.direction !== direction) {
        if (current) intervals.push(current);
        current = {
          a: this.xs[i],
          b: this.xs[i + 1],
          direction,
        };
      } else {
        current.b = this.xs[i + 1];
      }
    }

    if (current) intervals.push(current);

    return intervals.filter(
      (interval) => interval.b - interval.a > 1e-7,
    );
  }

  convexityIntervals() {
    const intervals = [];
    let current = null;

    for (let i = 1; i < SAMPLE_COUNT - 1; i++) {
      if (
        !this.slopeValid[i - 1] ||
        !this.slopeValid[i] ||
        !this.slopeValid[i + 1]
      ) {
        if (current) {
          intervals.push(current);
          current = null;
        }
        continue;
      }

      const change = this.slopes[i] - this.slopes[i - 1];
      const tolerance =
        2e-9 * Math.max(1, Math.abs(this.slopes[i]));
      const direction =
        change > tolerance
          ? "convex"
          : change < -tolerance
            ? "concave"
            : "linear";

      if (!current || current.direction !== direction) {
        if (current) intervals.push(current);
        current = {
          a: this.xs[i - 1],
          b: this.xs[i + 1],
          direction,
        };
      } else {
        current.b = this.xs[i + 1];
      }
    }

    if (current) intervals.push(current);

    return intervals.filter(
      (interval) => interval.b - interval.a > 1e-6,
    );
  }

  limitBehavior(x, direction) {
    const values = [];
    const distances = [1e-2, 1e-3, 1e-4, 1e-5, 1e-6, 1e-7, 1e-8];

    for (const distance of distances) {
      const value = this.value(x + direction * distance);
      if (value !== null) values.push({ distance, value });
    }

    if (values.length === 0) {
      return { type: "unknown" };
    }

    const last = values[values.length - 1].value;
    const previous =
      values.length > 1 ? values[values.length - 2].value : last;
    const magnitude = Math.abs(last);
    const scale = 1 + Math.abs(last) + Math.abs(previous);
    const converged = Math.abs(last - previous) < 1e-3 * scale;

    if (magnitude > 1e5 && !converged) {
      return {
        type: "infinite",
        value: last,
        sign: Math.sign(last),
        samples: values,
      };
    }

    if (!converged && values.length >= 4) {
      // 例如 ln(x) 在 0 处增长较慢，也属于无界
      const trend = last - previous;
      const earlier = values[values.length - 3].value;
      const earlierTrend = previous - earlier;
      if (
        Math.abs(trend) > 1e-5 &&
        Math.abs(trend) >= Math.abs(earlierTrend) * 0.5 &&
        Math.sign(trend) === Math.sign(earlierTrend)
      ) {
        return {
          type: "infinite",
          value: last,
          sign: Math.sign(last),
          samples: values,
        };
      }
    }

    return {
      type: "finite",
      value: last,
      sign: Math.sign(last),
      samples: values,
    };
  }

  endpointBehaviors(intervals) {
    const behaviors = [];

    for (const interval of intervals) {
      let left;
      if (Number.isFinite(interval.a)) {
        const boundaryValue = this.value(
          Math.round(interval.a * 1e7) / 1e7,
        );
        left =
          boundaryValue !== null && !interval.leftOpen
            ? { type: "finite", value: boundaryValue }
            : this.limitBehavior(interval.a, 1);
      } else {
        left = this.tailBehavior(-1);
      }

      let right;
      if (Number.isFinite(interval.b)) {
        const boundaryValue = this.value(
          Math.round(interval.b * 1e7) / 1e7,
        );
        right =
          boundaryValue !== null && !interval.rightOpen
            ? { type: "finite", value: boundaryValue }
            : this.limitBehavior(interval.b, -1);
      } else {
        right = this.tailBehavior(1);
      }

      behaviors.push({ left, right });
    }

    return behaviors;
  }

  tailBehavior(direction) {
    const probes = [1e2, 1e3, 1e4, 1e5, 1e6].map(
      (distance) => direction * distance,
    );
    const values = probes
      .map((x) => ({ x, value: this.valueExtended(x) }))
      .filter((item) => item.value !== null);

    if (values.length < 2) return { type: "unknown" };

    const last = values[values.length - 1];
    const prev = values[values.length - 2];

    if (!Number.isFinite(last.value) || !Number.isFinite(prev.value)) {
      const sign = Math.sign(
        Number.isFinite(last.value) ? last.value : prev.value,
      );
      return { type: "infinite", sign };
    }

    const scale = 1 + Math.abs(last.value);
    const converged =
      Math.abs(last.value - prev.value) < 1e-3 * scale;

    if (converged) {
      let limit = last.value;
      if (
        Math.abs(limit) < 1e-4 &&
        Math.abs(last.value) <= Math.abs(prev.value) / 2
      ) {
        limit = 0;
      }
      return {
        type: "finite",
        value: limit,
      };
    }

    if (Math.abs(last.value) < 1e-4) {
      return { type: "finite", value: 0 };
    }

    // 斜渐近线：先检查 f(x)/x 与截距是否收敛
    const tail = values.slice(-3);
    if (tail.length === 3) {
      const mLast = tail[2].value / tail[2].x;
      const mPrev = tail[1].value / tail[1].x;
      const mFirst = tail[0].value / tail[0].x;
      const slopeConverged =
        Number.isFinite(mLast) &&
        Math.abs(mLast - mPrev) < 1e-3 * (1 + Math.abs(mLast)) &&
        Math.abs(mPrev - mFirst) < 5e-2 * (1 + Math.abs(mPrev));

      if (slopeConverged && Math.abs(mLast) > 1e-4) {
        const bLast = last.value - mLast * last.x;
        const bPrev = prev.value - mLast * prev.x;
        if (Math.abs(bLast - bPrev) < 1e-2 * (1 + Math.abs(bLast))) {
          return { type: "slant", m: mLast, b: bLast };
        }
      }
    }

    const magnitudes = values
      .slice(-4)
      .map((item) => Math.abs(item.value));
    const growing =
      magnitudes.length >= 3 &&
      magnitudes[magnitudes.length - 1] >
        magnitudes[magnitudes.length - 2] &&
      magnitudes[magnitudes.length - 2] >
        magnitudes[magnitudes.length - 3];

    if (Math.abs(last.value) > 1e5 || growing) {
      return {
        type: "infinite",
        sign: Math.sign(last.value),
        value: last.value,
      };
    }

    return { type: "unknown" };
  }

  isInfiniteAt(x) {
    const left = this.limitBehavior(x, -1);
    const right = this.limitBehavior(x, 1);
    return left.type === "infinite" || right.type === "infinite";
  }

  isPoleFamily(offset, spacing) {
    if (!(spacing > 1e-4)) return false;
    const base = canonicalOffset(offset, spacing);
    for (let k = -5; k <= 5; k += 1) {
      if (!this.isInfiniteAt(base + k * spacing)) return false;
    }
    return true;
  }

  analyzeVerticalAsymptotes(domain) {
    const exclusionCandidates = dedupeSorted(
      (domain.exclusions || []).filter(Number.isFinite),
      1e-5,
    );
    const boundaryCandidates = [];
    for (const interval of domain.intervals) {
      if (Number.isFinite(interval.a)) boundaryCandidates.push(interval.a);
      if (Number.isFinite(interval.b)) boundaryCandidates.push(interval.b);
    }

    const verifiedExclusions = exclusionCandidates.filter((x) =>
      this.isInfiniteAt(x),
    );
    const verifiedBoundaries = dedupeSorted(
      boundaryCandidates.filter(Number.isFinite),
      1e-5,
    ).filter((x) => this.isInfiniteAt(x));

    const formulas = [];
    const seenFormulas = new Set();
    const addFormula = (formula) => {
      if (!formula || seenFormulas.has(formula)) return;
      seenFormulas.add(formula);
      formulas.push(formula);
    };

    // 三角函数族只说明候选位置；先验证整个函数在该处是否真的发散。
    // 例如 1/tan(x) 在 tan 的极点处其实趋于 0，不能直接把它当作渐近线。
    const familyPoints = [];
    const progression = uniformProgression(verifiedExclusions);
    const progressionIsPole =
      progression &&
      this.isPoleFamily(progression.offset, progression.spacing);

    if (progressionIsPole) {
      addFormula(
        formatAsymptoteFamily(progression.offset, progression.spacing),
      );
    } else {
      for (const family of this.trigFamilies) {
        if (!this.isPoleFamily(family.offset, family.spacing)) continue;
        addFormula(formatAsymptoteFamily(family.offset, family.spacing));
        const base = canonicalOffset(family.offset, family.spacing);
        for (let k = -5; k <= 5; k += 1) {
          familyPoints.push(base + k * family.spacing);
        }
      }
    }

    const discrete = [];
    if (!progressionIsPole) {
      for (const x of verifiedExclusions) {
        if (
          familyPoints.some((point) => Math.abs(point - x) < 1e-5) ||
          discrete.some((point) => Math.abs(point - x) < 1e-5)
        ) {
          continue;
        }
        discrete.push(x);
      }
    }

    const knownPoints = [...familyPoints, ...verifiedExclusions];
    for (const x of verifiedBoundaries) {
      if (knownPoints.some((point) => Math.abs(point - x) < 1e-5)) {
        continue;
      }
      if (discrete.some((point) => Math.abs(point - x) < 1e-5)) continue;
      discrete.push(x);
    }
    discrete.sort((a, b) => a - b);

    return {
      formulas,
      discrete,
      points: dedupeSorted(
        [...verifiedExclusions, ...verifiedBoundaries, ...familyPoints],
        1e-5,
      ),
    };
  }

  analyzeAsymptotes(domain) {
    const verticals = this.analyzeVerticalAsymptotes(domain);

    const leftTail = this.tailBehavior(-1);
    const rightTail = this.tailBehavior(1);
    const horizontal = [];
    const slant = [];

    const addTail = (behavior, side) => {
      if (behavior.type === "finite") {
        horizontal.push(`x→${side}：y = ${approx(behavior.value)}`);
      } else if (behavior.type === "slant") {
        // 若函数本身近似一条直线，通常不称作斜渐近线
        const testX = side === "+∞" ? 20 : -20;
        const y = this.value(testX);
        if (y !== null) {
          const line = behavior.m * testX + behavior.b;
          if (Math.abs(y - line) < 1e-5 * (1 + Math.abs(y))) {
            return;
          }
        }
        let slopeText;
        if (Math.abs(behavior.m - 1) < 1e-6) slopeText = "x";
        else if (Math.abs(behavior.m + 1) < 1e-6) slopeText = "-x";
        else slopeText = `${approx(behavior.m)}x`;

        let line = `y = ${slopeText}`;
        if (Math.abs(behavior.b) >= 1e-6) {
          line += ` ${behavior.b >= 0 ? "+" : "-"} ${approx(
            Math.abs(behavior.b),
          )}`;
        }
        slant.push(`x→${side}：${line}`);
      }
    };

    addTail(leftTail, "-∞");
    addTail(rightTail, "+∞");

    return { verticals, horizontal, slant };
  }

  analyzeDiscontinuities(domain, verticals) {
    const points = [];

    for (const formula of verticals.formulas) {
      points.push(`${formula}（无穷间断）`);
    }
    for (const x of verticals.discrete) {
      points.push(`x = ${approx(x)}（无穷间断）`);
    }

    const verticalPoints = verticals.points || [];
    const isVertical = (x) =>
      verticalPoints.some((vertical) => Math.abs(vertical - x) <= 1e-5);

    for (const x of dedupeSorted(
      (domain.exclusions || []).filter(Number.isFinite),
      1e-5,
    )) {
      if (isVertical(x)) continue;
      // 求根时会把 tan 等函数的极点误当成零点；这类位置函数其实有定义，
      // 不能记作间断点。
      if (this.value(x) !== null) continue;

      const left = this.limitBehavior(x, -1);
      const right = this.limitBehavior(x, 1);
      if (left.type === "infinite" || right.type === "infinite") {
        points.push(`x = ${approx(x)}（无穷间断）`);
      } else if (left.type === "finite" && right.type === "finite") {
        if (Math.abs(left.value - right.value) > 1e-4) {
          points.push(`x = ${approx(x)}（跳跃间断）`);
        } else {
          points.push(`x = ${approx(x)}（可去间断）`);
        }
      } else {
        points.push(`x = ${approx(x)}`);
      }
    }

    if (this.structure.hasStep) {
      return {
        hard: true,
        points: [...new Set(points)],
      };
    }

    return {
      hard: false,
      points: [...new Set(points)],
    };
  }

  analyzeRange(domain) {
    if (
      domain.hard ||
      this.trigFamilies.length > 0 ||
      this.structure.hasStep
    ) {
      return null;
    }

    // 定义域内部孤立排除点会让数值值域分析不可靠
    for (const point of domain.exclusions || []) {
      for (const interval of domain.intervals) {
        if (
          point > interval.a + 1e-6 &&
          point < interval.b - 1e-6
        ) {
          return null;
        }
      }
    }

    const ranges = [];

    for (const interval of domain.intervals) {
      let min = Infinity;
      let max = -Infinity;
      let hasValue = false;

      for (let i = 0; i < SAMPLE_COUNT; i++) {
        if (!this.valid[i]) continue;
        const x = this.xs[i];
        if (x < interval.a || x > interval.b) continue;
        const value = this.ys[i];
        min = Math.min(min, value);
        max = Math.max(max, value);
        hasValue = true;
      }

      if (!hasValue) continue;

      const extremaInside = this.extrema.filter(
        (point) =>
          point.x > interval.a + 1e-9 &&
          point.x < interval.b - 1e-9,
      );
      for (const point of extremaInside) {
        min = Math.min(min, point.y);
        max = Math.max(max, point.y);
      }

      let lower = min;
      let upper = max;
      let lowerOpen = false;
      let upperOpen = false;
      let lowerAttained = true;
      let upperAttained = true;

      const { left, right } = this.endpointBehaviors([interval])[0];

      const applyBehavior = (behavior, side) => {
        if (behavior.type === "infinite") {
          if (behavior.sign > 0) {
            if (upper !== Infinity) upperOpen = true;
            upper = Infinity;
            upperAttained = false;
          } else {
            if (lower !== -Infinity) lowerOpen = true;
            lower = -Infinity;
            lowerAttained = false;
          }
          return;
        }

        if (behavior.type === "finite") {
          if (behavior.value < lower) {
            lower = behavior.value;
            lowerOpen = true;
            lowerAttained = false;
          } else if (behavior.value > upper) {
            upper = behavior.value;
            upperOpen = true;
            upperAttained = false;
          } else if (Math.abs(behavior.value - lower) < 1e-9) {
            lowerOpen = true;
          } else if (Math.abs(behavior.value - upper) < 1e-9) {
            upperOpen = true;
          }
          return;
        }

        if (behavior.type === "slant") {
          if (behavior.m > 0) {
            if (side === "left") {
              lower = -Infinity;
              lowerOpen = true;
              lowerAttained = false;
            } else {
              upper = Infinity;
              upperOpen = true;
              upperAttained = false;
            }
          } else if (behavior.m < 0) {
            if (side === "left") {
              upper = Infinity;
              upperOpen = true;
              upperAttained = false;
            } else {
              lower = -Infinity;
              lowerOpen = true;
              lowerAttained = false;
            }
          }
        }
      };

      applyBehavior(left, "left");
      applyBehavior(right, "right");

      if (!Number.isFinite(lower)) lowerOpen = true;
      if (!Number.isFinite(upper)) upperOpen = true;

      // 如果上下界由采样点或极值点取得，则该端点应闭合
      const lowerTolerance = 1e-7 * (1 + Math.abs(lower));
      const upperTolerance = 1e-7 * (1 + Math.abs(upper));
      if (
        lowerAttained &&
        Number.isFinite(lower) &&
        Math.abs(lower - min) <= lowerTolerance
      ) {
        lowerOpen = false;
      }
      if (
        upperAttained &&
        Number.isFinite(upper) &&
        Math.abs(upper - max) <= upperTolerance
      ) {
        upperOpen = false;
      }

      // 端点被包含时，边界值本身已经计入采样
      if (!interval.leftOpen && Number.isFinite(interval.a)) {
        const boundaryValue = this.value(interval.a);
        if (boundaryValue !== null) {
          if (Math.abs(boundaryValue - lower) < 1e-9) lowerOpen = false;
          if (Math.abs(boundaryValue - upper) < 1e-9) upperOpen = false;
        }
      }
      if (!interval.rightOpen && Number.isFinite(interval.b)) {
        const boundaryValue = this.value(interval.b);
        if (boundaryValue !== null) {
          if (Math.abs(boundaryValue - lower) < 1e-9) lowerOpen = false;
          if (Math.abs(boundaryValue - upper) < 1e-9) upperOpen = false;
        }
      }

      if (upper >= lower) {
        ranges.push({ lower, upper, lowerOpen, upperOpen });
      }
    }

    if (ranges.length === 0) return null;

    ranges.sort((a, b) => a.lower - b.lower);
    const merged = [];

    for (const range of ranges) {
      const last = merged[merged.length - 1];
      if (!last) {
        merged.push({ ...range });
        continue;
      }

      const overlap = range.lower < last.upper - 1e-9;
      const touching =
        Math.abs(range.lower - last.upper) <= 1e-9 &&
        !(last.upperOpen && range.lowerOpen);

      if (overlap || touching) {
        if (range.upper > last.upper + 1e-9) {
          last.upper = range.upper;
          last.upperOpen = range.upperOpen;
        } else if (Math.abs(range.upper - last.upper) <= 1e-9) {
          last.upperOpen = last.upperOpen && range.upperOpen;
        }
      } else {
        merged.push({ ...range });
      }
    }

    const texts = merged.map((range) =>
      formatInterval(
        range.lower,
        range.upper,
        range.lowerOpen,
        range.upperOpen,
      ),
    );

    if (texts.length > 6) return null;
    return { text: texts.join(" ∪ "), approximate: true };
  }

  computeTrigMeta() {
    const hard = this.analyzeTrigStructure();
    this.trigHard = hard;
    this.periodResult = this.analyzePeriod();
  }
}

function makeItem(key, label, result) {
  if (!result) return { key, label, hard: true, value: ANALYSIS_HARD };
  if (result.hard) return { key, label, hard: true, value: ANALYSIS_HARD };
  return {
    key,
    label,
    hard: false,
    value: result.value,
  };
}

function formatPointList(points, type = "point") {
  if (points.length === 0) return "无";
  const shown = points.slice(0, 10);
  const suffix = points.length > shown.length ? " …" : "";
  if (type === "root") {
    return shown.map((x) => `x = ${approx(x)}`).join("；") + suffix;
  }
  return shown.map((point) => pointText(point.x, point.y)).join("；") + suffix;
}

function formatExtremaList(points) {
  if (points.length === 0) return "无";
  const shown = points.slice(0, 10);
  const suffix = points.length > shown.length ? " …" : "";
  return (
    shown
      .map(
        (point) =>
          `${pointText(point.x, point.y)} ${
            point.type === "max" ? "极大值" : "极小值"
          }`,
      )
      .join("；") + suffix
  );
}

function formatIntervalsText(intervals) {
  if (!intervals || intervals.length === 0) return "无";
  if (intervals.length > 10) {
    return (
      intervals
        .slice(0, 10)
        .map(([a, b]) => formatOpenInterval(a, b))
        .join(" ∪ ") + " …"
    );
  }
  return joinIntervals(intervals);
}

export function analyzeFunction({ fn, ast, parameters = {} }) {
  const analysis = new FunctionAnalysis({ fn, ast, parameters });
  analysis.computeTrigMeta();
  analysis.findExtremaAndShape();
  const roots = analysis.findRoots();
  const symmetry = analysis.analyzeSymmetry();
  const periodResult = analysis.periodResult;
  const domain = analysis.buildDomainIntervals();
  const exclusions = analysis.collectExclusions();
  domain.exclusions = exclusions.points;

  if (
    analysis.trigFamilies.length > 0 ||
    exclusions.tooMany
  ) {
    domain.hard = true;
  }

  // 如果采样全部有效，但有有限的排除点，则直接描述 x ≠ ...
  let domainValue;
  if (domain.hard) {
    domainValue = null;
  } else if (analysis.validRuns.length === 1) {
    const run = analysis.validRuns[0];
    const coversAll =
      run.start === 0 &&
      run.end === SAMPLE_COUNT - 1 &&
      domain.intervals.length === 1 &&
      domain.intervals[0].a === -Infinity &&
      domain.intervals[0].b === Infinity;

    if (coversAll) {
      const extra = exclusions.points.filter(
        (x) => !Number.isFinite(analysis.value(x)),
      );
      if (extra.length === 0) {
        domainValue = "ℝ";
      } else if (extra.length <= 6) {
        domainValue = `ℝ \\ { ${extra.map((x) => approx(x)).join(", ")} }`;
      } else {
        domainValue = null;
      }
    }
  }

  if (domainValue === undefined) {
    if (!domain.hard && domain.intervals.length <= 6) {
      const formatted = domain.intervals
        .map((interval) =>
          formatInterval(
            interval.a,
            interval.b,
            interval.leftOpen,
            interval.rightOpen,
          ),
        )
        .join(" ∪ ");
      domainValue = formatted;
    } else {
      domainValue = null;
    }
  }

  const asymptotes = analysis.analyzeAsymptotes(domain);

  const finiteVerticalXs = asymptotes.verticals.points;

  if (finiteVerticalXs.length > 0) {
    const awayFromPoles = (x) =>
      finiteVerticalXs.every((vertical) => Math.abs(x - vertical) > 0.02);
    analysis.extrema = analysis.extrema.filter(
      (point) => awayFromPoles(point.x) && Math.abs(point.y) < 1e7,
    );
    analysis.inflections = analysis.inflections.filter(
      (point) => awayFromPoles(point.x) && Math.abs(point.y) < 1e6,
    );
  }

  const shapeHard =
    analysis.trigFamilies.length > 0 ||
    analysis.structure.hasStep;

  const discontinuities = analysis.analyzeDiscontinuities(
    domain,
    asymptotes.verticals,
  );
  const sign = analysis.signIntervals(roots, [
    ...domain.intervals
      .flatMap((interval) => [interval.a, interval.b])
      .filter(Number.isFinite),
    ...(domain.exclusions || []),
  ]);

  const monotonicity = analysis.monotonicityIntervals();
  const convexity = analysis.convexityIntervals();
  const range = analysis.analyzeRange(domain);

  const items = [];
  items.push(
    makeItem(
      "domain",
      "定义域",
      domainValue === null ? { hard: true } : { value: domainValue },
    ),
  );
  items.push(
    makeItem(
      "range",
      "值域",
      range ? { value: range.text } : { hard: true },
    ),
  );

  let symmetryValue;
  let parityValue;
  if (symmetry.hard) {
    symmetryValue = null;
    parityValue = null;
  } else if (symmetry.insufficient) {
    symmetryValue = "定义域不对称，未检测到关于 y 轴 / 原点的对称性";
    parityValue = "非奇非偶（定义域不对称）";
  } else {
    const { even, odd } = symmetry;
    if (even && odd) {
      symmetryValue = "关于 y 轴和原点都对称（零函数特例）";
      parityValue = "既是奇函数又是偶函数";
    } else if (even) {
      symmetryValue = "关于 y 轴对称";
      parityValue = "偶函数";
    } else if (odd) {
      symmetryValue = "关于原点对称";
      parityValue = "奇函数";
    } else {
      symmetryValue = "未检测到关于 y 轴 / 原点的对称性";
      parityValue = "非奇非偶";
    }
  }
  items.push(
    makeItem("symmetry", "对称性", symmetryValue === null ? { hard: true } : { value: symmetryValue }),
  );
  items.push(
    makeItem("parity", "奇偶性", parityValue === null ? { hard: true } : { value: parityValue }),
  );

  const sampledForConstant = analysis.sampleRange();
  const isConstant =
    sampledForConstant !== null &&
    Math.abs(sampledForConstant.max - sampledForConstant.min) <
      1e-9 * (1 + Math.abs(sampledForConstant.max));

  let periodValue = null;
  if (isConstant) {
    periodValue = "任意正数（常函数）";
  } else if (periodResult.hard) {
    periodValue = null;
  } else if (periodResult.value === null) {
    periodValue =
      periodResult.uncertain
        ? null
        : "未检测到周期";
  } else {
    const period = periodResult.value;
    periodValue = `${formatPi(period)}（数值检测；k·T 也是周期）`;
  }
  items.push(
    makeItem("period", "周期", periodValue === null ? { hard: true } : { value: periodValue }),
  );

  items.push(
    makeItem("x-intercepts", "x 轴零点", { value: formatPointList(roots, "root") }),
  );

  const y0 = analysis.value(0);
  items.push(
    makeItem(
      "y-intercept",
      "y 轴零点",
      y0 === null ? { value: "无（x=0 不在定义域内）" } : { value: pointText(0, y0) },
    ),
  );

  const positive = formatIntervalsText(sign.positive);
  const negative = formatIntervalsText(sign.negative);
  items.push(
    makeItem("sign", "正负性", {
      value: `f(x) > 0：${positive}\nf(x) < 0：${negative}`,
    }),
  );

  const verticalLines = [...asymptotes.verticals.formulas];
  const shownAsymptotes = asymptotes.verticals.discrete.slice(
    0,
    MAX_ASYMPTOTE_POINTS,
  );
  for (const x of shownAsymptotes) {
    verticalLines.push(`x = ${approx(x)}`);
  }
  if (asymptotes.verticals.discrete.length > MAX_ASYMPTOTE_POINTS) {
    verticalLines.push(
      `…（共 ${asymptotes.verticals.discrete.length} 个极点）`,
    );
  }
  const verticalValue =
    verticalLines.length === 0
      ? "未检测到垂直渐近线"
      : verticalLines.join("\n");
  items.push(
    makeItem("asymptote-vertical", "垂直渐近线", {
      value: verticalValue,
    }),
  );

  const horizontalValue =
    asymptotes.horizontal.length === 0
      ? "未检测到水平渐近线"
      : asymptotes.horizontal.join("\n");
  items.push(
    makeItem("asymptote-horizontal", "水平渐近线", {
      value: horizontalValue,
    }),
  );

  const slantValue =
    asymptotes.slant.length === 0
      ? "未检测到斜渐近线"
      : asymptotes.slant.join("\n");
  items.push(
    makeItem("asymptote-slant", "斜渐近线", {
      value: slantValue,
    }),
  );

  items.push(
    makeItem(
      "extrema",
      "极值点",
      shapeHard
        ? { hard: true }
        : { value: formatExtremaList(analysis.extrema) },
    ),
  );

  let discontinuityValue;
  if (discontinuities.hard) {
    discontinuityValue = null;
  } else if (discontinuities.points.length === 0) {
    discontinuityValue = "未检测到间断点";
  } else {
    discontinuityValue =
      discontinuities.points.slice(0, 10).join("\n") +
      (discontinuities.points.length > 10 ? "\n…" : "");
  }
  items.push(
    makeItem(
      "discontinuities",
      "间断点",
      discontinuityValue === null
        ? { hard: true }
        : { value: discontinuityValue },
    ),
  );

  const hasExpectedDiscontinuity =
    discontinuities.points.length > 0 || analysis.trigFamilies.length > 0;
  let continuityValue;
  if (analysis.structure.hasStep) {
    continuityValue = null;
  } else if (hasExpectedDiscontinuity) {
    continuityValue = "在定义域内连续（定义域边界 / 极点除外）";
  } else {
    continuityValue = "在定义域内连续";
  }
  items.push(
    makeItem(
      "continuity",
      "连续性",
      continuityValue === null ? { hard: true } : { value: continuityValue },
    ),
  );

  const hasFiniteDomainBoundary = domain.intervals.some(
    (interval) => Number.isFinite(interval.a) || Number.isFinite(interval.b),
  );

  let differentiabilityValue;
  if (analysis.structure.hasNonSmooth) {
    differentiabilityValue = null;
  } else if (hasExpectedDiscontinuity) {
    differentiabilityValue = "在定义域内部可导（极点/边界点不计入）";
  } else if (hasFiniteDomainBoundary) {
    differentiabilityValue = "在定义域内部可导（边界点需单侧判断）";
  } else {
    differentiabilityValue = "在定义域内可导（数值检测）";
  }
  items.push(
    makeItem(
      "differentiability",
      "可导性",
      differentiabilityValue === null
        ? { hard: true }
        : { value: differentiabilityValue },
    ),
  );

  items.push(
    makeItem(
      "inflections",
      "拐点",
      shapeHard
        ? { hard: true }
        : { value: formatPointList(analysis.inflections) },
    ),
  );

  const monotonicityText =
    shapeHard
      ? null
      : monotonicity.length === 0
        ? "无"
        : monotonicity.length > 10
          ? null
          : monotonicity
              .map((interval) =>
                interval.direction === "flat"
                  ? `[${approx(interval.a)}, ${approx(interval.b)}] 近似常数`
                  : `${formatOpenInterval(interval.a, interval.b)} ${
                      interval.direction === "increasing" ? "↗ 递增" : "↘ 递减"
                    }`,
              )
              .join("\n");
  items.push(
    makeItem(
      "monotonicity",
      "单调性",
      monotonicityText === null
        ? { hard: true }
        : { value: monotonicityText },
    ),
  );

  const nonlinearConvexity = convexity.filter(
    (interval) => interval.direction !== "linear",
  );
  const convexityText = shapeHard
    ? null
    : nonlinearConvexity.length === 0
      ? convexity.length > 0
        ? "近似直线（凹凸性不明显）"
        : "无"
      : nonlinearConvexity.length > 10
        ? null
        : nonlinearConvexity
            .map(
              (interval) =>
                `${formatOpenInterval(interval.a, interval.b)} ${
                  interval.direction === "convex"
                    ? "∪ 凸函数（凹向上）"
                    : "∩ 凹函数（凹向下）"
                }`,
            )
            .join("\n");
  items.push(
    makeItem(
      "convexity",
      "凸性",
      convexityText === null ? { hard: true } : { value: convexityText },
    ),
  );

  return {
    interval: [ANALYSIS_MIN, ANALYSIS_MAX],
    note: `数值分析区间：[-10, 10]；渐近线与周期性另作远端采样。结果为数值近似。`,
    items,
  };
}
