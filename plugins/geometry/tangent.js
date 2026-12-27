import { tangentPoints } from "../../assets/js/geometry/geometry.js";

function createTangents(api, circle, point) {
  const tangentPointList = tangentPoints(
    circle.center,
    circle.radius,
    point,
  );
  if (tangentPointList.length === 0) {
    api.showToast("该点在圆内，不存在实切线。", "error");
    api.resetToolState();
    return;
  }

  const newObjects = [];
  tangentPointList.forEach((_, branch) => {
    newObjects.push({
      type: "point",
      subtype: "tangent",
      circleId: circle.id,
      pointId: point.id,
      branch,
    });
    newObjects.push({
      type: "line",
      subtype: "tangent",
      circleId: circle.id,
      pointId: point.id,
      branch,
    });
  });

  api.addObjects(newObjects, { select: true });
  api.resetToolState();
  api.updateToolHint();
  api.showToast(
    tangentPointList.length === 2
      ? "已创建两条切线。"
      : "点在圆上，已创建一条切线。",
  );
}

function tangentPair(circle, point) {
  return tangentPoints(circle.center, circle.radius, point);
}

function previewFor(api, pointer) {
  if (!pointer) return undefined;
  let circle = api
    .objectsFromPending()
    .find((object) => object?.type === "circle" && object.valid);
  let point = null;

  if (circle) {
    point =
      pointer.hit?.type === "point" && pointer.hit.valid
        ? pointer.hit
        : pointer.world;
  } else {
    const pendingPoint = api
      .pointsFromPending()
      .find((item) => item?.valid);
    if (
      pendingPoint &&
      pointer.hit?.type === "circle" &&
      pointer.hit.valid
    ) {
      circle = pointer.hit;
      point = pendingPoint;
    }
  }

  if (!circle || !point) return undefined;
  const tangentPointList = tangentPair(circle, point);
  const snap = pointer.snap?.type ? pointer.world : null;
  if (tangentPointList.length === 0) {
    return {
      snap,
      label: { text: "点在圆内，无法作切线" },
    };
  }
  return {
    points: tangentPointList,
    segments: tangentPointList.map((tangentPoint) => [
      tangentPoint,
      point,
    ]),
    snap,
    label: {
      text:
        tangentPointList.length === 2
          ? "点击创建两条切线"
          : "点击创建切线",
    },
  };
}

export default {
  id: "tangent",
  name: "切线",
  version: "1.0.0",
  description: "选择一点和一圆，自动创建两个切点与两条切线。",
  tools: [
    {
      id: "tangent",
      group: "construct",
      label: "切线",
      hint: "先点击圆，再点击圆外一点（顺序也可反过来），自动创建两个切点与两条切线",
      onClick(api, context) {
        const { hit, world } = context;
        const pendingObjects = api.objectsFromPending();
        const pendingPoints = api.pointsFromPending();

        if (pendingObjects.length && hit?.type === "point") {
          createTangents(api, pendingObjects[0], hit);
          return;
        }
        if (pendingPoints.length && hit?.type === "circle") {
          createTangents(api, hit, pendingPoints[0]);
          return;
        }
        if (!pendingObjects.length && hit?.type === "circle") {
          api.pushPendingObject(hit);
          return;
        }
        if (!pendingPoints.length && hit?.type === "point") {
          api.pushPendingPoint(hit);
          return;
        }
        if (pendingObjects.length) {
          const point = api.getOrCreatePointFromClick(hit, world);
          createTangents(api, pendingObjects[0], point);
          return;
        }
        api.showToast("请选择一个圆和一个点。", "error");
      },
      onPreview(api, { pointer }) {
        return previewFor(api, pointer);
      },
    },
  ],
};
