/**
 * 平面几何基础数学库。
 * 所有坐标使用数学坐标系（y 轴向上），渲染层负责翻转到屏幕坐标。
 */

export const EPS = 1e-9;
export const TAU = Math.PI * 2;

export const clamp = (value, min, max) =>
  Math.min(max, Math.max(min, value));

export const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
export const scale = (v, factor) => ({ x: v.x * factor, y: v.y * factor });
export const dot = (a, b) => a.x * b.x + a.y * b.y;
export const cross = (a, b) => a.x * b.y - a.y * b.x;
export const len = (v) => Math.hypot(v.x, v.y);
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const lerp = (a, b, t) => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});
export const midpoint = (a, b) => lerp(a, b, 0.5);
export const perp = (v) => ({ x: -v.y, y: v.x });
export const negate = (v) => ({ x: -v.x, y: -v.y });

export function normalize(v) {
  const length = len(v);
  if (length < EPS) return null;
  return { x: v.x / length, y: v.y / length };
}

export function rotateVector(v, angle) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return {
    x: v.x * cos - v.y * sin,
    y: v.x * sin + v.y * cos,
  };
}

/** 归一化到 [0, 2π)。 */
export function normalizeAngle(angle) {
  const value = angle % TAU;
  return value < 0 ? value + TAU : value;
}

/** 从 u 到 v 的有向角，范围 (-π, π]。 */
export function signedAngle(u, v) {
  return Math.atan2(cross(u, v), dot(u, v));
}

/** 角 ABC（B 为顶点）的较小夹角，范围 [0, π]。 */
export function angleAt(a, b, c) {
  const u = sub(a, b);
  const v = sub(c, b);
  if (len(u) < EPS || len(v) < EPS) return null;
  return Math.abs(signedAngle(u, v));
}

/**
 * 角 ABC 的绘制信息。返回从 start 开始逆时针转过 sweep 的弧。
 * sweep 取较小夹角 [0, π]。
 */
export function angleInfo(a, b, c) {
  const u = sub(a, b);
  const v = sub(c, b);
  if (len(u) < EPS || len(v) < EPS) return null;

  let start = Math.atan2(u.y, u.x);
  let sweep = signedAngle(u, v);
  if (sweep < 0) {
    start = Math.atan2(v.y, v.x);
    sweep = -sweep;
  }
  return { start, sweep, angle: sweep };
}

export function rotatePoint(point, center, angle) {
  return add(center, rotateVector(sub(point, center), angle));
}

export function reflectPoint(point, axisA, axisB) {
  const direction = sub(axisB, axisA);
  const lengthSquared = dot(direction, direction);
  if (lengthSquared < EPS) return null;

  const t = dot(sub(point, axisA), direction) / lengthSquared;
  const foot = add(axisA, scale(direction, t));
  return {
    x: 2 * foot.x - point.x,
    y: 2 * foot.y - point.y,
  };
}

export function homothetyPoint(point, center, ratio) {
  return add(center, scale(sub(point, center), ratio));
}

export function similarityPoint(point, center, ratio, angle) {
  return add(
    center,
    rotateVector(scale(sub(point, center), ratio), angle),
  );
}

export function shearPoint(point, axisA, axisB, factor) {
  const direction = normalize(sub(axisB, axisA));
  if (!direction) return null;
  const normal = perp(direction);
  const height = dot(sub(point, axisA), normal);
  return add(point, scale(direction, factor * height));
}

export function invertPoint(point, center, radius) {
  const offset = sub(point, center);
  const lengthSquared = dot(offset, offset);
  if (!(radius > EPS) || lengthSquared < EPS) return null;
  return add(center, scale(offset, (radius * radius) / lengthSquared));
}


export function distanceFromPointToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared < EPS) return Math.hypot(px - ax, py - ay);
  let t = ((px - ax) * dx + (py - ay) * dy) / lengthSquared;
  t = clamp(t, 0, 1);
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function projectPointOnLine(point, lineA, lineB) {
  const direction = sub(lineB, lineA);
  const lengthSquared = dot(direction, direction);
  if (lengthSquared < EPS) return null;
  const t = dot(sub(point, lineA), direction) / lengthSquared;
  return {
    point: add(lineA, scale(direction, t)),
    t,
    distance: Math.abs(cross(direction, sub(point, lineA))) / Math.sqrt(lengthSquared),
  };
}

export function projectPointOnSegment(point, a, b) {
  const projection = projectPointOnLine(point, a, b);
  if (!projection) return null;
  const t = clamp(projection.t, 0, 1);
  const closest = lerp(a, b, t);
  return { point: closest, t, distance: dist(point, closest) };
}

export function pointLineDistance(point, lineA, lineB) {
  return projectPointOnLine(point, lineA, lineB)?.distance ?? null;
}

export function lineLineIntersection(a1, a2, b1, b2) {
  const r = sub(a2, a1);
  const s = sub(b2, b1);
  const denominator = cross(r, s);
  if (Math.abs(denominator) < EPS) return null;
  const t = cross(sub(b1, a1), s) / denominator;
  return add(a1, scale(r, t));
}

