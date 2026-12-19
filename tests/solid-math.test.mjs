import test from "node:test";
import assert from "node:assert/strict";
import * as M from "../assets/js/solid/math.js";

const close = (actual, expected, tolerance = 1e-6) => {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${actual} is not close to ${expected}`,
  );
};

test("plane and line intersections in 3D", () => {
  const plane = M.planeFromPoints(
    { x: 0, y: 0, z: 0 },
    { x: 1, y: 0, z: 0 },
    { x: 0, y: 1, z: 0 },
  );
  assert.ok(plane);
  close(plane.normal.z, 1);

  const point = M.linePlaneIntersection(
    { x: 0, y: 0, z: 2 },
    { x: 0, y: 0, z: -2 },
    plane,
  );
  assert.ok(point);
  close(point.z, 0);

  const planeB = M.planeFromPoints(
    { x: 0, y: 0, z: 0 },
    { x: 1, y: 0, z: 0 },
    { x: 0, y: 0, z: 1 },
  );
  const line = M.planePlaneIntersection(plane, planeB);
  assert.ok(line);
  assert.ok(Math.abs(Math.abs(line.direction.x) - 1) < 1e-9);
});

test("line-line closest, sphere and circle helpers", () => {
  const closest = M.lineLineClosest(
    { x: 0, y: 0, z: 0 },
    { x: 1, y: 0, z: 0 },
    { x: 0, y: 1, z: 0 },
    { x: 0, y: 1, z: 1 },
  );
  close(closest.distance, 1);

  const intersections = M.lineSphereIntersections(
    { x: 0, y: 0, z: -5 },
    { x: 0, y: 0, z: 5 },
    { x: 0, y: 0, z: 0 },
    1,
  );
  assert.equal(intersections.length, 2);
  assert.ok(Math.abs(intersections[0].z + 1) < 1e-9 || Math.abs(intersections[0].z - 1) < 1e-9);

  const circle = M.circumcircle3D(
    { x: 1, y: 0, z: 0 },
    { x: 0, y: 1, z: 0 },
    { x: -1, y: 0, z: 0 },
  );
  assert.ok(circle);
  close(circle.radius, 1);
  close(circle.center.x, 0);
});

test("regular polyhedra have expected vertex/face/edge counts", () => {
  const expected = {
    tetrahedron: [4, 4, 6],
    cube: [8, 6, 12],
    octahedron: [6, 8, 12],
    icosahedron: [12, 20, 30],
    dodecahedron: [20, 12, 30],
  };
  for (const [shape, [vertices, faces, edges]] of Object.entries(expected)) {
    const data = M.regularPolyhedronShape(shape);
    assert.equal(data.vertices.length, vertices, shape);
    assert.equal(data.faces.length, faces, shape);
    assert.equal(data.edges.length, edges, shape);
    const metrics = M.polyhedronMetrics(data.vertices, data.faces);
    assert.ok(metrics.area > 0, shape);
    assert.ok(metrics.volume > 0, shape);
  }
});

test("3D transforms", () => {
  const rotated = M.rotatePointAroundAxis(
    { x: 0, y: 0, z: 2 },
    { x: 0, y: 0, z: 0 },
    { x: 1, y: 0, z: 0 },
    Math.PI / 2,
  );
  close(rotated.x, 0);
  close(rotated.y, -2);
  close(rotated.z, 0);

  const plane = M.planeFromPoints(
    { x: 0, y: 0, z: 0 },
    { x: 1, y: 0, z: 0 },
    { x: 0, y: 1, z: 0 },
  );
  const reflected = M.reflectPointAcrossPlane(
    { x: 1, y: 2, z: 3 },
    plane,
  );
  close(reflected.x, 1);
  close(reflected.y, 2);
  close(reflected.z, -3);
});
