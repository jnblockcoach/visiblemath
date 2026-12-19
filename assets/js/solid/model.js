import {
  EPS,
  TAU,
  add,
  angleAt,
  circumcircle3D,
  clamp,
  dist,
  dot,
  formatAngle,
  formatNumber,
  homothetyPoint,
  lerp,
  lineLikeLineIntersection,
  lineLikePlaneIntersection,
  lineLikeSphereIntersections,
  lineLineClosest,
  linePlaneAngle,
  midpoint,
  normalize,
  planeFromPoints,
  planeFromPointNormal,
  planePlaneAngle,
  planePlaneIntersection,
  planePointDistance,
  planeSphereIntersection,
  polygonArea3D,
  polyhedronEdges,
  polyhedronMetrics,
  projectPointOnLine,
  projectPointOnPlane,
  reflectPointAcrossPlane,
  reflectPointAcrossPoint,
  regularPolyhedronShape,
  rotatePointAroundAxis,
  scale,
  sub,
  transformModeLabel,
  transformScale,
  triangulateFaces,
} from "./math.js";

export const SCENE_VERSION = 1;

const TYPE_PREFIX = {
  point: "p",
  segment: "s",
  line: "l",
  ray: "r",
  plane: "pl",
  sphere: "sp",
  circle: "c",
  polyhedron: "poly",
  section: "sec",
  measurement: "m",
};

const TYPE_COLORS = {
  point: "#2563eb",
  segment: "#0f766e",
  line: "#7c3aed",
  ray: "#0891b2",
  plane: "#d97706",
  sphere: "#db2777",
  circle: "#059669",
  polyhedron: "#e11d48",
  section: "#7c3aed",
  measurement: "#64748b",
};

const DEFAULT_STYLE = {
  width: 2,
  dash: "solid",
  fillOpacity: 0.18,
  pointSize: 7,
  showLabel: true,
};

const POINT_SUBTYPE_LABELS = {
  free: "自由点",
  "on-object": "依附点",
  midpoint: "中点",
  intersection: "交点",
  foot: "垂足 / 投影点",
  center: "中心",
  closest: "公垂线足",
  transformed: "变换点",
};

const LINE_SUBTYPE_LABELS = {
  "two-points": "两点确定",
  "plane-plane": "两平面交线",
  parallel: "平行线",
  "normal-plane": "平面垂线",
  transformed: "变换线",
};

const POLYHEDRON_LABELS = {
  tetrahedron: "正四面体",
  cube: "正方体",
  octahedron: "正八面体",
  dodecahedron: "正十二面体",
  icosahedron: "正二十面体",
  prism: "棱柱",
  pyramid: "棱锥",
  transformed: "变换多面体",
};

const MEASUREMENT_LABELS = {
  distance: "距离 / 长度",
  "point-plane": "点面距离",
  angle: "空间角",
  "line-plane-angle": "线面角",
  "plane-angle": "面面角",
  radius: "半径",
  area: "表面积 / 面积",
  volume: "体积",
};

function cloneTransform(transform) {
  if (!transform) return null;
  return {
    ...transform,
    axisPointIds: Array.isArray(transform.axisPointIds)
      ? [...transform.axisPointIds]
      : undefined,
  };
}

function pointLabelSequence(index) {
  const letter = String.fromCharCode(65 + (index % 26));
  const round = Math.floor(index / 26);
  return `${letter}${round > 0 ? round : ""}`;
}

export function transformReferenceIds(transform) {
  if (!transform) return [];
  if (transform.type === "translate") {
    if (transform.fromPointId && transform.toPointId) {
      return [transform.fromPointId, transform.toPointId];
    }
    return [];
  }
  if (transform.type === "rotate") {
    if (transform.axisObjectId) return [transform.axisObjectId];
    return [...(transform.axisPointIds || [])];
  }
  if (transform.type === "reflect-plane") {
    return transform.planeId ? [transform.planeId] : [];
  }
  if (transform.type === "reflect-point") {
    return transform.pointId ? [transform.pointId] : [];
  }
  if (transform.type === "homothety") {
    return transform.centerId ? [transform.centerId] : [];
  }
  return [];
}

export function applyTransformToPoint(scene, point, transform) {
  if (!point || !transform) return null;
  switch (transform.type) {
    case "translate": {
      if (transform.fromPointId && transform.toPointId) {
        const from = scene.get(transform.fromPointId);
        const to = scene.get(transform.toPointId);
        if (!from?.valid || !to?.valid) return null;
        return add(point, sub(to, from));
      }
      return add(point, {
        x: Number(transform.dx) || 0,
        y: Number(transform.dy) || 0,
        z: Number(transform.dz) || 0,
      });
    }
    case "rotate": {
      if (transform.axisObjectId) {
        const axis = scene.get(transform.axisObjectId);
        if (
          !axis?.valid ||
          !["segment", "line", "ray"].includes(axis.type)
        ) {
          return null;
        }
        return rotatePointAroundAxis(point, axis.a, axis.b, transform.angle);
      }
      const [idA, idB] = transform.axisPointIds || [];
      const a = scene.get(idA);
      const b = scene.get(idB);
      if (!a?.valid || !b?.valid) return null;
      return rotatePointAroundAxis(point, a, b, transform.angle);
    }
    case "reflect-plane": {
      const plane = scene.get(transform.planeId);
      if (!plane?.valid || plane.type !== "plane") return null;
      return reflectPointAcrossPlane(point, plane);
    }
    case "reflect-point": {
      const center = scene.get(transform.pointId);
      if (!center?.valid || center.type !== "point") return null;
      return reflectPointAcrossPoint(point, center);
    }
    case "homothety": {
      const center = scene.get(transform.centerId);
      if (!center?.valid || center.type !== "point") return null;
      return homothetyPoint(point, center, transform.ratio);
    }
    default:
      return null;
  }
}