function lineLikeParameter(point, a, b) {
  const direction = sub(b, a);
  const lengthSquared = dot(direction, direction);
  if (lengthSquared < EPS) return null;
  return dot(sub(point, a), direction) / lengthSquared;
}

export function pointAllowedOnShape(point, shape, tolerance = 1e-7) {
  if (shape.kind === "line") return true;
  const t = lineLikeParameter(point, shape.a, shape.b);
  if (t === null) return false;
  if (shape.kind === "segment") return t >= -tolerance && t <= 1 + tolerance;
  if (shape.kind === "ray") return t >= -tolerance;
  return true;
}

export function lineCircleIntersections(a, b, center, radius) {
  if (!(radius >= 0)) return [];
  const direction = sub(b, a);
  const aCoeff = dot(direction, direction);
  if (aCoeff < EPS) return [];

  const offset = sub(a, center);
  const bCoeff = 2 * dot(offset, direction);
  const cCoeff = dot(offset, offset) - radius * radius;
  let discriminant = bCoeff * bCoeff - 4 * aCoeff * cCoeff;

  if (discriminant < -EPS * Math.max(1, aCoeff, radius * radius)) return [];
  if (discriminant < 0) discriminant = 0;

  const root = Math.sqrt(discriminant);
  const t1 = (-bCoeff - root) / (2 * aCoeff);
  const t2 = (-bCoeff + root) / (2 * aCoeff);

  if (Math.abs(t1 - t2) < 1e-9) {
    return [add(a, scale(direction, t1))];
  }
  return [add(a, scale(direction, t1)), add(a, scale(direction, t2))];
}

export function circleCircleIntersections(c1, r1, c2, r2) {
  const delta = sub(c2, c1);
  const d = len(delta);
  if (!(r1 >= 0) || !(r2 >= 0)) return [];
  if (d < EPS) return [];
  if (d > r1 + r2 + 1e-9 || d < Math.abs(r1 - r2) - 1e-9) return [];

  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const hSquared = r1 * r1 - a * a;
  const base = add(c1, scale(delta, a / d));

  if (hSquared < -1e-7) return [];
  if (Math.abs(hSquared) < 1e-9) return [base];

  const h = Math.sqrt(Math.max(0, hSquared));
  const normal = perp(scale(delta, 1 / d));
  return [add(base, scale(normal, h)), sub(base, scale(normal, h))];
}

export function shapeFromLineLike(object) {
  return {
    kind: object.type,
    a: object.a,
    b: object.b,
  };
}

export function shapeFromCircle(object) {
  return {
    kind: "circle",
    center: object.center,
    radius: object.radius,
  };
}

/**
 * 求两个几何对象的全部交点。
 * shape 形如 { kind:'line'|'segment'|'ray', a, b } 或
 * { kind:'circle', center, radius }。
 */
export function intersectShapes(shapeA, shapeB) {
  const lineKinds = new Set(["line", "segment", "ray"]);
  const aIsLine = lineKinds.has(shapeA.kind);
  const bIsLine = lineKinds.has(shapeB.kind);

  if (aIsLine && bIsLine) {
    const point = lineLineIntersection(
      shapeA.a,
      shapeA.b,
      shapeB.a,
      shapeB.b,
    );
    if (!point) return [];
    return pointAllowedOnShape(point, shapeA) &&
      pointAllowedOnShape(point, shapeB)
      ? [point]
      : [];
  }

  if (aIsLine && shapeB.kind === "circle") {
    return lineCircleIntersections(
      shapeA.a,
      shapeA.b,
      shapeB.center,
      shapeB.radius,
    ).filter((point) => pointAllowedOnShape(point, shapeA));
  }

  if (bIsLine && shapeA.kind === "circle") {
    return lineCircleIntersections(
      shapeB.a,
      shapeB.b,
      shapeA.center,
      shapeA.radius,
    ).filter((point) => pointAllowedOnShape(point, shapeB));
  }

  if (shapeA.kind === "circle" && shapeB.kind === "circle") {
    return circleCircleIntersections(
      shapeA.center,
      shapeA.radius,
      shapeB.center,
      shapeB.radius,
    );
  }

  return [];
}

export function circumcircle(a, b, c) {
  const d =
    2 *
    (a.x * (b.y - c.y) +
      b.x * (c.y - a.y) +
      c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-9) return null;

  const a2 = a.x * a.x + a.y * a.y;
  const b2 = b.x * b.x + b.y * b.y;
  const c2 = c.x * c.x + c.y * c.y;

  const ux =
    (a2 * (b.y - c.y) +
      b2 * (c.y - a.y) +
      c2 * (a.y - b.y)) /
    d;
  const uy =
    (a2 * (c.x - b.x) +
      b2 * (a.x - c.x) +
      c2 * (b.x - a.x)) /
    d;

  const center = { x: ux, y: uy };
  const radius = dist(center, a);
  return { center, radius };
}

export function triangleCentroid(a, b, c) {
  return {
    x: (a.x + b.x + c.x) / 3,
    y: (a.y + b.y + c.y) / 3,
  };
}

