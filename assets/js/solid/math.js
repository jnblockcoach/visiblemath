/**
 * 立体几何基础数学：向量、平面、直线、球面、相交、多面体与三维变换。
 * 所有点使用 { x, y, z } 纯对象，便于序列化。
 */

export const EPS = 1e-9;
export const TAU = Math.PI * 2;

export const clamp = (value, min, max) =>
  Math.min(max, Math.max(min, value));

export const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const scale = (v, factor) => ({
  x: v.x * factor,
  y: v.y * factor,
  z: v.z * factor,
});
export const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a, b) => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
export const len = (v) => Math.hypot(v.x, v.y, v.z);
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const lerp = (a, b, t) => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  z: a.z + (b.z - a.z) * t,
});
export const midpoint = (a, b) => lerp(a, b, 0.5);
export const negate = (v) => ({ x: -v.x, y: -v.y, z: -v.z });

export function normalize(v) {
  const length = len(v);
  if (length < EPS) return null;
  return { x: v.x / length, y: v.y / length, z: v.z / length };
}

export function orthonormalBasis(normal) {
  const n = normalize(normal);
  if (!n) return null;
  const helper =
    Math.abs(n.z) < 0.9
      ? { x: 0, y: 0, z: 1 }
      : { x: 1, y: 0, z: 0 };
  const u = normalize(cross(helper, n));
  const v = normalize(cross(n, u));
  return { u, v, normal: n };
}

export function planeFromPointNormal(point, normal) {
  const basis = orthonormalBasis(normal);
  if (!basis) return null;
  return {
    origin: { x: point.x, y: point.y, z: point.z },
    normal: basis.normal,
    u: basis.u,
    v: basis.v,
    d: dot(basis.normal, point),
  };
}

export function planeFromPoints(a, b, c) {
  const u = normalize(sub(b, a));
  if (!u) return null;
  const normal = normalize(cross(u, sub(c, a)));
  if (!normal) return null;
  const v = normalize(cross(normal, u));
  return {
    origin: { x: a.x, y: a.y, z: a.z },
    normal,
    u,
    v,
    d: dot(normal, a),
  };
}

export function planePointDistance(point, plane) {
  return Math.abs(dot(plane.normal, point) - plane.d);
}

export function projectPointOnPlane(point, plane) {
  const signed = dot(plane.normal, point) - plane.d;
  return sub(point, scale(plane.normal, signed));
}

export function projectPointOnLine(point, a, b) {
  const direction = sub(b, a);
  const lengthSquared = dot(direction, direction);
  if (lengthSquared < EPS) return null;
  const t = dot(sub(point, a), direction) / lengthSquared;
  return {
    point: add(a, scale(direction, t)),
    t,
    distance: dist(point, add(a, scale(direction, t))),
  };
}

export function pointLineDistance(point, a, b) {
  return projectPointOnLine(point, a, b)?.distance ?? null;
}

export function linePlaneIntersection(a, b, plane) {
  const direction = sub(b, a);
  const denominator = dot(plane.normal, direction);
  if (Math.abs(denominator) < EPS) return null;
  const t = (plane.d - dot(plane.normal, a)) / denominator;
  return add(a, scale(direction, t));
}

export function lineLineClosest(a1, a2, b1, b2) {
  const u = sub(a2, a1);
  const v = sub(b2, b1);
  const w = sub(a1, b1);
  const a = dot(u, u);
  const b = dot(u, v);
  const c = dot(v, v);
  const d = dot(u, w);
  const e = dot(v, w);
  if (a < EPS || c < EPS) return null;
  const denominator = a * c - b * b;

  if (Math.abs(denominator) < EPS) {
    const t = -d / a;
    const pointA = add(a1, scale(u, t));
    const projection = projectPointOnLine(pointA, b1, b2);
    return {
      parallel: true,
      pointA,
      pointB: projection?.point || { ...b1 },
      distance: projection?.distance ?? dist(pointA, b1),
      t,
      s: projection?.t ?? 0,
    };
  }

  const t = (b * e - c * d) / denominator;
  const s = (a * e - b * d) / denominator;
  const pointA = add(a1, scale(u, t));
  const pointB = add(b1, scale(v, s));
  return {
    parallel: false,
    pointA,
    pointB,
    distance: dist(pointA, pointB),
    t,
    s,
  };
}