export function depsOf(object) {
  switch (object.type) {
    case "point":
      switch (object.subtype) {
        case "on-object":
          return object.parentId ? [object.parentId] : [];
        case "midpoint":
        case "center":
          return object.pointIds || [];
        case "intersection":
          return object.objectIds || [];
        case "foot":
          return [object.pointId, object.targetId].filter(Boolean);
        case "closest":
          return object.lineIds || [];
        case "transformed":
          return [
            object.sourceId,
            ...transformReferenceIds(object.transform),
          ].filter(Boolean);
        default:
          return [];
      }
    case "segment":
    case "line":
    case "ray":
      if (object.subtype === "transformed") {
        return [
          object.sourceId,
          ...transformReferenceIds(object.transform),
        ].filter(Boolean);
      }
      if (object.subtype === "plane-plane") {
        return object.planeIds || [];
      }
      if (object.subtype === "parallel") {
        return [object.lineId, object.pointId].filter(Boolean);
      }
      if (object.subtype === "normal-plane") {
        return [object.planeId, object.pointId].filter(Boolean);
      }
      return object.pointIds || [];
    case "plane":
      if (object.subtype === "transformed") {
        return [
          object.sourceId,
          ...transformReferenceIds(object.transform),
        ].filter(Boolean);
      }
      if (object.subtype === "parallel") {
        return [object.planeId, object.pointId].filter(Boolean);
      }
      if (object.subtype === "perpendicular-line") {
        return [object.lineId, object.pointId].filter(Boolean);
      }
      return object.pointIds || [];
    case "sphere":
      if (object.subtype === "transformed") {
        return [
          object.sourceId,
          ...transformReferenceIds(object.transform),
        ].filter(Boolean);
      }
      return [object.centerId, object.radiusPointId].filter(Boolean);
    case "circle":
      if (object.subtype === "transformed") {
        return [
          object.sourceId,
          ...transformReferenceIds(object.transform),
        ].filter(Boolean);
      }
      if (object.subtype === "plane-sphere") {
        return [object.planeId, object.sphereId].filter(Boolean);
      }
      return object.pointIds || [];
    case "polyhedron":
      if (object.subtype === "transformed") {
        return [
          object.sourceId,
          ...transformReferenceIds(object.transform),
        ].filter(Boolean);
      }
      if (object.subtype === "regular") {
        return [object.centerId, object.scalePointId].filter(Boolean);
      }
      if (object.subtype === "prism") {
        return [object.centerId, object.radiusPointId].filter(Boolean);
      }
      if (object.subtype === "pyramid") {
        return [
          object.centerId,
          object.radiusPointId,
          object.apexId,
        ].filter(Boolean);
      }
      return [];
    case "section":
      return [object.planeId, object.polyhedronId].filter(Boolean);
    case "measurement":
      return object.refs || [];
    default:
      return [];
  }
}

export function objectLabel(scene, object) {
  if (!object) return "?";
  if (object.type === "measurement") return measurementLabel(scene, object);
  if (object.label) return object.label;

  const labelOf = (id) => {
    const item = scene.get(id);
    return item ? objectLabel(scene, item) : "?";
  };

  switch (object.type) {
    case "point":
      return object.label || "P";
    case "segment":
    case "line":
    case "ray":
      if (object.pointIds?.length === 2) {
        const text = object.pointIds.map(labelOf).join("");
        return object.type === "ray" ? `→${text}` : text;
      }
      if (object.subtype === "plane-plane") return "交线";
      if (object.subtype === "parallel" && object.lineId) {
        return `${labelOf(object.lineId)}'`;
      }
      if (object.subtype === "transformed" && object.sourceId) {
        return `${labelOf(object.sourceId)}'`;
      }
      return object.type === "segment" ? "s" : "l";
    case "plane":
      if (object.pointIds?.length === 3) {
        return `平面 ${object.pointIds.map(labelOf).join("")}`;
      }
      if (object.subtype === "transformed" && object.sourceId) {
        return `${labelOf(object.sourceId)}'`;
      }
      return "平面";
    case "sphere":
      if (object.centerId) return `球 ${labelOf(object.centerId)}`;
      if (object.subtype === "transformed" && object.sourceId) {
        return `${labelOf(object.sourceId)}'`;
      }
      return "球";
    case "circle":
      if (object.pointIds?.length === 3) {
        return `圆 ${object.pointIds.map(labelOf).join("")}`;
      }
      if (object.subtype === "plane-sphere") return "截口圆";
      if (object.subtype === "transformed" && object.sourceId) {
        return `${labelOf(object.sourceId)}'`;
      }
      return "圆";
    case "polyhedron":
      if (object.subtype === "transformed" && object.sourceId) {
        return `${labelOf(object.sourceId)}'`;
      }
      if (object.subtype === "regular" && object.shape) {
        return POLYHEDRON_LABELS[object.shape] || "正多面体";
      }
      return POLYHEDRON_LABELS[object.subtype] || "多面体";
    case "section":
      return "截面";
    default:
      return object.id;
  }
}

export function measurementLabel(scene, object) {
  if (object.label) return object.label;
  const refs = Array.isArray(object.refs) ? object.refs : [];
  const labelOf = (id) => {
    const item = scene.get(id);
    return item ? objectLabel(scene, item) : "?";
  };
  switch (object.kind) {
    case "distance":
      if (refs.length === 0) return "距离";
      if (refs.length === 1) return labelOf(refs[0]);
      return refs.map(labelOf).join("");
    case "point-plane":
      return "点面距";
    case "angle":
      return refs.length ? `∠${refs.map(labelOf).join("")}` : "角度";
    case "line-plane-angle":
      return "线面角";
    case "plane-angle":
      return "面面角";
    case "radius":
      return "半径";
    case "area":
      return "面积";
    case "volume":
      return "体积";
    default:
      return "度量";
  }
}

export function measurementText(object) {
  if (!object?.valid) return "—";
  if (
    object.kind === "angle" ||
    object.kind === "line-plane-angle" ||
    object.kind === "plane-angle"
  ) {
    return formatAngle(object.value, 2);
  }
  return formatNumber(object.value, 3);
}

export function measurementDisplay(scene, object) {
  return `${measurementLabel(scene, object)} = ${measurementText(object)}`;
}

export function objectTypeLabel(object) {
  switch (object.type) {
    case "point":
      if (object.subtype === "center") {
        return object.centerType === "circumcenter" ? "外心" : "重心";
      }
      return POINT_SUBTYPE_LABELS[object.subtype] || "点";
    case "segment":
      return object.subtype === "transformed"
        ? "变换线段"
        : object.subtype === "plane-plane"
          ? "两平面交线"
          : "线段";
    case "line":
      if (object.subtype === "transformed") return "变换直线";
      if (object.subtype === "two-points") return "直线";
      return LINE_SUBTYPE_LABELS[object.subtype] || "直线";
    case "ray":
      if (object.subtype === "transformed") return "变换射线";
      if (object.subtype === "two-points") return "射线";
      return LINE_SUBTYPE_LABELS[object.subtype] || "射线";
    case "plane":
      if (object.subtype === "transformed") return "变换平面";
      if (object.subtype === "three-points") return "平面";
      if (object.subtype === "parallel") return "平行平面";
      if (object.subtype === "perpendicular-line") return "垂直平面";
      return "平面";
    case "sphere":
      if (object.subtype === "transformed") return "变换球";
      if (object.subtype === "fixed-radius") return "定长球";
      return "球";
    case "circle":
      if (object.subtype === "transformed") return "变换圆";
      if (object.subtype === "plane-sphere") return "截口圆";
      return "空间圆";
    case "polyhedron":
      if (object.subtype === "regular" && object.shape) {
        return POLYHEDRON_LABELS[object.shape] || "正多面体";
      }
      return POLYHEDRON_LABELS[object.subtype] || "多面体";
    case "section":
      return "截面";
    case "measurement":
      return MEASUREMENT_LABELS[object.kind] || "度量";
    default:
      return object.type;
  }
}

