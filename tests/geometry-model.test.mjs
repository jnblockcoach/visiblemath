import test from "node:test";
import assert from "node:assert/strict";
import { Scene, measurementDisplay, objectLabel } from "../assets/js/geometry/model.js";
import { solveConstraints } from "../assets/js/geometry/constraints.js";

test("scene dependencies update derived points and measurements", () => {
  const scene = new Scene();
  const A = scene.add({ type: "point", subtype: "free", x: 0, y: 0 });
  const B = scene.add({ type: "point", subtype: "free", x: 4, y: 0 });
  const midpoint = scene.add({
    type: "point",
    subtype: "midpoint",
    pointIds: [A.id, B.id],
  });
  const measurement = scene.add({
    type: "measurement",
    kind: "distance",
    refs: [A.id, B.id],
  });

  assert.deepEqual({ x: midpoint.x, y: midpoint.y }, { x: 2, y: 0 });
  assert.match(measurementDisplay(scene, measurement), /4/);

  B.x = 10;
  scene.recompute();
  assert.deepEqual({ x: midpoint.x, y: midpoint.y }, { x: 5, y: 0 });
  assert.match(measurementDisplay(scene, measurement), /10/);
});

test("scene serialization round-trips objects and constraints", () => {
  const scene = new Scene();
  const A = scene.add({ type: "point", subtype: "free", x: 0, y: 0 });
  const B = scene.add({ type: "point", subtype: "free", x: 4, y: 0 });
  const segment = scene.add({
    type: "segment",
    subtype: "two-points",
    pointIds: [A.id, B.id],
  });
  scene.addConstraint({ type: "fixed-length", refs: [segment.id], value: 5 });

  const data = scene.serialize({
    view: { cx: 1, cy: 2, scale: 60 },
    settings: { showGrid: true, snap: false },
  });
  const restored = new Scene();
  restored.load(data);

  assert.equal(restored.objects.length, 3);
  assert.equal(restored.constraints.length, 1);
  assert.equal(objectLabel(restored, restored.get(A.id)), "A");
  assert.equal(restored.get(segment.id).valid, true);
});

test("fixed-length and parallel constraints are enforced while dragging", () => {
  const scene = new Scene();
  const A = scene.add({ type: "point", subtype: "free", x: 0, y: 0 });
  const B = scene.add({ type: "point", subtype: "free", x: 4, y: 0 });
  const AB = scene.add({ type: "segment", pointIds: [A.id, B.id] });
  scene.addConstraint({ type: "fixed-length", refs: [AB.id], value: 5 });
  B.x = 10;
  B.y = 0;
  scene.recompute();
  const result = solveConstraints(scene, B.id);
  scene.recompute();
  assert.equal(result.ok, true);
  assert.ok(Math.abs(Math.hypot(B.x - A.x, B.y - A.y) - 5) < 1e-6);

  const C = scene.add({ type: "point", subtype: "free", x: 0, y: 2 });
  const D = scene.add({ type: "point", subtype: "free", x: 2, y: 2 });
  const CD = scene.add({ type: "segment", pointIds: [C.id, D.id] });
  scene.addConstraint({ type: "parallel", refs: [AB.id, CD.id] });
  D.x = 3;
  D.y = 1;
  scene.recompute();
  solveConstraints(scene, D.id);
  scene.recompute();

  const ab = { x: AB.b.x - AB.a.x, y: AB.b.y - AB.a.y };
  const cd = { x: CD.b.x - CD.a.x, y: CD.b.y - CD.a.y };
  const cross = ab.x * cd.y - ab.y * cd.x;
  assert.ok(Math.abs(cross) < 1e-3);
});

test("malformed project data is normalized and transformed rays keep labels", async () => {
  const { Scene, measurementDisplay, objectLabel } = await import(
    "../assets/js/geometry/model.js"
  );
  const scene = new Scene();
  scene.load({
    objects: [
      { id: "m1", type: "measurement", kind: "distance" },
      { id: "p1", type: "point", subtype: "midpoint" },
    ],
  });
  assert.match(measurementDisplay(scene, scene.get("m1")), /距离 = —/);
  assert.doesNotThrow(() => JSON.stringify(scene.serialize()));
  assert.throws(
    () => new Scene().load({ version: 99, objects: [] }),
    /不支持的工程版本/,
  );

  const s2 = new Scene();
  const A = s2.add({ type: "point", subtype: "free", x: 0, y: 0 });
  const B = s2.add({ type: "point", subtype: "free", x: 1, y: 1 });
  const ray = s2.add({
    type: "ray",
    subtype: "two-points",
    pointIds: [A.id, B.id],
  });
  const transformed = s2.add({
    type: "ray",
    subtype: "transformed",
    sourceId: ray.id,
    transform: { type: "rotate", centerId: A.id, angle: Math.PI / 2 },
  });
  assert.equal(objectLabel(s2, transformed), "→AB'");
});
