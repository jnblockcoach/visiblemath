/**
 * 三维坐标网格生成：直角坐标、柱坐标与球坐标（三维极坐标）。
 * 返回扁平的线段端点数组 [x1, y1, z1, x2, y2, z2, ...]，
 * 所有线段都会裁剪到当前显示范围内。
 */

export const GRID_MODES = Object.freeze([
  "cartesian",
  "cylindrical",
  "spherical",
]);

export const GRID_MODE_LABELS = Object.freeze({
  cartesian: "直角坐标网格",
  cylindrical: "柱坐标网格",
  spherical: "球坐标 / 极坐标网格",
});

const DEFAULT_RANGE = Object.freeze({
  xMin: -6,
  xMax: 6,
  yMin: -6,
  yMax: 6,
  zMin: -6,
  zMax: 6,
});

export function normalizeGridMode(mode) {
  if (mode === "none") return "none";
  return GRID_MODES.includes(mode) ? mode : "cartesian";
}

export function niceStep(span, target = 10) {
  const rough = span / Math.max(1, target);
  if (!Number.isFinite(rough) || rough <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const normalized = rough / magnitude;
  const multiplier =
    normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return multiplier * magnitude;
}

function safeRange(range) {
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

/**
 * 将三维线段裁剪到轴对齐包围盒内（Liang-Barsky）。
 * 返回 [x1, y1, z1, x2, y2, z2] 或 null。
 */
export function clipSegmentToRange(start, end, range) {
  const bounds = safeRange(range);
  let t0 = 0;
  let t1 = 1;

  for (let index = 0; index < 3; index += 1) {
    const axis = ["x", "y", "z"][index];
    const min = bounds[`${axis}Min`];
    const max = bounds[`${axis}Max`];
    const origin = start[index];
    const delta = end[index] - origin;

    if (Math.abs(delta) < 1e-15) {
      if (origin < min || origin > max) return null;
      continue;
    }

    let lower = (min - origin) / delta;
    let upper = (max - origin) / delta;
    if (lower > upper) [lower, upper] = [upper, lower];
    t0 = Math.max(t0, lower);
    t1 = Math.min(t1, upper);
    if (t0 > t1) return null;
  }

  const at = (t) => [
    start[0] + (end[0] - start[0]) * t,
    start[1] + (end[1] - start[1]) * t,
    start[2] + (end[2] - start[2]) * t,
  ];
  const a = at(t0);
  const b = at(t1);
  return [...a, ...b];
}

function addSegment(output, start, end, range) {
  const clipped = clipSegmentToRange(start, end, range);
  if (clipped) output.push(...clipped);
}

function pushCircle(output, range, z, radius, segments) {
  let previous = null;
  for (let index = 0; index <= segments; index += 1) {
    const angle = (index / segments) * Math.PI * 2;
    const point = [radius * Math.cos(angle), radius * Math.sin(angle), z];
    if (previous) addSegment(output, previous, point, range);
    previous = point;
  }
}

function buildCartesianGrid(range) {
  const segments = [];
  const { xMin, xMax, yMin, yMax, zMin, zMax } = range;
  const xSpan = xMax - xMin;
  const ySpan = yMax - yMin;
  const zSpan = zMax - zMin;
  const baseZ = zMin + Math.max(1e-5, zSpan * 0.0002);
  const xStep = niceStep(xSpan, 12);
  const yStep = niceStep(ySpan, 12);

  for (
    let value = Math.ceil((xMin - 1e-9) / xStep) * xStep;
    value <= xMax + xStep * 1e-9;
    value += xStep
  ) {
    if (Math.abs(value) < xStep * 1e-9) continue;
    addSegment(
      segments,
      [value, yMin, baseZ],
      [value, yMax, baseZ],
      range,
    );
  }
  for (
    let value = Math.ceil((yMin - 1e-9) / yStep) * yStep;
    value <= yMax + yStep * 1e-9;
    value += yStep
  ) {
    if (Math.abs(value) < yStep * 1e-9) continue;
    addSegment(
      segments,
      [xMin, value, baseZ],
      [xMax, value, baseZ],
      range,
    );
  }

  return segments;
}

function buildCylindricalGrid(range) {
  const segments = [];
  const { xMin, xMax, yMin, yMax, zMin, zMax } = range;
  const xSpan = xMax - xMin;
  const ySpan = yMax - yMin;
  const zSpan = zMax - zMin;
  const maxSpan = Math.max(xSpan, ySpan, zSpan);
  const baseZ = zMin + Math.max(1e-5, zSpan * 0.0002);
  const maxRadius = Math.min(
    Math.max(Math.abs(xMin), Math.abs(xMax)),
    Math.max(Math.abs(yMin), Math.abs(yMax)),
  );
  if (!(maxRadius > 0)) return segments;

  const radialStep = niceStep(maxSpan, 10);
  const ringCount = Math.min(
    12,
    Math.max(0, Math.floor(maxRadius / radialStep + 1e-9)),
  );
  const circleSegments = 72;
  const radii = [];

  for (let ring = 1; ring <= ringCount; ring += 1) {
    const radius = ring * radialStep;
    radii.push(radius);
    pushCircle(segments, range, baseZ, radius, circleSegments);
  }

  const spokeCount = 12;
  for (let index = 0; index < spokeCount; index += 1) {
    const angle = (index / spokeCount) * Math.PI * 2;
    addSegment(
      segments,
      [0, 0, baseZ],
      [maxRadius * Math.cos(angle), maxRadius * Math.sin(angle), baseZ],
      range,
    );
  }

  // 在四条主方向上补上竖直母线，让柱坐标网格呈现三维层次。
  for (let index = 0; index < 4; index += 1) {
    const angle = (index / 4) * Math.PI * 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    for (const radius of radii) {
      const x = radius * cos;
      const y = radius * sin;
      addSegment(segments, [x, y, zMin], [x, y, zMax], range);
    }
  }

  return segments;
}

function buildSphericalGrid(range) {
  const segments = [];
  const { xMin, xMax, yMin, yMax, zMin, zMax } = range;
  const radius = Math.min(
    Math.max(Math.abs(xMin), Math.abs(xMax)),
    Math.max(Math.abs(yMin), Math.abs(yMax)),
    Math.max(Math.abs(zMin), Math.abs(zMax)),
  );
  if (!(radius > 0)) return segments;

  const latitudeDegrees = [-60, -30, 0, 30, 60];
  const longitudeCount = 12;
  const circleSegments = 72;
  const meridianSegments = 36;

  for (const degrees of latitudeDegrees) {
    const theta = (degrees * Math.PI) / 180;
    const ringRadius = radius * Math.cos(theta);
    const z = radius * Math.sin(theta);
    if (ringRadius < 1e-9) continue;
    pushCircle(segments, range, z, ringRadius, circleSegments);
  }

  for (let index = 0; index < longitudeCount; index += 1) {
    const phi = (index / longitudeCount) * Math.PI * 2;
    let previous = null;
    for (let step = 0; step <= meridianSegments; step += 1) {
      const theta = -Math.PI / 2 + (step / meridianSegments) * Math.PI;
      const ringRadius = radius * Math.cos(theta);
      const point = [
        ringRadius * Math.cos(phi),
        ringRadius * Math.sin(phi),
        radius * Math.sin(theta),
      ];
      if (previous) addSegment(segments, previous, point, range);
      previous = point;
    }
  }

  return segments;
}

export function buildGridPositions(range, mode = "cartesian") {
  const bounds = safeRange(range);
  const gridMode = normalizeGridMode(mode);
  if (gridMode === "none") return [];
  if (gridMode === "cylindrical") return buildCylindricalGrid(bounds);
  if (gridMode === "spherical") return buildSphericalGrid(bounds);
  return buildCartesianGrid(bounds);
}