export function objectDetail(object) {
  switch (object.type) {
    case "point":
      return object.valid
        ? `(${formatNumber(object.x, 2)}, ${formatNumber(
            object.y,
            2,
          )}, ${formatNumber(object.z, 2)})`
        : object.invalidReason || "无效";
    case "segment":
      return object.valid
        ? `长度 ${formatNumber(dist(object.a, object.b), 3)}`
        : object.invalidReason || "";
    case "line":
    case "ray": {
      if (!object.valid) return object.invalidReason || "";
      const direction = normalize(sub(object.b, object.a));
      return direction
        ? `方向 (${formatNumber(direction.x, 2)}, ${formatNumber(
            direction.y,
            2,
          )}, ${formatNumber(direction.z, 2)})`
        : "";
    }
    case "plane":
      return object.valid
        ? `法向 (${formatNumber(object.normal.x, 2)}, ${formatNumber(
            object.normal.y,
            2,
          )}, ${formatNumber(object.normal.z, 2)})`
        : object.invalidReason || "";
    case "sphere":
      return object.valid
        ? `r = ${formatNumber(object.radius, 3)}`
        : object.invalidReason || "";
    case "circle":
      return object.valid
        ? `r = ${formatNumber(object.radius, 3)}`
        : object.invalidReason || "";
    case "polyhedron":
      if (!object.valid) return object.invalidReason || "";
      return `V = ${formatNumber(object.volume, 3)}，S = ${formatNumber(
        object.area,
        3,
      )}`;
    case "section":
      return object.valid
        ? `S = ${formatNumber(object.area, 3)}`
        : object.invalidReason || "";
    case "measurement":
      return measurementText(object);
    default:
      return "";
  }
}

function polyhedronValidMetrics(object) {
  const metrics = polyhedronMetrics(object.vertices, object.faces);
  object.area = metrics.area;
  object.volume = metrics.volume;
  object.centroid = metrics.centroid;
  object.edges = polyhedronEdges(object.faces);
  object.triangles = triangulateFaces(object.faces);
}

export class Scene {
  constructor() {
    this.objects = [];
    this.byId = new Map();
    this.counters = {};
  }

  nextId(type) {
    const prefix = TYPE_PREFIX[type] || "o";
    const current = (this.counters[type] || 0) + 1;
    this.counters[type] = current;
    return `${prefix}${current}`;
  }

  nextPointLabel() {
    const used = new Set(
      this.objects
        .filter((object) => object.type === "point" && object.label)
        .map((object) => object.label),
    );
    for (let index = 0; index < 26 * 10; index += 1) {
      const candidate = pointLabelSequence(index);
      if (!used.has(candidate)) return candidate;
    }
    return `P${this.counters.point || this.objects.length + 1}`;
  }

  get(id) {
    return this.byId.get(id) || null;
  }

  add(object, recompute = true) {
    const item = { ...object };
    item.type = item.type || "point";
    item.id = item.id || this.nextId(item.type);
    if (this.byId.has(item.id)) {
      throw new Error(`对象 id 重复：${item.id}`);
    }
    const idMatch = String(item.id).match(/^([a-z]+)(\d+)$/);
    if (idMatch) {
      const typeEntry = Object.entries(TYPE_PREFIX).find(
        ([, prefix]) => prefix === idMatch[1],
      );
      if (typeEntry) {
        this.counters[typeEntry[0]] = Math.max(
          this.counters[typeEntry[0]] || 0,
          Number(idMatch[2]),
        );
      }
    }
    item.visible = item.visible !== false;
    item.locked = Boolean(item.locked);
    item.color = item.color || TYPE_COLORS[item.type] || "#2563eb";
    item.style = { ...DEFAULT_STYLE, ...(item.style || {}) };
    if (item.type === "point" && !item.label) {
      item.label = this.nextPointLabel();
    }
    if (item.transform) item.transform = cloneTransform(item.transform);
    this.objects.push(item);
    this.byId.set(item.id, item);
    if (recompute) this.recompute();
    return item;
  }

  addMany(objects) {
    const added = objects.map((object) => this.add(object, false));
    this.recompute();
    return added;
  }

  remove(ids) {
    const requested = Array.isArray(ids) ? ids : [ids];
    const removeSet = new Set(requested.filter((id) => this.byId.has(id)));
    let changed = true;
    while (changed) {
      changed = false;
      for (const object of this.objects) {
        if (removeSet.has(object.id)) continue;
        if (depsOf(object).some((id) => removeSet.has(id))) {
          removeSet.add(object.id);
          changed = true;
        }
      }
    }
    this.objects = this.objects.filter((object) => {
      if (removeSet.has(object.id)) {
        this.byId.delete(object.id);
        return false;
      }
      return true;
    });
    this.recompute();
    return [...removeSet];
  }

  clear() {
    this.objects = [];
    this.byId.clear();
    this.counters = {};
  }

  topologicalOrder() {
    const order = [];
    const state = new Map();
    const visit = (object) => {
      const current = state.get(object.id) || 0;
      if (current === 2) return;
      if (current === 1) throw new Error("对象依赖存在循环");
      state.set(object.id, 1);
      for (const dependency of depsOf(object)) {
        const parent = this.get(dependency);
        if (parent) visit(parent);
      }
      state.set(object.id, 2);
      order.push(object);
    };
    for (const object of this.objects) visit(object);
    return order;
  }

  recompute() {
    let order;
    try {
      order = this.topologicalOrder();
    } catch {
      order = [...this.objects];
    }
    for (const object of order) {
      object.valid = false;
      object.invalidReason = "";
    }
    for (const object of order) {
      const invalidDependency = depsOf(object).some((id) => {
        const dependency = this.get(id);
        return !dependency || !dependency.valid;
      });
      if (invalidDependency) {
        object.invalidReason = "依赖对象无效";
        continue;
      }
      try {
        this.computeObject(object);
      } catch {
        object.valid = false;
        object.invalidReason = "计算失败";
      }
    }
  }