export function lineLineIntersection(a1, a2, b1, b2, tolerance = 1e-6) {
  const closest = lineLineClosest(a1, a2, b1, b2);
  if (!closest || closest.parallel || closest.distance > tolerance) {
    return null;
  }
  return midpoint(closest.pointA, closest.pointB);
}

export function pointAllowedOnLineLike(point, object, tolerance = 1e-7) {
  if (!point || !object) return false;
  if (!["segment", "line", "ray"].includes(object.type)) return true;
  const direction = sub(object.b, object.a);
  const lengthSquared = dot(direction, direction);
  if (lengthSquared < EPS) return false;
  const t = dot(sub(point, object.a), direction) / lengthSquared;
  if (object.type === "segment") {
    return t >= -tolerance && t <= 1 + tolerance;
  }
  if (object.type === "ray") return t >= -tolerance;
  return true;
}

export function lineLikeLineIntersection(lineA, lineB, tolerance = 1e-6) {
  const closest = lineLineClosest(lineA.a, lineA.b, lineB.a, lineB.b);
  if (!closest || closest.parallel || closest.distance > tolerance) {
    return null;
  }
  if (
    !pointAllowedOnLineLike(closest.pointA, lineA) ||
    !pointAllowedOnLineLike(closest.pointB, lineB)
  ) {
    return null;
  }
  return midpoint(closest.pointA, closest.pointB);
}

export function lineLikePlaneIntersection(lineLike, plane) {
  const point = linePlaneIntersection(lineLike.a, lineLike.b, plane);
  if (!point || !pointAllowedOnLineLike(point, lineLike)) return null;
  return point;
}

export function lineLikeSphereIntersections(lineLike, center, radius) {
  return lineSphereIntersections(
    lineLike.a,
    lineLike.b,
    center,
    radius,
  ).filter((point) => pointAllowedOnLineLike(point, lineLike));
}

export function lineSphereIntersections(a, b, center, radius) {
  if (!(radius >= 0)) return [];
  const direction = sub(b, a);
  const aCoeff = dot(direction, direction);
  if (aCoeff < EPS) return [];
  const offset = sub(a, center);
  const bCoeff = 2 * dot(offset, direction);
  const cCoeff = dot(offset, offset) - radius * radius;
  let discriminant = bCoeff * bCoeff - 4 * aCoeff * cCoeff;
  if (discriminant < -EPS * Math.max(1, radius * radius, aCoeff)) {
    return [];
  }
  if (discriminant < 0) discriminant = 0;
  const root = Math.sqrt(discriminant);
  const t1 = (-bCoeff - root) / (2 * aCoeff);
  const t2 = (-bCoeff + root) / (2 * aCoeff);
  if (Math.abs(t1 - t2) < 1e-9) {
    return [add(a, scale(direction, t1))];
  }
  return [
    add(a, scale(direction, t1)),
    add(a, scale(direction, t2)),
  ];
}

export function planePlaneIntersection(planeA, planeB) {
  const direction = cross(planeA.normal, planeB.normal);
  const lengthSquared = dot(direction, direction);
  if (lengthSquared < EPS) return null;
  const point = scale(
    add(
      scale(cross(planeB.normal, direction), planeA.d),
      scale(cross(direction, planeA.normal), planeB.d),
    ),
    1 / lengthSquared,
  );
  return {
    point,
    direction: normalize(direction),
  };
}

export function planeSphereIntersection(plane, center, radius) {
  const signed = dot(plane.normal, center) - plane.d;
  const distance = Math.abs(signed);
  if (distance > radius + 1e-7) return null;
  const circleCenter = projectPointOnPlane(center, plane);
  const circleRadius = Math.sqrt(
    Math.max(0, radius * radius - distance * distance),
  );
  return { center: circleCenter, radius: circleRadius };
}

