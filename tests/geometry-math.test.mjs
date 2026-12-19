import test from "node:test";
import assert from "node:assert/strict";
import {
  circleCircleIntersections,
  circumcircle,
  invertPoint,
  lineCircleIntersections,
  lineLineIntersection,
  polygonArea,
  pointInPolygon,
  reflectPoint,
  regularVertex,
  tangentPoints,
} from "../assets/js/geometry/geometry.js";

test("line-line, line-circle and circle-circle intersections", () => {
  const crossing = lineLineIntersection(
    { x: 0, y: 0 },
    { x: 4, y: 4 },
    { x: 0, y: 4 },
    { x: 4, y: 0 },
  );
  assert.deepEqual(crossing, { x: 2, y: 2 });

  const lineCircle = lineCircleIntersections(
    { x: -2, y: 0 },
    { x: 2, y: 0 },
    { x: 0, y: 0 },
    1,
  );
  assert.equal(lineCircle.length, 2);
  assert.ok(lineCircle.every((point) => Math.abs(Math.abs(point.x) - 1) < 1e-9));

  const circles = circleCircleIntersections(
    { x: 0, y: 0 },
    1,
    { x: 1, y: 0 },
    1,
  );
  assert.equal(circles.length, 2);
  assert.ok(circles.every((point) => Math.abs(point.x - 0.5) < 1e-9));
});

test("circumcircle, tangent points and regular polygon vertices", () => {
  const circle = circumcircle(
    { x: 0, y: 0 },
    { x: 4, y: 0 },
    { x: 0, y: 3 },
  );
  assert.ok(circle);
  assert.deepEqual(circle.center, { x: 2, y: 1.5 });
  assert.equal(circle.radius, 2.5);

  const tangents = tangentPoints({ x: 0, y: 0 }, 1, { x: 2, y: 0 });
  assert.equal(tangents.length, 2);
  assert.ok(tangents.every((point) => Math.abs(Math.hypot(point.x, point.y) - 1) < 1e-9));

  const vertex = regularVertex({ x: 0, y: 0 }, { x: 1, y: 0 }, 1, 4);
  assert.ok(Math.abs(vertex.x) < 1e-9);
  assert.ok(Math.abs(vertex.y - 1) < 1e-9);
});

test("polygon and transform helpers", () => {
  const triangle = [
    { x: 0, y: 0 },
    { x: 4, y: 0 },
    { x: 0, y: 3 },
  ];
  assert.equal(polygonArea(triangle), 6);
  assert.equal(pointInPolygon({ x: 1, y: 1 }, triangle), true);
  assert.equal(pointInPolygon({ x: 5, y: 5 }, triangle), false);

  assert.deepEqual(
    reflectPoint({ x: 1, y: 2 }, { x: 0, y: 0 }, { x: 1, y: 0 }),
    { x: 1, y: -2 },
  );
  assert.deepEqual(invertPoint({ x: 2, y: 0 }, { x: 0, y: 0 }, 1), {
    x: 0.5,
    y: 0,
  });
});