  computeObject(object) {
    switch (object.type) {
      case "point":
        this.computePoint(object);
        break;
      case "segment":
      case "line":
      case "ray":
        this.computeLineLike(object);
        break;
      case "plane":
        this.computePlane(object);
        break;
      case "sphere":
        this.computeSphere(object);
        break;
      case "circle":
        this.computeCircle(object);
        break;
      case "polyhedron":
        this.computePolyhedron(object);
        break;
      case "section":
        this.computeSection(object);
        break;
      case "measurement":
        this.computeMeasurement(object);
        break;
      default:
        object.valid = false;
        object.invalidReason = "未知对象类型";
    }
  }

  computePoint(object) {
    switch (object.subtype) {
      case "free":
        object.valid =
          Number.isFinite(object.x) &&
          Number.isFinite(object.y) &&
          Number.isFinite(object.z);
        if (!object.valid) object.invalidReason = "坐标无效";
        return;
      case "on-object": {
        const parent = this.get(object.parentId);
        if (!parent?.valid) break;
        if (["segment", "line", "ray"].includes(parent.type)) {
          let t = Number(object.param);
          if (!Number.isFinite(t)) break;
          if (parent.type === "segment") t = clamp(t, 0, 1);
          else if (parent.type === "ray") t = Math.max(0, t);
          const point = lerp(parent.a, parent.b, t);
          object.x = point.x;
          object.y = point.y;
          object.z = point.z;
          object.valid = true;
          return;
        }
        if (parent.type === "plane") {
          const u = Number(object.u);
          const v = Number(object.v);
          if (!Number.isFinite(u) || !Number.isFinite(v)) break;
          const point = add(
            parent.origin,
            add(scale(parent.u, u), scale(parent.v, v)),
          );
          object.x = point.x;
          object.y = point.y;
          object.z = point.z;
          object.valid = true;
          return;
        }
        if (parent.type === "sphere") {
          const dir = normalize(object.dir || { x: 1, y: 0, z: 0 });
          if (!dir) break;
          const point = add(parent.center, scale(dir, parent.radius));
          object.x = point.x;
          object.y = point.y;
          object.z = point.z;
          object.valid = true;
          return;
        }
        if (parent.type === "circle") {
          const angle = Number(object.param);
          if (!Number.isFinite(angle)) break;
          const point = add(
            parent.center,
            add(
              scale(parent.u, Math.cos(angle) * parent.radius),
              scale(parent.v, Math.sin(angle) * parent.radius),
            ),
          );
          object.x = point.x;
          object.y = point.y;
          object.z = point.z;
          object.valid = true;
          return;
        }
        break;
      }
      case "midpoint": {
        const a = this.get(object.pointIds?.[0]);
        const b = this.get(object.pointIds?.[1]);
        if (!a?.valid || !b?.valid) break;
        const point = midpoint(a, b);
        object.x = point.x;
        object.y = point.y;
        object.z = point.z;
        object.valid = true;
        return;
      }
      case "intersection": {
        const a = this.get(object.objectIds?.[0]);
        const b = this.get(object.objectIds?.[1]);
        if (!a?.valid || !b?.valid) break;
        let point = null;
        const lineLike = (obj) =>
          ["segment", "line", "ray"].includes(obj.type);
        if (lineLike(a) && lineLike(b)) {
          point = lineLikeLineIntersection(a, b);
        } else if (lineLike(a) && b.type === "plane") {
          point = lineLikePlaneIntersection(a, b);
        } else if (a.type === "plane" && lineLike(b)) {
          point = lineLikePlaneIntersection(b, a);
        } else if (lineLike(a) && b.type === "sphere") {
          const points = lineLikeSphereIntersections(
            a,
            b.center,
            b.radius,
          );
          point = points[Number(object.branch) || 0] || null;
        } else if (a.type === "sphere" && lineLike(b)) {
          const points = lineLikeSphereIntersections(
            b,
            a.center,
            a.radius,
          );
          point = points[Number(object.branch) || 0] || null;
        }
        if (!point) break;
        object.x = point.x;
        object.y = point.y;
        object.z = point.z;
        object.valid = true;
        return;
      }
      case "foot": {
        const point = this.get(object.pointId);
        const target = this.get(object.targetId);
        if (!point?.valid || !target?.valid) break;
        let result = null;
        if (target.type === "plane") {
          result = projectPointOnPlane(point, target);
        } else if (["segment", "line", "ray"].includes(target.type)) {
          result = projectPointOnLine(point, target.a, target.b)?.point;
        }
        if (!result) break;
        object.x = result.x;
        object.y = result.y;
        object.z = result.z;
        object.valid = true;
        return;
      }
      case "center": {
        const points = (object.pointIds || [])
          .map((id) => this.get(id))
          .filter((point) => point?.valid);
        if (points.length !== (object.pointIds || []).length || points.length < 3) {
          break;
        }
        if (object.centerType === "circumcenter") {
          if (points.length !== 3) break;
          const circle = circumcircle3D(points[0], points[1], points[2]);
          if (!circle) break;
          object.x = circle.center.x;
          object.y = circle.center.y;
          object.z = circle.center.z;
          object.valid = true;
          return;
        }
        const center = scale(
          points.reduce(
            (sum, point) => add(sum, point),
            { x: 0, y: 0, z: 0 },
          ),
          1 / points.length,
        );
        object.x = center.x;
        object.y = center.y;
        object.z = center.z;
        object.valid = true;
        return;
      }
      case "closest": {
        const a = this.get(object.lineIds?.[0]);
        const b = this.get(object.lineIds?.[1]);
        if (!a?.valid || !b?.valid) break;
        const closest = lineLineClosest(a.a, a.b, b.a, b.b);
        if (!closest) break;
        const point = Number(object.branch) === 1 ? closest.pointB : closest.pointA;
        object.x = point.x;
        object.y = point.y;
        object.z = point.z;
        object.valid = true;
        return;
      }
      case "transformed": {
        const source = this.get(object.sourceId);
        if (!source?.valid || source.type !== "point") break;
        const point = applyTransformToPoint(
          this,
          { x: source.x, y: source.y, z: source.z },
          object.transform,
        );
        if (!point) break;
        object.x = point.x;
        object.y = point.y;
        object.z = point.z;
        object.valid = true;
        return;
      }
      default:
        break;
    }
    object.valid = false;
    object.invalidReason = object.invalidReason || "无法计算该点";
  }