export function triangleIncenter(a, b, c) {
  const sideA = dist(b, c);
  const sideB = dist(c, a);
  const sideC = dist(a, b);
  const total = sideA + sideB + sideC;
  if (total < EPS) return null;
  return {
    x: (sideA * a.x + sideB * b.x + sideC * c.x) / total,
    y: (sideA * a.y + sideB * b.y + sideC * c.y) / total,
  };
}

export function triangleOrthocenter(a, b, c) {
  const circle = circumcircle(a, b, c);
  if (!circle) return null;
  // 对任意三角形，H = A + B + C - 2O。
  return {
    x: a.x + b.x + c.x - 2 * circle.center.x,
    y: a.y + b.y + c.y - 2 * circle.center.y,
  };
}

export function triangleExcenter(a, b, c, opposite = 0) {
  const sideA = dist(b, c);
  const sideB = dist(c, a);
  const sideC = dist(a, b);
  const weights =
    opposite === 0
      ? [-sideA, sideB, sideC]
      : opposite === 1
        ? [sideA, -sideB, sideC]
        : [sideA, sideB, -sideC];
  const total = weights[0] + weights[1] + weights[2];
  if (Math.abs(total) < EPS) return null;
  return {
    x: (weights[0] * a.x + weights[1] * b.x + weights[2] * c.x) / total,
    y: (weights[0] * a.y + weights[1] * b.y + weights[2] * c.y) / total,
  };
}

export function triangleCenter(a, b, c, type, index = 0) {
  switch (type) {
    case "centroid":
      return triangleCentroid(a, b, c);
    case "circumcenter":
      return circumcircle(a, b, c)?.center ?? null;
    case "incenter":
      return triangleIncenter(a, b, c);
    case "orthocenter":
      return triangleOrthocenter(a, b, c);
    case "excenter":
      return triangleExcenter(a, b, c, index);
    default:
      return null;
  }
}

export function regularVertex(center, start, index, count) {
  if (!(count >= 3) || index < 0) return null;
  return rotatePoint(start, center, (TAU * index) / count);
}

export function tangentPoints(center, radius, point) {
  if (!(radius > EPS)) return [];
  const distance = dist(center, point);
  if (distance < radius - 1e-9) return [];
  if (Math.abs(distance - radius) < 1e-9) return [point];
  if (distance < EPS) return [];

  const base = add(
    center,
    scale(sub(point, center), (radius * radius) / (distance * distance)),
  );
  const height = (radius * Math.sqrt(distance * distance - radius * radius)) / distance;
  const normal = perp(scale(sub(point, center), 1 / distance));
  return [add(base, scale(normal, height)), sub(base, scale(normal, height))];
}

export function polygonArea(points) {
  let area = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area / 2;
}

export function polygonCentroid(points) {
  const area = polygonArea(points);
  if (Math.abs(area) < 1e-9) {
    const total = points.reduce(
      (sum, point) => ({ x: sum.x + point.x, y: sum.y + point.y }),
      { x: 0, y: 0 },
    );
    return { x: total.x / points.length, y: total.y / points.length };
  }

  let cx = 0;
  let cy = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const factor = a.x * b.y - b.x * a.y;
    cx += (a.x + b.x) * factor;
    cy += (a.y + b.y) * factor;
  }
  return { x: cx / (6 * area), y: cy / (6 * area) };
}

export function pointInPolygon(point, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i];
    const b = points[j];
    const intersects =
      a.y > point.y !== b.y > point.y &&
      point.x <
        ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y || EPS) + a.x;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function closestPointOnPolygonEdge(point, points) {
  let best = null;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const projection = projectPointOnSegment(point, a, b);
    if (projection && (!best || projection.distance < best.distance)) {
      best = projection;
    }
  }
  return best;
}

export function niceStep(span, targetCount) {
  const rough = span / Math.max(1, targetCount);
  if (!Number.isFinite(rough) || rough <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const normalized = rough / magnitude;
  const multiplier =
    normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return multiplier * magnitude;
}

export function formatTick(value, step) {
  if (Math.abs(value) < step * 1e-7) return "0";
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

export function formatNumber(value, digits = 2) {
  if (!Number.isFinite(value)) return "—";
  if (Math.abs(value) < 1e-9) return "0";
  const factor = 10 ** digits;
  return String(Math.round(value * factor) / factor);
}

export function formatAngle(radians, digits = 1) {
  const degrees = (radians * 180) / Math.PI;
  return `${formatNumber(Math.abs(degrees), digits)}°`;
}

export function transformScale(transform) {
  if (!transform) return 1;
  if (transform.type === "homothety" || transform.type === "similarity") {
    return Math.abs(transform.ratio);
  }
  return 1;
}

export function transformKeepsCircles(transform) {
  if (!transform) return false;
  return [
    "translate",
    "rotate",
    "reflect",
    "homothety",
    "similarity",
  ].includes(transform.type);
}

export function transformModeLabel(transform) {
  if (!transform) return "变换";
  return (
    {
      translate: "平移",
      rotate: "旋转",
      reflect: "轴对称",
      homothety: "位似",
      similarity: "相似",
      shear: "错切",
      inversion: "反演",
    }[transform.type] || "变换"
  );
}
