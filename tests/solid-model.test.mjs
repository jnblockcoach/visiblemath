import test from "node:test";
import assert from "node:assert/strict";
import {
  Scene,
  measurementDisplay,
  objectLabel,
} from "../assets/js/solid/model.js";

test("solid scene constructs planes, spheres, circles and intersections", () => {
  const scene = new Scene();
  const A = scene.add({ type: "point", subtype: "free", x: 0, y: 0, z: 0 });
  const B = scene.add({ type: "point", subtype: "free", x: 4, y: 0, z: 0 });
  const C = scene.add({ type: "point", subtype: "free", x: 0, y: 4, z: 0 });
  const D = scene.add({ type: "point", subtype: "free", x: 0, y: 0, z: 4 });
  const plane = scene.add({
    type: "plane",
    subtype: "three-points",
    pointIds: [A.id, B.id, C.id],
  });
  const sphere = scene.add({
    type: "sphere",
    subtype: "center-point",
    centerId: A.id,
    radiusPointId: B.id,
  });
  const line = scene.add({
    type: "line",
    subtype: "two-points",
    pointIds: [A.id, D.id],
  });
  const circle = scene.add({
    type: "circle",
    subtype: "plane-sphere",
    planeId: plane.id,
    sphereId: sphere.id,
  });
  const foot = scene.add({
    type: "point",
    subtype: "foot",
    pointId: D.id,
    targetId: plane.id,
  });
  const intersection = scene.add({
    type: "point",
    subtype: "intersection",
    objectIds: [line.id, sphere.id],
    branch: 1,
  });

  assert.equal(plane.valid, true);
  assert.equal(sphere.radius, 4);
  assert.equal(circle.valid, true);
  assert.ok(Math.abs(circle.radius - 4) < 1e-9);
  assert.ok(Math.abs(foot.z) < 1e-9);
  assert.ok(intersection.valid);
  assert.ok(Math.abs(intersection.z - 4) < 1e-9);
  assert.equal(objectLabel(scene, plane), "平面 ABC");
});

test("solid scene builds regular polyhedra, prism and section", () => {
  const scene = new Scene();
  const A = scene.add({ type: "point", subtype: "free", x: 0, y: 0, z: 0 });
  const B = scene.add({ type: "point", subtype: "free", x: 4, y: 0, z: 0 });
  const C = scene.add({ type: "point", subtype: "free", x: 0, y: 4, z: 0 });
  const cube = scene.add({
    type: "polyhedron",
    subtype: "regular",
    shape: "cube",
    centerId: A.id,
    scalePointId: B.id,
  });
  const prism = scene.add({
    type: "polyhedron",
    subtype: "prism",
    centerId: A.id,
    radiusPointId: B.id,
    sides: 6,
    height: 3,
  });
  const plane = scene.add({
    type: "plane",
    subtype: "three-points",
    pointIds: [A.id, B.id, C.id],
  });
  const section = scene.add({
    type: "section",
    planeId: plane.id,
    polyhedronId: prism.id,
  });
  const volume = scene.add({
    type: "measurement",
    kind: "volume",
    refs: [cube.id],
  });

  assert.equal(cube.valid, true);
  assert.equal(cube.vertices.length, 8);
  assert.ok(cube.volume > 0);
  assert.ok(prism.valid);
  assert.ok(prism.volume > 0);
  assert.equal(section.valid, true);
  assert.ok(section.area > 0);
  assert.match(measurementDisplay(scene, volume), /体积 = /);
  assert.ok(volume.value > 0);
});

test("dynamic recomputation and serialization round-trip", () => {
  const scene = new Scene();
  const A = scene.add({ type: "point", subtype: "free", x: 0, y: 0, z: 0 });
  const B = scene.add({ type: "point", subtype: "free", x: 3, y: 0, z: 0 });
  const midpoint = scene.add({
    type: "point",
    subtype: "midpoint",
    pointIds: [A.id, B.id],
  });
  const translated = scene.add({
    type: "point",
    subtype: "transformed",
    sourceId: B.id,
    transform: { type: "translate", dx: 1, dy: 2, dz: 3 },
  });

  B.x = 5;
  scene.recompute();
  assert.ok(Math.abs(midpoint.x - 2.5) < 1e-9);
  assert.ok(Math.abs(translated.x - 6) < 1e-9);
  assert.ok(Math.abs(translated.y - 2) < 1e-9);
  assert.ok(Math.abs(translated.z - 3) < 1e-9);

  const data = scene.serialize({
    view: { projection: "perspective", position: [1, 2, 3], target: [0, 0, 0] },
    options: { grid: true },
  });
  const restored = new Scene();
  restored.load(data);
  assert.equal(restored.objects.length, 4);
  assert.equal(restored.get(B.id).valid, true);
  assert.ok(Math.abs(restored.get(midpoint.id).x - 2.5) < 1e-9);
});

test("line-like intersections respect segment and ray bounds", () => {
  const scene = new Scene();
  const A = scene.add({ type: "point", subtype: "free", x: 0, y: 0, z: 0 });
  const B = scene.add({ type: "point", subtype: "free", x: 0, y: 0.5, z: 0.5 });
  const P1 = scene.add({ type: "point", subtype: "free", x: 0, y: 0, z: 1 });
  const P2 = scene.add({ type: "point", subtype: "free", x: 1, y: 0, z: 1 });
  const P3 = scene.add({ type: "point", subtype: "free", x: 0, y: 1, z: 1 });
  const plane = scene.add({
    type: "plane",
    subtype: "three-points",
    pointIds: [P1.id, P2.id, P3.id],
  });
  const segment = scene.add({
    type: "segment",
    subtype: "two-points",
    pointIds: [A.id, B.id],
  });
  const outside = scene.add({
    type: "point",
    subtype: "intersection",
    objectIds: [segment.id, plane.id],
    branch: 0,
  });
  assert.equal(outside.valid, false);

  const line = scene.add({
    type: "line",
    subtype: "two-points",
    pointIds: [A.id, B.id],
  });
  const lineHit = scene.add({
    type: "point",
    subtype: "intersection",
    objectIds: [line.id, plane.id],
    branch: 0,
  });
  assert.equal(lineHit.valid, true);
  assert.ok(Math.abs(lineHit.z - 1) < 1e-9);

  const center = scene.add({ type: "point", subtype: "free", x: 0, y: 0, z: 1 });
  const sphere = scene.add({
    type: "sphere",
    subtype: "fixed-radius",
    centerId: center.id,
    fixedRadius: 1,
  });
  const branch0 = scene.add({
    type: "point",
    subtype: "intersection",
    objectIds: [segment.id, sphere.id],
    branch: 0,
  });
  const branch1 = scene.add({
    type: "point",
    subtype: "intersection",
    objectIds: [segment.id, sphere.id],
    branch: 1,
  });
  assert.equal(branch0.valid, true);
  assert.equal(branch1.valid, false);

  const backwardRay = scene.add({
    type: "ray",
    subtype: "two-points",
    pointIds: [P1.id, P2.id],
  });
  const lowSphere = scene.add({
    type: "sphere",
    subtype: "fixed-radius",
    centerId: A.id,
    fixedRadius: 0.5,
  });
  const rayHit = scene.add({
    type: "point",
    subtype: "intersection",
    objectIds: [backwardRay.id, lowSphere.id],
    branch: 0,
  });
  assert.equal(rayHit.valid, false);
});

test("malformed project data is normalized instead of crashing", () => {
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
});