  computeLineLike(object) {
    const subtype = object.subtype || "two-points";
    if (subtype === "two-points") {
      const a = this.get(object.pointIds?.[0]);
      const b = this.get(object.pointIds?.[1]);
      if (!a?.valid || !b?.valid) {
        object.valid = false;
        object.invalidReason = "端点无效";
        return;
      }
      object.a = { x: a.x, y: a.y, z: a.z };
      object.b = { x: b.x, y: b.y, z: b.z };
      object.valid = dist(object.a, object.b) > EPS;
      if (!object.valid) object.invalidReason = "长度为零";
      return;
    }
    if (subtype === "plane-plane") {
      const planeA = this.get(object.planeIds?.[0]);
      const planeB = this.get(object.planeIds?.[1]);
      if (!planeA?.valid || !planeB?.valid) {
        object.valid = false;
        object.invalidReason = "平面无效";
        return;
      }
      const intersection = planePlaneIntersection(planeA, planeB);
      if (!intersection) {
        object.valid = false;
        object.invalidReason = "两平面平行或重合";
        return;
      }
      object.a = { ...intersection.point };
      object.b = add(intersection.point, intersection.direction);
      object.valid = true;
      return;
    }
    if (subtype === "parallel") {
      const base = this.get(object.lineId);
      const through = this.get(object.pointId);
      if (!base?.valid || !through?.valid) {
        object.valid = false;
        object.invalidReason = "依赖对象无效";
        return;
      }
      const direction = normalize(sub(base.b, base.a));
      if (!direction) {
        object.valid = false;
        object.invalidReason = "基准线退化";
        return;
      }
      object.a = { x: through.x, y: through.y, z: through.z };
      object.b = add(object.a, direction);
      object.valid = true;
      return;
    }
    if (subtype === "normal-plane") {
      const plane = this.get(object.planeId);
      const through = this.get(object.pointId);
      if (!plane?.valid || !through?.valid) {
        object.valid = false;
        object.invalidReason = "依赖对象无效";
        return;
      }
      object.a = { x: through.x, y: through.y, z: through.z };
      object.b = add(object.a, plane.normal);
      object.valid = true;
      return;
    }
    if (subtype === "transformed") {
      const source = this.get(object.sourceId);
      if (
        !source?.valid ||
        !["segment", "line", "ray"].includes(source.type)
      ) {
        object.valid = false;
        object.invalidReason = "源对象无效";
        return;
      }
      const a = applyTransformToPoint(this, source.a, object.transform);
      const b = applyTransformToPoint(this, source.b, object.transform);
      if (!a || !b || dist(a, b) < EPS) {
        object.valid = false;
        object.invalidReason = "变换退化";
        return;
      }
      object.a = a;
      object.b = b;
      object.valid = true;
      return;
    }
    object.valid = false;
    object.invalidReason = "未知线构造";
  }

  computePlane(object) {
    const subtype = object.subtype || "three-points";
    if (subtype === "three-points") {
      const points = (object.pointIds || []).map((id) => this.get(id));
      if (points.length !== 3 || points.some((point) => !point?.valid)) {
        object.valid = false;
        object.invalidReason = "三点无效";
        return;
      }
      const plane = planeFromPoints(points[0], points[1], points[2]);
      if (!plane) {
        object.valid = false;
        object.invalidReason = "三点共线，无法确定平面";
        return;
      }
      Object.assign(object, plane);
      object.valid = true;
      return;
    }
    if (subtype === "parallel") {
      const source = this.get(object.planeId);
      const through = this.get(object.pointId);
      if (!source?.valid || !through?.valid) {
        object.valid = false;
        object.invalidReason = "依赖对象无效";
        return;
      }
      const plane = planeFromPointNormal(through, source.normal);
      if (!plane) {
        object.valid = false;
        object.invalidReason = "平面退化";
        return;
      }
      Object.assign(object, plane);
      object.valid = true;
      return;
    }
    if (subtype === "perpendicular-line") {
      const line = this.get(object.lineId);
      const through = this.get(object.pointId);
      if (!line?.valid || !through?.valid) {
        object.valid = false;
        object.invalidReason = "依赖对象无效";
        return;
      }
      const direction = normalize(sub(line.b, line.a));
      if (!direction) {
        object.valid = false;
        object.invalidReason = "直线退化";
        return;
      }
      const plane = planeFromPointNormal(through, direction);
      if (!plane) {
        object.valid = false;
        object.invalidReason = "平面退化";
        return;
      }
      Object.assign(object, plane);
      object.valid = true;
      return;
    }
    if (subtype === "transformed") {
      const source = this.get(object.sourceId);
      if (!source?.valid || source.type !== "plane") {
        object.valid = false;
        object.invalidReason = "源平面无效";
        return;
      }
      const origin = applyTransformToPoint(this, source.origin, object.transform);
      const uPoint = applyTransformToPoint(
        this,
        add(source.origin, source.u),
        object.transform,
      );
      const vPoint = applyTransformToPoint(
        this,
        add(source.origin, source.v),
        object.transform,
      );
      if (!origin || !uPoint || !vPoint) {
        object.valid = false;
        object.invalidReason = "变换退化";
        return;
      }
      const plane = planeFromPoints(origin, uPoint, vPoint);
      if (!plane) {
        object.valid = false;
        object.invalidReason = "变换退化";
        return;
      }
      Object.assign(object, plane);
      object.valid = true;
      return;
    }
    object.valid = false;
    object.invalidReason = "未知平面构造";
  }

  computeSphere(object) {
    const subtype = object.subtype || "center-point";
    if (subtype === "center-point") {
      const center = this.get(object.centerId);
      const radiusPoint = this.get(object.radiusPointId);
      if (!center?.valid || !radiusPoint?.valid) {
        object.valid = false;
        object.invalidReason = "球心或球上点无效";
        return;
      }
      object.center = { x: center.x, y: center.y, z: center.z };
      object.radius = dist(center, radiusPoint);
      object.valid = object.radius > EPS;
      if (!object.valid) object.invalidReason = "半径为零";
      return;
    }
    if (subtype === "fixed-radius") {
      const center = this.get(object.centerId);
      const radius = Number(object.fixedRadius);
      if (!center?.valid || !(radius > EPS)) {
        object.valid = false;
        object.invalidReason = "球心或半径无效";
        return;
      }
      object.center = { x: center.x, y: center.y, z: center.z };
      object.radius = radius;
      object.valid = true;
      return;
    }
    if (subtype === "transformed") {
      const source = this.get(object.sourceId);
      if (!source?.valid || source.type !== "sphere") {
        object.valid = false;
        object.invalidReason = "源球无效";
        return;
      }
      const center = applyTransformToPoint(this, source.center, object.transform);
      const radius = source.radius * transformScale(object.transform);
      if (!center || !(radius > EPS)) {
        object.valid = false;
        object.invalidReason = "变换退化";
        return;
      }
      object.center = center;
      object.radius = radius;
      object.valid = true;
      return;
    }
    object.valid = false;
    object.invalidReason = "未知球构造";
  }