export function circumcircle3D(a, b, c) {
  const plane = planeFromPoints(a, b, c);
  if (!plane) return null;
  // 在平面局部坐标中求三点外心
  const toLocal = (point) => ({
    x: dot(sub(point, plane.origin), plane.u),
    y: dot(sub(point, plane.origin), plane.v),
  });
  const p1 = toLocal(a);
  const p2 = toLocal(b);
  const p3 = toLocal(c);
  const d =
    2 *
    (p1.x * (p2.y - p3.y) +
      p2.x * (p3.y - p1.y) +
      p3.x * (p1.y - p2.y));
  if (Math.abs(d) < EPS) return null;
  const a2 = p1.x * p1.x + p1.y * p1.y;
  const b2 = p2.x * p2.x + p2.y * p2.y;
  const c2 = p3.x * p3.x + p3.y * p3.y;
  const ux =
    (a2 * (p2.y - p3.y) +
      b2 * (p3.y - p1.y) +
      c2 * (p1.y - p2.y)) /
    d;
  const uy =
    (a2 * (p3.x - p2.x) +
      b2 * (p1.x - p3.x) +
      c2 * (p2.x - p1.x)) /
    d;
  const center = add(
    plane.origin,
    add(scale(plane.u, ux), scale(plane.v, uy)),
  );
  return {
    center,
    radius: dist(center, a),
    normal: plane.normal,
    u: plane.u,
    v: plane.v,
    origin: plane.origin,
  };
}

export function rayPlaneIntersection(origin, direction, point, normal) {
  const denominator = dot(normal, direction);
  if (Math.abs(denominator) < EPS) return null;
  const t = dot(normal, sub(point, origin)) / denominator;
  if (t < 0) return null;
  return add(origin, scale(direction, t));
}

export function angleBetweenVectors(u, v) {
  const lengthU = len(u);
  const lengthV = len(v);
  if (lengthU < EPS || lengthV < EPS) return null;
  return Math.acos(
    clamp(dot(u, v) / (lengthU * lengthV), -1, 1),
  );
}

export function angleAt(a, b, c) {
  return angleBetweenVectors(sub(a, b), sub(c, b));
}

export function linePlaneAngle(lineA, lineB, plane) {
  const direction = normalize(sub(lineB, lineA));
  if (!direction) return null;
  const sine = Math.abs(dot(direction, plane.normal));
  return Math.asin(clamp(sine, 0, 1));
}

export function planePlaneAngle(planeA, planeB) {
  return Math.acos(
    clamp(Math.abs(dot(planeA.normal, planeB.normal)), 0, 1),
  );
}

export function rotatePointAroundAxis(point, axisA, axisB, angle) {
  const axis = normalize(sub(axisB, axisA));
  if (!axis) return null;
  const offset = sub(point, axisA);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const rotated = add(
    add(scale(offset, cos), scale(cross(axis, offset), sin)),
    scale(axis, dot(axis, offset) * (1 - cos)),
  );
  return add(axisA, rotated);
}

export function reflectPointAcrossPlane(point, plane) {
  const signed = dot(plane.normal, point) - plane.d;
  return sub(point, scale(plane.normal, 2 * signed));
}

export function reflectPointAcrossPoint(point, center) {
  return {
    x: 2 * center.x - point.x,
    y: 2 * center.y - point.y,
    z: 2 * center.z - point.z,
  };
}

export function homothetyPoint(point, center, ratio) {
  return add(center, scale(sub(point, center), ratio));
}

export function triangleArea(a, b, c) {
  return len(cross(sub(b, a), sub(c, a))) / 2;
}

export function polygonArea3D(vertices) {
  if (!vertices || vertices.length < 3) return 0;
  const origin = vertices[0];
  let total = 0;
  for (let index = 1; index < vertices.length - 1; index += 1) {
    total += len(
      cross(
        sub(vertices[index], origin),
        sub(vertices[index + 1], origin),
      ),
    ) / 2;
  }
  return total;
}

