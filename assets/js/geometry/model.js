import {
  EPS,
  angleInfo,
  clamp,
  circumcircle,
  dist,
  formatAngle,
  formatNumber,
  intersectShapes,
  invertPoint,
  lerp,
  midpoint,
  normalize,
  perp,
  polygonArea,
  polygonCentroid,
  projectPointOnLine,
  reflectPoint,
  regularVertex,
  rotatePoint,
  similarityPoint,
  sub,
  tangentPoints,
  transformKeepsCircles,
  transformModeLabel,
  transformScale,
  triangleCenter,
  homothetyPoint,
  shearPoint,
} from "./geometry.js";

export const SCENE_VERSION = 1;

const TYPE_PREFIX = {
  point: "p",
  segment: "s",
  line: "l",
  ray: "r",
  circle: "c",
  polygon: "g",
  angle: "a",
  measurement: "m",
};

const TYPE_COLORS = {
  point: "#2563eb",
  segment: "#0f766e",
  line: "#7c3aed",
  ray: "#0891b2",
  circle: "#d97706",
  polygon: "#e11d48",
  angle: "#7c3aed",
  measurement: "#64748b",
};

const DEFAULT_STYLE = {
  width: 2,
  dash: "solid",
  fillOpacity: 0.12,
  pointSize: 5,
  showLabel: true,
};

const POINT_SUBTYPE_LABELS = {
  free: "自由点",
  "on-object": "依附点",
  midpoint: "中点",
  intersection: "交点",
  foot: "垂足",
  center: "三角形中心",
  "regular-vertex": "正多边形顶点",
  tangent: "切点",
  transformed: "变换点",
};

const CENTER_LABELS = {
  centroid: "重心",
  circumcenter: "外心",
  incenter: "内心",
  orthocenter: "垂心",
  excenter: "旁心",
};

const LINE_SUBTYPE_LABELS = {
  "two-points": "两点确定",
  perpendicular: "垂线",
  parallel: "平行线",
  bisector: "角平分线",
  tangent: "切线",
  transformed: "变换线",
};

const MEASUREMENT_LABELS = {
  distance: "距离",
  length: "长度",
  angle: "角度",
  area: "面积",
  radius: "半径",
  ratio: "比值",
};

function cloneTransform(transform) {
  if (!transform) return null;
  return {
    ...transform,
    pointIds: Array.isArray(transform.pointIds)
      ? [...transform.pointIds]
      : undefined,
  };
}

function pointLabelSequence(index) {
  const letter = String.fromCharCode(65 + (index % 26));
  const round = Math.floor(index / 26);
  return `${letter}${round > 0 ? round : ""}`;
}

export function shapeOf(object) {
  if (!object?.valid) return null;
  if (["segment", "line", "ray"].includes(object.type)) {
    return { kind: object.type, a: object.a, b: object.b };
  }
  if (object.type === "circle") {
    return {
      kind: "circle",
      center: object.center,
      radius: object.radius,
    };
  }
  return null;
}

export function applyTransformToPoint(scene, point, transform) {
  if (!point || !transform) return null;

  switch (transform.type) {
    case "translate": {
      let delta = { x: 0, y: 0 };
      if (
        Array.isArray(transform.pointIds) &&
        transform.pointIds.length === 2
      ) {
        const from = scene.get(transform.pointIds[0]);
        const to = scene.get(transform.pointIds[1]);
        if (!from?.valid || !to?.valid) return null;
        delta = sub(to, from);
      } else {
        delta = {
          x: Number(transform.dx) || 0,
          y: Number(transform.dy) || 0,
        };
      }
      return { x: point.x + delta.x, y: point.y + delta.y };
    }
    case "rotate": {
      const center = scene.get(transform.centerId);
      if (!center?.valid) return null;
      return rotatePoint(point, center, transform.angle);
    }
    case "reflect": {
      const axis = scene.get(transform.axisId);
      if (!axis?.valid) return null;
      return reflectPoint(point, axis.a, axis.b);
    }
    case "homothety": {
      const center = scene.get(transform.centerId);
      if (!center?.valid) return null;
      return homothetyPoint(point, center, transform.ratio);
    }
    case "similarity": {
      const center = scene.get(transform.centerId);
      if (!center?.valid) return null;
      return similarityPoint(
        point,
        center,
        transform.ratio,
        transform.angle,
      );
    }
    case "shear": {
      const axis = scene.get(transform.axisId);
      if (!axis?.valid) return null;
      return shearPoint(point, axis.a, axis.b, transform.factor);
    }
    case "inversion": {
      const circle = scene.get(transform.circleId);
      if (!circle?.valid) return null;
      return invertPoint(point, circle.center, circle.radius);
    }
    default:
      return null;
  }
}

