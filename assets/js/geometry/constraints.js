import {
  EPS,
  cross,
  dist,
  dot,
  len,
  normalize,
  perp,
  sub,
} from "./geometry.js";

const SOLVER_ITERATIONS = 14;
const SOLVER_TOLERANCE = 2e-3;

export const CONSTRAINT_TYPES = new Set([
  "fixed-length",
  "equal-length",
  "parallel",
  "perpendicular",
]);

export function constraintLabel(constraint, scene, labelOf) {
  const label = (id) => {
    const object = scene.get(id);
    if (!object) return "?";
    return labelOf ? labelOf(object) : object.label || object.id;
  };

  switch (constraint.type) {
    case "fixed-length":
      return `定长 ${constraint.refs.map(label).join("–")}`;
    case "equal-length":
      return `等长 ${constraint.refs.map(label).join(" = ")}`;
    case "parallel":
      return `平行 ${constraint.refs.map(label).join(" ∥ ")}`;
    case "perpendicular":
      return `垂直 ${constraint.refs.map(label).join(" ⟂ ")}`;
    default:
      return constraint.type;
  }
}

export function isMovablePoint(point) {
  return Boolean(
    point &&
      point.type === "point" &&
      point.subtype === "free" &&
      !point.locked,
  );
}

function pointsOfLineObject(scene, objectId) {
  const object = scene.get(objectId);
  if (
    !object ||
    !["segment", "line", "ray"].includes(object.type) ||
    !Array.isArray(object.pointIds) ||
    object.pointIds.length !== 2
  ) {
    return null;
  }
  const a = scene.get(object.pointIds[0]);
  const b = scene.get(object.pointIds[1]);
  if (!a || !b || !a.valid || !b.valid) return null;
  return [a, b];
}

function pointsOfConstraint(scene, constraint) {
  if (constraint.type === "fixed-length") {
    if (constraint.refs.length === 1) {
      return pointsOfLineObject(scene, constraint.refs[0]);
    }
    if (constraint.refs.length === 2) {
      const a = scene.get(constraint.refs[0]);
      const b = scene.get(constraint.refs[1]);
      return a?.type === "point" && b?.type === "point" ? [a, b] : null;
    }
  }
  return null;
}

function directionOfLine(scene, objectId) {
  const object = scene.get(objectId);
  if (!object || !["segment", "line", "ray"].includes(object.type)) {
    return null;
  }
  if (!object.valid) return null;
  return normalize(sub(object.b, object.a));
}

function movePointToDistance(point, anchor, targetLength) {
  const offset = sub(point, anchor);
  const direction =
    len(offset) > EPS ? normalize(offset) : { x: 1, y: 0 };
  point.x = anchor.x + direction.x * targetLength;
  point.y = anchor.y + direction.y * targetLength;
}

function alignEndpointToDirection(
  moving,
  anchor,
  targetDirection,
  preserveLength = true,
) {
  if (!targetDirection) return false;
  const current = sub(moving, anchor);
  const currentLength = preserveLength
    ? len(current) > EPS
      ? len(current)
      : 1
    : 1;
  const currentDirection = normalize(current);
  let direction = targetDirection;
  if (currentDirection && dot(currentDirection, direction) < 0) {
    direction = { x: -direction.x, y: -direction.y };
  }
  moving.x = anchor.x + direction.x * currentLength;
  moving.y = anchor.y + direction.y * currentLength;
  return true;
}

/**
 * 拖动一个自由点时，用迭代投影维持约束。
 * 只调整“被拖动的自由点”，避免拖动一个对象时把无关对象一起带走。
 */