  computeCircle(object) {
    const subtype = object.subtype || "three-points";
    if (subtype === "three-points") {
      const points = (object.pointIds || []).map((id) => this.get(id));
      if (points.length !== 3 || points.some((point) => !point?.valid)) {
        object.valid = false;
        object.invalidReason = "三点无效";
        return;
      }
      const circle = circumcircle3D(points[0], points[1], points[2]);
      if (!circle) {
        object.valid = false;
        object.invalidReason = "三点共线，无法确定圆";
        return;
      }
      object.center = circle.center;
      object.radius = circle.radius;
      object.normal = circle.normal;
      object.u = circle.u;
      object.v = circle.v;
      object.valid = true;
      return;
    }
    if (subtype === "plane-sphere") {
      const plane = this.get(object.planeId);
      const sphere = this.get(object.sphereId);
      if (!plane?.valid || !sphere?.valid) {
        object.valid = false;
        object.invalidReason = "平面或球无效";
        return;
      }
      const intersection = planeSphereIntersection(
        plane,
        sphere.center,
        sphere.radius,
      );
      if (!intersection || intersection.radius < 1e-6) {
        object.valid = false;
        object.invalidReason = "平面与球无截口圆";
        return;
      }
      object.center = intersection.center;
      object.radius = intersection.radius;
      object.normal = plane.normal;
      object.u = plane.u;
      object.v = plane.v;
      object.valid = true;
      return;
    }
    if (subtype === "transformed") {
      const source = this.get(object.sourceId);
      if (!source?.valid || source.type !== "circle") {
        object.valid = false;
        object.invalidReason = "源圆无效";
        return;
      }
      const center = applyTransformToPoint(this, source.center, object.transform);
      const p1 = applyTransformToPoint(
        this,
        add(source.center, scale(source.u, source.radius)),
        object.transform,
      );
      const p2 = applyTransformToPoint(
        this,
        add(source.center, scale(source.v, source.radius)),
        object.transform,
      );
      if (!center || !p1 || !p2) {
        object.valid = false;
        object.invalidReason = "变换退化";
        return;
      }
      const circle = circumcircle3D(center, p1, p2);
      if (!circle) {
        object.valid = false;
        object.invalidReason = "变换退化";
        return;
      }
      object.center = circle.center;
      object.radius = circle.radius;
      object.normal = circle.normal;
      object.u = circle.u;
      object.v = circle.v;
      object.valid = true;
      return;
    }
    object.valid = false;
    object.invalidReason = "未知圆构造";
  }

  computePolyhedron(object) {
    const subtype = object.subtype || "regular";
    if (subtype === "regular") {
      const center = this.get(object.centerId);
      const scalePoint = this.get(object.scalePointId);
      if (!center?.valid || !scalePoint?.valid) {
        object.valid = false;
        object.invalidReason = "中心或基准点无效";
        return;
      }
      const shape = regularPolyhedronShape(object.shape);
      const size = dist(center, scalePoint);
      if (!(size > EPS) || shape.vertices.length === 0) {
        object.valid = false;
        object.invalidReason = "尺寸为零或未知正多面体";
        return;
      }
      object.vertices = shape.vertices.map((vertex) =>
        add(center, scale(vertex, size)),
      );
      object.faces = shape.faces.map((face) => [...face]);
      object.edges = shape.edges.map((edge) => [...edge]);
      polyhedronValidMetrics(object);
      object.valid = true;
      return;
    }
    if (subtype === "prism") {
      const center = this.get(object.centerId);
      const radiusPoint = this.get(object.radiusPointId);
      if (!center?.valid || !radiusPoint?.valid) {
        object.valid = false;
        object.invalidReason = "底面中心或半径点无效";
        return;
      }
      const sides = clamp(Math.round(Number(object.sides) || 4), 3, 24);
      const height = Number(object.height);
      const dx = radiusPoint.x - center.x;
      const dy = radiusPoint.y - center.y;
      const radius = Math.hypot(dx, dy);
      if (!(radius > EPS) || !Number.isFinite(height) || Math.abs(height) < EPS) {
        object.valid = false;
        object.invalidReason = "底面半径或高无效";
        return;
      }
      const startAngle = Math.atan2(dy, dx);
      const base = [];
      const top = [];
      for (let index = 0; index < sides; index += 1) {
        const angle = startAngle + (TAU * index) / sides;
        const x = center.x + Math.cos(angle) * radius;
        const y = center.y + Math.sin(angle) * radius;
        base.push({ x, y, z: center.z });
        top.push({ x, y, z: center.z + height });
      }
      object.vertices = [...base, ...top];
      object.faces = [
        Array.from({ length: sides }, (_, index) => index),
        Array.from({ length: sides }, (_, index) => sides + index),
        ...Array.from({ length: sides }, (_, index) => [
          index,
          (index + 1) % sides,
          sides + ((index + 1) % sides),
          sides + index,
        ]),
      ];
      polyhedronValidMetrics(object);
      object.valid = true;
      return;
    }
    if (subtype === "pyramid") {
      const center = this.get(object.centerId);
      const radiusPoint = this.get(object.radiusPointId);
      const apex = this.get(object.apexId);
      if (!center?.valid || !radiusPoint?.valid || !apex?.valid) {
        object.valid = false;
        object.invalidReason = "底面或顶点无效";
        return;
      }
      const sides = clamp(Math.round(Number(object.sides) || 4), 3, 24);
      const dx = radiusPoint.x - center.x;
      const dy = radiusPoint.y - center.y;
      const radius = Math.hypot(dx, dy);
      if (!(radius > EPS)) {
        object.valid = false;
        object.invalidReason = "底面半径无效";
        return;
      }
      const startAngle = Math.atan2(dy, dx);
      const base = [];
      for (let index = 0; index < sides; index += 1) {
        const angle = startAngle + (TAU * index) / sides;
        base.push({
          x: center.x + Math.cos(angle) * radius,
          y: center.y + Math.sin(angle) * radius,
          z: center.z,
        });
      }
      const apexIndex = base.length;
      object.vertices = [...base, { x: apex.x, y: apex.y, z: apex.z }];
      object.faces = [
        Array.from({ length: sides }, (_, index) => index),
        ...Array.from({ length: sides }, (_, index) => [
          index,
          (index + 1) % sides,
          apexIndex,
        ]),
      ];
      polyhedronValidMetrics(object);
      if (!(object.volume > 1e-8)) {
        object.valid = false;
        object.invalidReason = "退化棱锥";
        return;
      }
      object.valid = true;
      return;
    }
    if (subtype === "transformed") {
      const source = this.get(object.sourceId);
      if (!source?.valid || source.type !== "polyhedron") {
        object.valid = false;
        object.invalidReason = "源多面体无效";
        return;
      }
      const vertices = source.vertices.map((vertex) =>
        applyTransformToPoint(this, vertex, object.transform),
      );
      if (vertices.some((vertex) => !vertex)) {
        object.valid = false;
        object.invalidReason = "变换退化";
        return;
      }
      object.vertices = vertices;
      object.faces = source.faces.map((face) => [...face]);
      polyhedronValidMetrics(object);
      if (
        !Number.isFinite(object.volume) ||
        !Number.isFinite(object.area) ||
        !(object.volume > 0) ||
        !(object.area > 0)
      ) {
        object.valid = false;
        object.invalidReason = "变换退化";
        return;
      }
      object.valid = true;
      return;
    }
    object.valid = false;
    object.invalidReason = "未知多面体构造";
  }