export function transformReferenceIds(transform) {
  if (!transform) return [];
  switch (transform.type) {
    case "translate":
      return Array.isArray(transform.pointIds)
        ? [...transform.pointIds]
        : [];
    case "rotate":
    case "homothety":
    case "similarity":
      return transform.centerId ? [transform.centerId] : [];
    case "reflect":
    case "shear":
      return transform.axisId ? [transform.axisId] : [];
    case "inversion":
      return transform.circleId ? [transform.circleId] : [];
    default:
      return [];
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
          return [object.pointId, object.lineId].filter(Boolean);
        case "regular-vertex":
          return [object.centerId, object.startId].filter(Boolean);
        case "tangent":
          return [object.circleId, object.pointId].filter(Boolean);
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
      if (object.subtype === "perpendicular" || object.subtype === "parallel") {
        return [object.lineId, object.pointId].filter(Boolean);
      }
      if (object.subtype === "bisector") {
        return [object.angleId].filter(Boolean);
      }
      if (object.subtype === "tangent") {
        return [object.circleId, object.pointId].filter(Boolean);
      }
      return object.pointIds || [];
    case "circle":
      if (object.subtype === "transformed") {
        return [
          object.sourceId,
          ...transformReferenceIds(object.transform),
        ].filter(Boolean);
      }
      if (object.subtype === "three-points") {
        return object.pointIds || [];
      }
      return [object.centerId, object.radiusPointId].filter(Boolean);
    case "polygon":
      if (object.subtype === "transformed") {
        return [
          object.sourceId,
          ...transformReferenceIds(object.transform),
        ].filter(Boolean);
      }
      return object.pointIds || [];
    case "angle":
      if (object.subtype === "transformed") {
        return [
          object.sourceId,
          ...transformReferenceIds(object.transform),
        ].filter(Boolean);
      }
      return object.pointIds || [];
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
      return object.pointIds?.map(labelOf).join("") || "s";
    case "line":
      if (object.pointIds?.length === 2) {
        return object.pointIds.map(labelOf).join("");
      }
      if (object.subtype === "transformed" && object.sourceId) {
        return `${labelOf(object.sourceId)}'`;
      }
      return "l";
    case "ray":
      if (object.pointIds?.length === 2) {
        return `→${object.pointIds.map(labelOf).join("")}`;
      }
      if (object.subtype === "transformed" && object.sourceId) {
        return `${labelOf(object.sourceId)}'`;
      }
      return "r";
    case "circle":
      if (object.subtype === "three-points") {
        return `⊙(${object.pointIds.map(labelOf).join("")})`;
      }
      if (object.centerId) return `⊙${labelOf(object.centerId)}`;
      if (object.subtype === "transformed" && object.sourceId) {
        return `${labelOf(object.sourceId)}'`;
      }
      return "c";
    case "polygon":
      if (object.subtype === "transformed" && object.sourceId) {
        return `${labelOf(object.sourceId)}'`;
      }
      if (object.pointIds?.length) {
        const text = object.pointIds.map(labelOf).join("");
        return text.length <= 8 ? `多边形 ${text}` : "多边形";
      }
      return "g";
    case "angle":
      if (object.pointIds?.length === 3) {
        return `∠${object.pointIds.map(labelOf).join("")}`;
      }
      if (object.subtype === "transformed" && object.sourceId) {
        return `${labelOf(object.sourceId)}'`;
      }
      return "∠";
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
    case "length": {
      if (refs.length === 0) return object.kind === "length" ? "长度" : "距离";
      if (refs.length === 1) return labelOf(refs[0]);
      return refs.map(labelOf).join("");
    }
    case "angle":
      if (refs.length === 0) return "角度";
      if (refs.length === 1) return labelOf(refs[0]);
      return `∠${refs.map(labelOf).join("")}`;
    case "area":
      return refs[0] ? `${labelOf(refs[0])} 面积` : "面积";
    case "radius":
      return refs[0] ? `${labelOf(refs[0])} 半径` : "半径";
    case "ratio":
      return refs.length ? refs.map(labelOf).join(" / ") : "比值";
    default:
      return "度量";
  }
}