export function triangulateFaces(faces) {
  const triangles = [];
  for (const face of faces) {
    for (let index = 1; index < face.length - 1; index += 1) {
      triangles.push([face[0], face[index], face[index + 1]]);
    }
  }
  return triangles;
}

export function polyhedronEdges(faces) {
  const edges = new Map();
  for (const face of faces) {
    for (let index = 0; index < face.length; index += 1) {
      const a = face[index];
      const b = face[(index + 1) % face.length];
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      if (!edges.has(key)) edges.set(key, a < b ? [a, b] : [b, a]);
    }
  }
  return [...edges.values()];
}

export function polyhedronMetrics(vertices, faces) {
  if (!vertices.length || !faces.length) {
    return { area: 0, volume: 0, centroid: null };
  }
  const centroid = scale(
    vertices.reduce(
      (sum, point) => add(sum, point),
      { x: 0, y: 0, z: 0 },
    ),
    1 / vertices.length,
  );
  let area = 0;
  let volume = 0;
  const triangles = triangulateFaces(faces);
  for (const [ia, ib, ic] of triangles) {
    const a = vertices[ia];
    const b = vertices[ib];
    const c = vertices[ic];
    if (!a || !b || !c) continue;
    const ab = sub(b, a);
    const ac = sub(c, a);
    area += len(cross(ab, ac)) / 2;
    const av = sub(a, centroid);
    const bv = sub(b, centroid);
    const cv = sub(c, centroid);
    volume += Math.abs(dot(av, cross(bv, cv))) / 6;
  }
  return { area, volume, centroid };
}

/* ------------------------------- 正多面体 ------------------------------- */

const SHAPE_CACHE = new Map();

function normalizeShapeVertices(vertices) {
  const maxLength = Math.max(...vertices.map((vertex) => len(vertex)), 1);
  return vertices.map((vertex) => scale(vertex, 1 / maxLength));
}

function buildIcosahedron() {
  const phi = (1 + Math.sqrt(5)) / 2;
  let vertices = [];
  for (const s1 of [-1, 1]) {
    for (const s2 of [-1, 1]) {
      vertices.push({ x: 0, y: s1, z: s2 * phi });
      vertices.push({ x: s1, y: s2 * phi, z: 0 });
      vertices.push({ x: s2 * phi, y: 0, z: s1 });
    }
  }
  vertices = normalizeShapeVertices(vertices);
  const edgeLength = Math.min(
    ...vertices.flatMap((a, i) =>
      vertices.slice(i + 1).map((b) => dist(a, b)),
    ),
  );
  const faces = [];
  for (let i = 0; i < vertices.length; i += 1) {
    for (let j = i + 1; j < vertices.length; j += 1) {
      if (Math.abs(dist(vertices[i], vertices[j]) - edgeLength) > 1e-6) {
        continue;
      }
      for (let k = j + 1; k < vertices.length; k += 1) {
        if (
          Math.abs(dist(vertices[i], vertices[k]) - edgeLength) < 1e-6 &&
          Math.abs(dist(vertices[j], vertices[k]) - edgeLength) < 1e-6
        ) {
          faces.push([i, j, k]);
        }
      }
    }
  }
  return { vertices, faces };
}

function buildDodecahedron() {
  const icosahedron = buildIcosahedron();
  const centers = icosahedron.faces.map((face) => {
    const center = scale(
      face.reduce(
        (sum, index) => add(sum, icosahedron.vertices[index]),
        { x: 0, y: 0, z: 0 },
      ),
      1 / face.length,
    );
    return normalize(center);
  });
  const faces = [];
  for (let vertexIndex = 0; vertexIndex < icosahedron.vertices.length; vertexIndex += 1) {
    const vertex = icosahedron.vertices[vertexIndex];
    const incident = [];
    icosahedron.faces.forEach((face, faceIndex) => {
      if (face.includes(vertexIndex)) incident.push(faceIndex);
    });
    const basis = orthonormalBasis(vertex);
    if (!basis) continue;
    incident.sort((a, b) => {
      const angleA = Math.atan2(
        dot(centers[a], basis.v),
        dot(centers[a], basis.u),
      );
      const angleB = Math.atan2(
        dot(centers[b], basis.v),
        dot(centers[b], basis.u),
      );
      return angleA - angleB;
    });
    if (incident.length >= 3) faces.push(incident);
  }
  return { vertices: centers, faces };
}