export function solveConstraints(scene, draggedPointId) {
  const dragged = scene.get(draggedPointId);
  if (!isMovablePoint(dragged) || scene.constraints.length === 0) {
    return { ok: true, error: 0 };
  }

  for (let iteration = 0; iteration < SOLVER_ITERATIONS; iteration += 1) {
    let changed = false;

    for (const constraint of scene.constraints) {
      if (constraint.type === "fixed-length") {
        const pair = pointsOfConstraint(scene, constraint);
        if (!pair) continue;
        const [a, b] = pair;
        if (dragged.id !== a.id && dragged.id !== b.id) continue;

        const moving = dragged.id === a.id ? a : b;
        const anchor = moving === a ? b : a;
        if (!isMovablePoint(moving) || moving.locked) continue;
        movePointToDistance(moving, anchor, constraint.value);
        changed = true;
        scene.recompute();
        continue;
      }

      if (constraint.type === "equal-length") {
        const [objectA, objectB] = constraint.refs.map((id) =>
          scene.get(id),
        );
        if (!objectA?.valid || !objectB?.valid) continue;

        for (const [source, target] of [
          [objectA, objectB],
          [objectB, objectA],
        ]) {
          const pair = pointsOfLineObject(scene, source.id);
          const targetPair = pointsOfLineObject(scene, target.id);
          if (!pair || !targetPair) continue;
          if (dragged.id !== pair[0].id && dragged.id !== pair[1].id) {
            continue;
          }
          if (!isMovablePoint(dragged)) continue;

          const anchor = dragged.id === pair[0].id ? pair[1] : pair[0];
          movePointToDistance(dragged, anchor, dist(...targetPair));
          changed = true;
          scene.recompute();
          break;
        }
        continue;
      }

      if (
        constraint.type === "parallel" ||
        constraint.type === "perpendicular"
      ) {
        const [objectA, objectB] = constraint.refs.map((id) =>
          scene.get(id),
        );
        if (!objectA?.valid || !objectB?.valid) continue;

        for (const [source, target] of [
          [objectA, objectB],
          [objectB, objectA],
        ]) {
          const pair = pointsOfLineObject(scene, source.id);
          if (!pair) continue;
          if (dragged.id !== pair[0].id && dragged.id !== pair[1].id) {
            continue;
          }
          if (!isMovablePoint(dragged)) continue;

          const anchor = dragged.id === pair[0].id ? pair[1] : pair[0];
          const targetDirection = directionOfLine(scene, target.id);
          if (!targetDirection) continue;

          let direction = targetDirection;
          if (constraint.type === "perpendicular") {
            direction = normalize(perp(direction));
          }
          if (!direction) continue;

          alignEndpointToDirection(dragged, anchor, direction);
          changed = true;
          scene.recompute();
          break;
        }
      }
    }

    if (!changed) break;
  }

  scene.recompute();
  const error = maxConstraintError(scene);
  return { ok: error <= SOLVER_TOLERANCE, error };
}

function normalizedDirectionOfLine(scene, objectId) {
  const object = scene.get(objectId);
  if (!object?.valid) return null;
  if (["segment", "line", "ray"].includes(object.type)) {
    return normalize(sub(object.b, object.a));
  }
  return null;
}

export function constraintError(scene, constraint) {
  if (constraint.type === "fixed-length") {
    const pair = pointsOfConstraint(scene, constraint);
    if (!pair) return Infinity;
    return Math.abs(dist(pair[0], pair[1]) - constraint.value);
  }

  if (constraint.type === "equal-length") {
    const [a, b] = constraint.refs.map((id) => scene.get(id));
    const pairA = a ? pointsOfLineObject(scene, a.id) : null;
    const pairB = b ? pointsOfLineObject(scene, b.id) : null;
    if (!pairA || !pairB) return Infinity;
    return Math.abs(
      dist(...pairA) - dist(...pairB),
    );
  }

  if (constraint.type === "parallel" || constraint.type === "perpendicular") {
    const [a, b] = constraint.refs.map((id) => scene.get(id));
    if (!a?.valid || !b?.valid) return Infinity;
    const directionA = normalizedDirectionOfLine(scene, a.id);
    const directionB = normalizedDirectionOfLine(scene, b.id);
    if (!directionA || !directionB) return Infinity;
    return constraint.type === "parallel"
      ? Math.abs(cross(directionA, directionB))
      : Math.abs(dot(directionA, directionB));
  }

  return Infinity;
}

export function maxConstraintError(scene) {
  let error = 0;
  for (const constraint of scene.constraints) {
    error = Math.max(error, constraintError(scene, constraint));
  }
  return error;
}

export function constraintTouches(constraint, objectId) {
  return constraint.refs.includes(objectId);
}

export function constraintsForObject(scene, objectId) {
  return scene.constraints.filter((constraint) =>
    constraintTouches(constraint, objectId),
  );
}

export function constraintTypeLabel(type) {
  return (
    {
      "fixed-length": "固定长度",
      "equal-length": "等长",
      parallel: "平行",
      perpendicular: "垂直",
    }[type] || type
  );
}