export function measurementText(object) {
  if (!object?.valid) return "—";
  if (object.kind === "angle") {
    return formatAngle(object.value, object.precision ?? 1);
  }
  return formatNumber(object.value, object.precision ?? 2);
}

export function measurementDisplay(scene, object) {
  return `${measurementLabel(scene, object)} = ${measurementText(object)}`;
}

export function objectTypeLabel(object) {
  switch (object.type) {
    case "point":
      if (object.subtype === "center") {
        return CENTER_LABELS[object.centerType] || "三角形中心";
      }
      return POINT_SUBTYPE_LABELS[object.subtype] || "点";
    case "segment":
      return object.subtype === "transformed"
        ? "变换线段"
        : object.subtype === "perpendicular" || object.subtype === "parallel"
          ? LINE_SUBTYPE_LABELS[object.subtype]
          : "线段";
    case "line":
      if (object.subtype === "transformed") return "变换直线";
      if (object.subtype === "two-points") return "直线";
      return LINE_SUBTYPE_LABELS[object.subtype] || "直线";
    case "ray":
      if (object.subtype === "transformed") return "变换射线";
      if (object.subtype === "two-points") return "射线";
      return LINE_SUBTYPE_LABELS[object.subtype] || "射线";
    case "circle":
      if (object.subtype === "three-points") return "三点圆";
      if (object.subtype === "transformed") return "变换圆";
      if (object.subtype === "fixed-radius") return "定长圆";
      return "圆";
    case "polygon":
      return object.subtype === "transformed" ? "变换多边形" : "多边形";
    case "angle":
      return object.subtype === "transformed" ? "变换角" : "角";
    case "measurement":
      return MEASUREMENT_LABELS[object.kind] || "度量";
    default:
      return object.type;
  }
}

export function objectDetail(object) {
  switch (object.type) {
    case "point":
      return object.valid ? "" : object.invalidReason || "无效";
    case "segment":
    case "line":
    case "ray":
      if (object.subtype === "transformed") {
        return `${transformModeLabel(object.transform)}`;
      }
      return LINE_SUBTYPE_LABELS[object.subtype] || "";
    case "circle":
      return object.valid
        ? `r = ${formatNumber(object.radius, 2)}`
        : object.invalidReason || "";
    case "measurement":
      return measurementText(object);
    case "polygon":
      return object.valid ? `${object.vertices.length} 个顶点` : "";
    case "angle":
      return object.valid ? formatAngle(object.angle) : "";
    default:
      return "";
  }
}