export function regularPolyhedronShape(shape) {
  if (SHAPE_CACHE.has(shape)) return SHAPE_CACHE.get(shape);
  let result;
  if (shape === "tetrahedron") {
    const vertices = normalizeShapeVertices([
      { x: 1, y: 1, z: 1 },
      { x: 1, y: -1, z: -1 },
      { x: -1, y: 1, z: -1 },
      { x: -1, y: -1, z: 1 },
    ]);
    result = {
      vertices,
      faces: [
        [0, 1, 2],
        [0, 1, 3],
        [0, 2, 3],
        [1, 2, 3],
      ],
    };
  } else if (shape === "cube") {
    const vertices = normalizeShapeVertices([
      { x: -1, y: -1, z: -1 },
      { x: 1, y: -1, z: -1 },
      { x: 1, y: 1, z: -1 },
      { x: -1, y: 1, z: -1 },
      { x: -1, y: -1, z: 1 },
      { x: 1, y: -1, z: 1 },
      { x: 1, y: 1, z: 1 },
      { x: -1, y: 1, z: 1 },
    ]);
    result = {
      vertices,
      faces: [
        [0, 1, 2, 3],
        [4, 5, 6, 7],
        [0, 1, 5, 4],
        [2, 3, 7, 6],
        [1, 2, 6, 5],
        [0, 3, 7, 4],
      ],
    };
  } else if (shape === "octahedron") {
    const vertices = normalizeShapeVertices([
      { x: 1, y: 0, z: 0 },
      { x: -1, y: 0, z: 0 },
      { x: 0, y: 1, z: 0 },
      { x: 0, y: -1, z: 0 },
      { x: 0, y: 0, z: 1 },
      { x: 0, y: 0, z: -1 },
    ]);
    result = {
      vertices,
      faces: [
        [0, 2, 4],
        [2, 1, 4],
        [1, 3, 4],
        [3, 0, 4],
        [2, 0, 5],
        [1, 2, 5],
        [3, 1, 5],
        [0, 3, 5],
      ],
    };
  } else if (shape === "icosahedron") {
    result = buildIcosahedron();
  } else if (shape === "dodecahedron") {
    result = buildDodecahedron();
  } else {
    result = { vertices: [], faces: [] };
  }
  result.edges = polyhedronEdges(result.faces);
  SHAPE_CACHE.set(shape, result);
  return result;
}

export function formatNumber(value, digits = 2) {
  if (!Number.isFinite(value)) return "—";
  if (Math.abs(value) < 1e-10) return "0";
  const rounded = Number(value.toFixed(digits));
  if (Math.abs(rounded) >= 1e6 || (rounded !== 0 && Math.abs(rounded) < 1e-4)) {
    return rounded.toExponential(3).replace("e+", "e");
  }
  return String(rounded);
}

export function formatAngle(radians, digits = 1) {
  if (!Number.isFinite(radians)) return "—";
  return `${formatNumber((radians * 180) / Math.PI, digits)}°`;
}

export function transformScale(transform) {
  if (!transform) return 1;
  if (transform.type === "homothety") return Math.abs(transform.ratio);
  return 1;
}

export function transformModeLabel(transform) {
  if (!transform) return "变换";
  return (
    {
      translate: "平移",
      rotate: "绕轴旋转",
      "reflect-plane": "面对称",
      "reflect-point": "点对称",
      homothety: "位似",
    }[transform.type] || "变换"
  );
}