  computeSection(object) {
    const plane = this.get(object.planeId);
    const solid = this.get(object.polyhedronId);
    if (!plane?.valid || !solid?.valid) {
      object.valid = false;
      object.invalidReason = "平面或多面体无效";
      return;
    }
    const candidates = [];
    const addPoint = (point) => {
      if (
        !candidates.some((candidate) => dist(candidate, point) < 1e-5)
      ) {
        candidates.push(point);
      }
    };
    for (const [ia, ib] of solid.edges) {
      const a = solid.vertices[ia];
      const b = solid.vertices[ib];
      const da = dot(plane.normal, a) - plane.d;
      const db = dot(plane.normal, b) - plane.d;
      if (Math.abs(da) < 1e-7) addPoint(a);
      if (Math.abs(db) < 1e-7) addPoint(b);
      if (da * db < -1e-12) {
        const t = da / (da - db);
        addPoint(lerp(a, b, t));
      }
    }
    if (candidates.length < 3) {
      object.valid = false;
      object.invalidReason = "平面与多面体没有形成截面";
      return;
    }
    const center = scale(
      candidates.reduce(
        (sum, point) => add(sum, point),
        { x: 0, y: 0, z: 0 },
      ),
      1 / candidates.length,
    );
    candidates.sort((a, b) => {
      const aa = Math.atan2(
        dot(sub(a, center), plane.v),
        dot(sub(a, center), plane.u),
      );
      const bb = Math.atan2(
        dot(sub(b, center), plane.v),
        dot(sub(b, center), plane.u),
      );
      return aa - bb;
    });
    object.vertices = candidates;
    object.area = polygonArea3D(candidates);
    object.centroid = center;
    object.valid = true;
  }

  computeMeasurement(object) {
    const refs = (object.refs || []).map((id) => this.get(id));
    let value = null;
    let anchor = null;

    if (object.kind === "distance") {
      if (
        refs.length === 2 &&
        refs.every((item) => item?.valid && item.type === "point")
      ) {
        value = dist(refs[0], refs[1]);
        anchor = midpoint(refs[0], refs[1]);
      } else if (
        refs.length === 1 &&
        refs[0]?.valid &&
        ["segment", "line", "ray"].includes(refs[0].type)
      ) {
        value = dist(refs[0].a, refs[0].b);
        anchor = midpoint(refs[0].a, refs[0].b);
      }
    } else if (object.kind === "point-plane") {
      if (
        refs.length === 2 &&
        refs[0]?.valid &&
        refs[0].type === "point" &&
        refs[1]?.valid &&
        refs[1].type === "plane"
      ) {
        value = planePointDistance(refs[0], refs[1]);
        anchor = midpoint(
          { x: refs[0].x, y: refs[0].y, z: refs[0].z },
          projectPointOnPlane(refs[0], refs[1]),
        );
      }
    } else if (object.kind === "angle") {
      if (
        refs.length === 3 &&
        refs.every((item) => item?.valid && item.type === "point")
      ) {
        value = angleAt(refs[0], refs[1], refs[2]);
        anchor = { x: refs[1].x, y: refs[1].y, z: refs[1].z };
      }
    } else if (object.kind === "line-plane-angle") {
      if (
        refs.length === 2 &&
        refs.every((item) => item?.valid) &&
        ["segment", "line", "ray"].includes(refs[0].type) &&
        refs[1].type === "plane"
      ) {
        value = linePlaneAngle(refs[0].a, refs[0].b, refs[1]);
        anchor = midpoint(refs[0].a, refs[0].b);
      }
    } else if (object.kind === "plane-angle") {
      if (
        refs.length === 2 &&
        refs.every(
          (item) => item?.valid && item.type === "plane",
        )
      ) {
        value = planePlaneAngle(refs[0], refs[1]);
        const intersection = planePlaneIntersection(refs[0], refs[1]);
        anchor = intersection?.point || refs[0].origin;
      }
    } else if (object.kind === "radius") {
      if (
        refs.length === 1 &&
        refs[0]?.valid &&
        refs[0].type === "sphere"
      ) {
        value = refs[0].radius;
        anchor = refs[0].center;
      }
    } else if (object.kind === "area") {
      const target = refs[0];
      if (target?.valid) {
        if (target.type === "polyhedron") {
          value = target.area;
          anchor = target.centroid;
        } else if (target.type === "sphere") {
          value = 4 * Math.PI * target.radius * target.radius;
          anchor = target.center;
        } else if (target.type === "section") {
          value = target.area;
          anchor = target.centroid;
        }
      }
    } else if (object.kind === "volume") {
      const target = refs[0];
      if (target?.valid) {
        if (target.type === "polyhedron") {
          value = target.volume;
          anchor = target.centroid;
        } else if (target.type === "sphere") {
          value = (4 / 3) * Math.PI * target.radius ** 3;
          anchor = target.center;
        }
      }
    }

    if (value === null || !Number.isFinite(value) || !anchor) {
      object.valid = false;
      object.invalidReason = "度量依赖无效";
      return;
    }
    object.value = value;
    object.anchor = anchor;
    object.valid = true;
  }

  serialize(state = {}) {
    return {
      version: SCENE_VERSION,
      counters: { ...this.counters },
      objects: this.objects.map(serializeObject),
      ...(state.view ? { view: structuredClone(state.view) } : {}),
      ...(state.options ? { options: { ...state.options } } : {}),
    };
  }