export class Scene {
  constructor() {
    this.objects = [];
    this.byId = new Map();
    this.constraints = [];
    this.counters = {};
    this.constraintCounter = 0;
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

  getConstraint(id) {
    return this.constraints.find((constraint) => constraint.id === id) || null;
  }

  add(object, recompute = true) {
    const item = { ...object };
    item.type = item.type || "point";
    item.id = item.id || this.nextId(item.type);
    if (this.byId.has(item.id)) {
      throw new Error(`对象 id 重复：${item.id}`);
    }

    const idMatch = String(item.id).match(/^([a-z])(\d+)$/);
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
    item.style = {
      ...DEFAULT_STYLE,
      ...(item.style || {}),
    };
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

  addConstraint({ type, refs, value }, recompute = true) {
    this.constraintCounter += 1;
    const constraint = {
      id: `k${this.constraintCounter}`,
      type,
      refs: [...refs],
      value,
    };
    this.constraints.push(constraint);
    if (recompute) this.recompute();
    return constraint;
  }

  removeConstraint(id) {
    this.constraints = this.constraints.filter(
      (constraint) => constraint.id !== id,
    );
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

    this.constraints = this.constraints.filter(
      (constraint) =>
        !constraint.refs.some((id) => removeSet.has(id)),
    );

    this.recompute();
    return [...removeSet];
  }

  clear() {
    this.objects = [];
    this.byId.clear();
    this.constraints = [];
    this.counters = {};
    this.constraintCounter = 0;
  }

  topologicalOrder() {
    const order = [];
    const state = new Map();

    const visit = (object) => {
      const current = state.get(object.id) || 0;
      if (current === 2) return;
      if (current === 1) {
        throw new Error("对象依赖存在循环");
      }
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
      const dependencies = depsOf(object);
      const invalidDependency = dependencies.some((id) => {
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
      case "circle":
        this.computeCircle(object);
        break;
      case "polygon":
        this.computePolygon(object);
        break;
      case "angle":
        this.computeAngle(object);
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
        object.valid = Number.isFinite(object.x) && Number.isFinite(object.y);
        if (!object.valid) object.invalidReason = "坐标无效";
        return;

      case "on-object": {
        const parent = this.get(object.parentId);
        if (!parent?.valid) break;
        const parameter = Number(object.param);
        if (!Number.isFinite(parameter)) break;

        if (["segment", "line", "ray"].includes(parent.type)) {
          let t = parameter;
          if (parent.type === "segment") t = clamp(t, 0, 1);
          else if (parent.type === "ray") t = Math.max(0, t);
          const point = lerp(parent.a, parent.b, t);
          object.x = point.x;
          object.y = point.y;
          object.valid = true;
          return;
        }

        if (parent.type === "circle") {
          object.x = parent.center.x + Math.cos(parameter) * parent.radius;
          object.y = parent.center.y + Math.sin(parameter) * parent.radius;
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
        object.valid = true;
        return;
      }

      case "intersection": {
        const shapeA = shapeOf(this.get(object.objectIds?.[0]));
        const shapeB = shapeOf(this.get(object.objectIds?.[1]));
        if (!shapeA || !shapeB) break;
        const points = intersectShapes(shapeA, shapeB);
        const branch = Number(object.branch) || 0;
        const point = points[branch];
        if (!point) break;
        object.x = point.x;
        object.y = point.y;
        object.valid = true;
        return;
      }

      case "foot": {
        const point = this.get(object.pointId);
        const line = this.get(object.lineId);
        if (!point?.valid || !line?.valid) break;
        const projection = projectPointOnLine(point, line.a, line.b);
        if (!projection) break;
        object.x = projection.point.x;
        object.y = projection.point.y;
        object.valid = true;
        return;
      }

      case "center": {
        const a = this.get(object.pointIds?.[0]);
        const b = this.get(object.pointIds?.[1]);
        const c = this.get(object.pointIds?.[2]);
        if (!a?.valid || !b?.valid || !c?.valid) break;
        const point = triangleCenter(
          a,
          b,
          c,
          object.centerType,
          object.excenterIndex ?? 0,
        );
        if (!point) break;
        object.x = point.x;
        object.y = point.y;
        object.valid = true;
        return;
      }

      case "regular-vertex": {
        const center = this.get(object.centerId);
        const start = this.get(object.startId);
        if (!center?.valid || !start?.valid) break;
        const point = regularVertex(
          center,
          start,
          Number(object.index) || 0,
          Number(object.count) || 3,
        );
        if (!point) break;
        object.x = point.x;
        object.y = point.y;
        object.valid = true;
        return;
      }

      case "tangent": {
        const circle = this.get(object.circleId);
        const external = this.get(object.pointId);
        if (!circle?.valid || !external?.valid) break;
        const points = tangentPoints(
          circle.center,
          circle.radius,
          external,
        );
        const point = points[Number(object.branch) || 0];
        if (!point) break;
        object.x = point.x;
        object.y = point.y;
        object.valid = true;
        return;
      }

      case "transformed": {
        const source = this.get(object.sourceId);
        if (!source?.valid || source.type !== "point") break;
        const point = applyTransformToPoint(
          this,
          { x: source.x, y: source.y },
          object.transform,
        );
        if (!point) break;
        object.x = point.x;
        object.y = point.y;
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
      object.a = { x: a.x, y: a.y };
      object.b = { x: b.x, y: b.y };
      object.valid = dist(object.a, object.b) > EPS;
      if (!object.valid) object.invalidReason = "长度为零";
      return;
    }

    if (subtype === "perpendicular" || subtype === "parallel") {
      const base = this.get(object.lineId);
      const through = this.get(object.pointId);
      if (!base?.valid || !through?.valid) {
        object.valid = false;
        object.invalidReason = "依赖对象无效";
        return;
      }
      let direction = normalize(sub(base.b, base.a));
      if (!direction) {
        object.valid = false;
        object.invalidReason = "基准线退化";
        return;
      }
      if (subtype === "perpendicular") direction = perp(direction);
      object.a = { x: through.x, y: through.y };
      object.b = {
        x: through.x + direction.x,
        y: through.y + direction.y,
      };
      object.valid = true;
      return;
    }

    if (subtype === "bisector") {
      const angle = this.get(object.angleId);
      if (!angle?.valid) {
        object.valid = false;
        object.invalidReason = "角无效";
        return;
      }
      const unit1 = normalize(sub(angle.arm1, angle.vertex));
      const unit2 = normalize(sub(angle.arm2, angle.vertex));
      if (!unit1 || !unit2) {
        object.valid = false;
        object.invalidReason = "角平分线退化";
        return;
      }
      // 平角时 direction 为零向量，改取垂直于始边的方向。
      const direction =
        normalize({ x: unit1.x + unit2.x, y: unit1.y + unit2.y }) ||
        perp(unit1);
      object.a = { ...angle.vertex };
      object.b = {
        x: angle.vertex.x + direction.x,
        y: angle.vertex.y + direction.y,
      };
      object.valid = true;
      return;
    }

    if (subtype === "tangent") {
      const circle = this.get(object.circleId);
      const external = this.get(object.pointId);
      if (!circle?.valid || !external?.valid) {
        object.valid = false;
        object.invalidReason = "依赖对象无效";
        return;
      }
      const points = tangentPoints(
        circle.center,
        circle.radius,
        external,
      );
      const tangent = points[Number(object.branch) || 0];
      if (!tangent) {
        object.valid = false;
        object.invalidReason = "不存在切线";
        return;
      }
      const radiusDirection = normalize(sub(tangent, circle.center));
      if (!radiusDirection) {
        object.valid = false;
        object.invalidReason = "切点退化";
        return;
      }
      const direction = perp(radiusDirection);
      object.a = { x: tangent.x, y: tangent.y };
      object.b = {
        x: tangent.x + direction.x,
        y: tangent.y + direction.y,
      };
      object.valid = true;
      return;
    }

    if (subtype === "transformed") {
      const source = this.get(object.sourceId);
      const sourceShape = source ? shapeOf(source) : null;
      if (!sourceShape || !["segment", "line", "ray"].includes(source.type)) {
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
    object.invalidReason = "未知构造";
  }

  computeCircle(object) {
    const subtype = object.subtype || "center-point";

    if (subtype === "center-point") {
      const center = this.get(object.centerId);
      const radiusPoint = this.get(object.radiusPointId);
      if (!center?.valid || !radiusPoint?.valid) {
        object.valid = false;
        object.invalidReason = "圆心或圆上点无效";
        return;
      }
      const radius = dist(center, radiusPoint);
      object.center = { x: center.x, y: center.y };
      object.radius = radius;
      object.valid = radius > EPS;
      if (!object.valid) object.invalidReason = "半径为零";
      return;
    }

    if (subtype === "fixed-radius") {
      const center = this.get(object.centerId);
      const radius = Number(object.fixedRadius);
      if (!center?.valid || !(radius > EPS)) {
        object.valid = false;
        object.invalidReason = "圆心或半径无效";
        return;
      }
      object.center = { x: center.x, y: center.y };
      object.radius = radius;
      object.valid = true;
      return;
    }

    if (subtype === "three-points") {
      const points = (object.pointIds || []).map((id) => this.get(id));
      if (points.length !== 3 || points.some((point) => !point?.valid)) {
        object.valid = false;
        object.invalidReason = "三点无效";
        return;
      }
      const circle = circumcircle(points[0], points[1], points[2]);
      if (!circle) {
        object.valid = false;
        object.invalidReason = "三点共线，无法确定圆";
        return;
      }
      object.center = circle.center;
      object.radius = circle.radius;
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
      if (!transformKeepsCircles(object.transform)) {
        object.valid = false;
        object.invalidReason = "该变换不能保持圆";
        return;
      }
      const center = applyTransformToPoint(
        this,
        source.center,
        object.transform,
      );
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
    object.invalidReason = "未知圆构造";
  }

  computePolygon(object) {
    let vertices;

    if (object.subtype === "transformed") {
      const source = this.get(object.sourceId);
      if (!source?.valid || source.type !== "polygon") {
        object.valid = false;
        object.invalidReason = "源多边形无效";
        return;
      }
      vertices = source.vertices.map((point) =>
        applyTransformToPoint(this, point, object.transform),
      );
    } else {
      const points = (object.pointIds || []).map((id) => this.get(id));
      if (points.some((point) => !point?.valid)) {
        object.valid = false;
        object.invalidReason = "顶点无效";
        return;
      }
      vertices = points.map((point) => ({ x: point.x, y: point.y }));
    }

    if (!vertices || vertices.length < 3 || vertices.some((point) => !point)) {
      object.valid = false;
      object.invalidReason = "顶点不足";
      return;
    }

    object.vertices = vertices;
    object.area = Math.abs(polygonArea(vertices));
    object.centroid = polygonCentroid(vertices);
    if (object.subtype === "transformed" && !(object.area > 0)) {
      object.valid = false;
      object.invalidReason = "变换退化";
      return;
    }
    object.valid = true;
  }

  computeAngle(object) {
    let arm1;
    let vertex;
    let arm2;

    if (object.subtype === "transformed") {
      const source = this.get(object.sourceId);
      if (!source?.valid || source.type !== "angle") {
        object.valid = false;
        object.invalidReason = "源角无效";
        return;
      }
      arm1 = applyTransformToPoint(this, source.arm1, object.transform);
      vertex = applyTransformToPoint(this, source.vertex, object.transform);
      arm2 = applyTransformToPoint(this, source.arm2, object.transform);
    } else {
      const points = (object.pointIds || []).map((id) => this.get(id));
      if (points.length !== 3 || points.some((point) => !point?.valid)) {
        object.valid = false;
        object.invalidReason = "角的三点无效";
        return;
      }
      [arm1, vertex, arm2] = points.map((point) => ({
        x: point.x,
        y: point.y,
      }));
    }

    if (!arm1 || !vertex || !arm2) {
      object.valid = false;
      object.invalidReason = "角退化";
      return;
    }

    const info = angleInfo(arm1, vertex, arm2);
    if (!info) {
      object.valid = false;
      object.invalidReason = "角退化";
      return;
    }

    object.arm1 = arm1;
    object.vertex = vertex;
    object.arm2 = arm2;
    object.angle = info.angle;
    object.start = info.start;
    object.sweep = info.sweep;
    object.valid = true;
  }

  computeMeasurement(object) {
    const refs = (object.refs || []).map((id) => this.get(id));
    let value = null;
    let anchor = null;

    if (object.kind === "distance") {
      if (refs.length === 2 && refs.every((item) => item?.valid && item.type === "point")) {
        value = dist(refs[0], refs[1]);
        anchor = midpoint(refs[0], refs[1]);
      }
    } else if (object.kind === "length") {
      const segment = refs[0];
      if (
        segment?.valid &&
        ["segment", "line", "ray"].includes(segment.type)
      ) {
        value = dist(segment.a, segment.b);
        anchor = midpoint(segment.a, segment.b);
      }
    } else if (object.kind === "angle") {
      if (refs.length === 1 && refs[0]?.valid && refs[0].type === "angle") {
        value = refs[0].angle;
        anchor = refs[0].vertex;
      } else if (
        refs.length === 3 &&
        refs.every((item) => item?.valid && item.type === "point")
      ) {
        const info = angleInfo(refs[0], refs[1], refs[2]);
        if (info) {
          value = info.angle;
          anchor = { x: refs[1].x, y: refs[1].y };
        }
      }
    } else if (object.kind === "area") {
      const target = refs[0];
      if (target?.valid && target.type === "polygon") {
        value = target.area;
        anchor = target.centroid;
      } else if (target?.valid && target.type === "circle") {
        value = Math.PI * target.radius * target.radius;
        anchor = target.center;
      }
    } else if (object.kind === "radius") {
      const target = refs[0];
      if (target?.valid && target.type === "circle") {
        value = target.radius;
        anchor = target.center;
      }
    } else if (object.kind === "ratio") {
      const a = refs[0];
      const b = refs[1];
      if (
        a?.valid &&
        b?.valid &&
        ["segment", "line", "ray"].includes(a.type) &&
        ["segment", "line", "ray"].includes(b.type)
      ) {
        const lengthB = dist(b.a, b.b);
        if (lengthB > EPS) {
          value = dist(a.a, a.b) / lengthB;
          anchor = midpoint(a.a, a.b);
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
      constraintCounter: this.constraintCounter,
      objects: this.objects.map(serializeObject),
      constraints: this.constraints.map((constraint) => ({
        id: constraint.id,
        type: constraint.type,
        refs: [...constraint.refs],
        value: constraint.value,
      })),
      ...(state.view ? { view: { ...state.view } } : {}),
      ...(state.settings ? { settings: { ...state.settings } } : {}),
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
    this.constraintCounter = Number(data.constraintCounter) || 0;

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

    const constraints = Array.isArray(data.constraints) ? data.constraints : [];
    for (const constraint of constraints) {
      if (
        !constraint ||
        typeof constraint !== "object" ||
        typeof constraint.type !== "string" ||
        !Array.isArray(constraint.refs)
      ) {
        continue;
      }
      if (!["fixed-length", "equal-length", "parallel", "perpendicular"].includes(constraint.type)) {
        continue;
      }
      const refs = constraint.refs.filter((id) => typeof id === "string");
      if (refs.length === 0) continue;
      let value = constraint.value;
      if (constraint.type === "fixed-length") {
        value = Number(value);
        if (!Number.isFinite(value) || value <= 0) continue;
      } else {
        value = undefined;
      }
      this.constraints.push({
        id: constraint.id || `k${++this.constraintCounter}`,
        type: constraint.type,
        refs,
        value,
      });
      const numeric = Number(constraint.id?.replace(/^k/, ""));
      if (Number.isFinite(numeric)) {
        this.constraintCounter = Math.max(
          this.constraintCounter,
          numeric,
        );
      }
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
        return { ...common, x: object.x, y: object.y };
      }
      if (object.subtype === "on-object") {
        return { ...common, parentId: object.parentId, param: object.param };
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
          lineId: object.lineId,
        };
      }
      if (object.subtype === "center") {
        return {
          ...common,
          pointIds: [...pointIds],
          centerType: object.centerType,
          ...(object.centerType === "excenter"
            ? { excenterIndex: object.excenterIndex ?? 0 }
            : {}),
        };
      }
      if (object.subtype === "regular-vertex") {
        return {
          ...common,
          centerId: object.centerId,
          startId: object.startId,
          index: object.index,
          count: object.count,
        };
      }
      if (object.subtype === "tangent") {
        return {
          ...common,
          circleId: object.circleId,
          pointId: object.pointId,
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
      if (object.subtype === "perpendicular" || object.subtype === "parallel") {
        return {
          ...common,
          lineId: object.lineId,
          pointId: object.pointId,
        };
      }
      if (object.subtype === "bisector") {
        return { ...common, angleId: object.angleId };
      }
      if (object.subtype === "tangent") {
        return {
          ...common,
          circleId: object.circleId,
          pointId: object.pointId,
          branch: object.branch,
        };
      }
      return {
        ...common,
        subtype: "two-points",
        pointIds: [...(object.pointIds || [])],
      };

    case "circle":
      if (object.subtype === "transformed") {
        return {
          ...common,
          sourceId: object.sourceId,
          transform: cloneTransform(object.transform),
        };
      }
      if (object.subtype === "three-points") {
        return { ...common, pointIds: [...pointIds] };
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

    case "polygon":
      if (object.subtype === "transformed") {
        return {
          ...common,
          sourceId: object.sourceId,
          transform: cloneTransform(object.transform),
        };
      }
      return {
        ...common,
        subtype: "points",
        pointIds: [...(object.pointIds || [])],
      };

    case "angle":
      if (object.subtype === "transformed") {
        return {
          ...common,
          sourceId: object.sourceId,
          transform: cloneTransform(object.transform),
        };
      }
      return {
        ...common,
        subtype: "points",
        pointIds: [...(object.pointIds || [])],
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
  for (const key of ["pointIds", "objectIds", "refs"]) {
    result[key] = Array.isArray(object[key])
      ? object[key].filter((value) => typeof value === "string")
      : [];
  }
  if (object.type === "measurement") {
    result.kind = typeof object.kind === "string" ? object.kind : "distance";
  }
  if (object.type === "circle" && object.subtype === "fixed-radius") {
    result.fixedRadius = Number(object.fixedRadius);
  }
  if (object.type === "point" && object.subtype === "on-object") {
    result.param = Number(object.param);
  }
  return result;
}

export function defaultObjectColor(type) {
  return TYPE_COLORS[type] || "#2563eb";
}

export function pointCoords(point) {
  return point?.valid ? { x: point.x, y: point.y } : null;
}

export function angleLabel(object) {
  return object?.valid ? formatAngle(object.angle) : "";
}