  load(data) {
    if (!data || typeof data !== "object" || !Array.isArray(data.objects)) {
      throw new Error("文件格式无效");
    }
    if (data.version !== undefined && data.version !== SCENE_VERSION) {
      throw new Error(`不支持的工程版本：${data.version}`);
    }
    this.clear();
    this.counters = { ...(data.counters || {}) };
    for (const object of data.objects) {
      if (
        !object ||
        typeof object !== "object" ||
        typeof object.id !== "string" ||
        !object.id.trim() ||
        typeof object.type !== "string"
      ) {
        continue;
      }
      this.add(deserializeObject(object), false);
    }
    this.recompute();
  }
}

function serializeObject(object) {
  const arrayOf = (value) =>
    Array.isArray(value)
      ? value.filter((item) => typeof item === "string")
      : [];
  const pointIds = arrayOf(object.pointIds);
  const objectIds = arrayOf(object.objectIds);
  const refs = arrayOf(object.refs);
  const planeIds = arrayOf(object.planeIds);
  const lineIds = arrayOf(object.lineIds);
  const common = {
    id: object.id,
    type: object.type,
    subtype: object.subtype,
    label: object.label,
    color: object.color,
    visible: object.visible,
    locked: object.locked,
    style: { ...(object.style || {}) },
  };
  switch (object.type) {
    case "point":
      if (object.subtype === "free") {
        return { ...common, x: object.x, y: object.y, z: object.z };
      }
      if (object.subtype === "on-object") {
        return {
          ...common,
          parentId: object.parentId,
          param: object.param,
          u: object.u,
          v: object.v,
          dir: object.dir ? { ...object.dir } : undefined,
        };
      }
      if (object.subtype === "midpoint") {
        return { ...common, pointIds: [...pointIds] };
      }
      if (object.subtype === "intersection") {
        return {
          ...common,
          objectIds: [...objectIds],
          branch: object.branch,
        };
      }
      if (object.subtype === "foot") {
        return {
          ...common,
          pointId: object.pointId,
          targetId: object.targetId,
        };
      }
      if (object.subtype === "center") {
        return {
          ...common,
          pointIds: [...pointIds],
          centerType: object.centerType,
        };
      }
      if (object.subtype === "closest") {
        return {
          ...common,
          lineIds: [...lineIds],
          branch: object.branch,
        };
      }
      if (object.subtype === "transformed") {
        return {
          ...common,
          sourceId: object.sourceId,
          transform: cloneTransform(object.transform),
        };
      }
      return common;
    case "segment":
    case "line":
    case "ray":
      if (object.subtype === "transformed") {
        return {
          ...common,
          sourceId: object.sourceId,
          transform: cloneTransform(object.transform),
        };
      }
      if (object.subtype === "plane-plane") {
        return { ...common, planeIds: [...planeIds] };
      }
      if (object.subtype === "parallel") {
        return {
          ...common,
          lineId: object.lineId,
          pointId: object.pointId,
        };
      }
      if (object.subtype === "normal-plane") {
        return {
          ...common,
          planeId: object.planeId,
          pointId: object.pointId,
        };
      }
      return {
        ...common,
        subtype: "two-points",
        pointIds: [...(object.pointIds || [])],
      };
    case "plane":
      if (object.subtype === "transformed") {
        return {
          ...common,
          sourceId: object.sourceId,
          transform: cloneTransform(object.transform),
        };
      }
      if (object.subtype === "parallel") {
        return {
          ...common,
          planeId: object.planeId,
          pointId: object.pointId,
        };
      }
      if (object.subtype === "perpendicular-line") {
        return {
          ...common,
          lineId: object.lineId,
          pointId: object.pointId,
        };
      }
      return {
        ...common,
        subtype: "three-points",
        pointIds: [...(object.pointIds || [])],
      };
    case "sphere":
      if (object.subtype === "transformed") {
        return {
          ...common,
          sourceId: object.sourceId,
          transform: cloneTransform(object.transform),
        };
      }
      if (object.subtype === "fixed-radius") {
        return {
          ...common,
          centerId: object.centerId,
          fixedRadius: object.fixedRadius,
        };
      }
      return {
        ...common,
        subtype: "center-point",
        centerId: object.centerId,
        radiusPointId: object.radiusPointId,
      };
    case "circle":
      if (object.subtype === "transformed") {
        return {
          ...common,
          sourceId: object.sourceId,
          transform: cloneTransform(object.transform),
        };
      }
      if (object.subtype === "plane-sphere") {
        return {
          ...common,
          planeId: object.planeId,
          sphereId: object.sphereId,
        };
      }
      return {
        ...common,
        subtype: "three-points",
        pointIds: [...(object.pointIds || [])],
      };
    case "polyhedron":
      if (object.subtype === "transformed") {
        return {
          ...common,
          sourceId: object.sourceId,
          transform: cloneTransform(object.transform),
        };
      }
      if (object.subtype === "regular") {
        return {
          ...common,
          shape: object.shape,
          centerId: object.centerId,
          scalePointId: object.scalePointId,
        };
      }
      if (object.subtype === "prism") {
        return {
          ...common,
          centerId: object.centerId,
          radiusPointId: object.radiusPointId,
          sides: object.sides,
          height: object.height,
        };
      }
      if (object.subtype === "pyramid") {
        return {
          ...common,
          centerId: object.centerId,
          radiusPointId: object.radiusPointId,
          apexId: object.apexId,
          sides: object.sides,
        };
      }
      return common;
    case "section":
      return {
        ...common,
        planeId: object.planeId,
        polyhedronId: object.polyhedronId,
      };
    case "measurement":
      return {
        ...common,
        kind: object.kind,
        refs: [...(object.refs || [])],
        precision: object.precision,
      };
    default:
      return common;
  }
}

function deserializeObject(object) {
  const result = {
    ...object,
    style: { ...(object.style || {}) },
    transform: object.transform
      ? cloneTransform(object.transform)
      : undefined,
  };
  for (const key of [
    "pointIds",
    "objectIds",
    "planeIds",
    "lineIds",
    "refs",
  ]) {
    result[key] = Array.isArray(object[key])
      ? object[key].filter((value) => typeof value === "string")
      : [];
  }
  if (object.dir && typeof object.dir === "object") {
    result.dir = { ...object.dir };
  }
  if (object.type === "measurement") {
    result.kind = typeof object.kind === "string" ? object.kind : "distance";
  }
  for (const key of ["x", "y", "z", "param", "u", "v", "height", "sides"]) {
    if (key in object && object[key] !== undefined && object[key] !== null) {
      result[key] = Number(object[key]);
    }
  }
  return result;
}

export function transformLabel(transform) {
  return transformModeLabel(transform);
}
