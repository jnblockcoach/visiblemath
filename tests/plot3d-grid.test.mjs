import test from "node:test";
import assert from "node:assert/strict";
import {
  buildGridPositions,
  clipSegmentToRange,
  normalizeGridMode,
} from "../assets/js/3d/grid.js";

const DEFAULT_RANGE = {
  xMin: -6,
  xMax: 6,
  yMin: -6,
  yMax: 6,
  zMin: -6,
  zMax: 6,
};

function pointsOf(positions) {
  const points = [];
  for (let index = 0; index < positions.length; index += 3) {
    points.push([positions[index], positions[index + 1], positions[index + 2]]);
  }
  return points;
}

function assertInsideRange(positions, range) {
  assert.equal(positions.length % 6, 0);
  for (const [x, y, z] of pointsOf(positions)) {
    assert.ok(x >= range.xMin - 1e-9 && x <= range.xMax + 1e-9);
    assert.ok(y >= range.yMin - 1e-9 && y <= range.yMax + 1e-9);
    assert.ok(z >= range.zMin - 1e-9 && z <= range.zMax + 1e-9);
  }
}

test("cartesian grid stays inside the selected range and follows it", () => {
  assert.ok(buildGridPositions(DEFAULT_RANGE, "cartesian").length > 0);
  const wide = { ...DEFAULT_RANGE, xMin: -10, xMax: 10, yMin: -10, yMax: 10 };
  const positions = buildGridPositions(wide, "cartesian");
  assertInsideRange(positions, wide);
  const maxCoordinate = Math.max(
    ...pointsOf(positions).map(([x, y]) => Math.max(Math.abs(x), Math.abs(y))),
  );
  assert.ok(maxCoordinate > 6);
});

test("cylindrical grid draws rings, spokes and vertical lines within the range", () => {
  const positions = buildGridPositions(DEFAULT_RANGE, "cylindrical");
  assert.ok(positions.length > 0);
  assertInsideRange(positions, DEFAULT_RANGE);
  const points = pointsOf(positions);
  const maxRadius = Math.max(
    ...points.map(([x, y]) => Math.hypot(x, y)),
  );
  assert.ok(Math.abs(maxRadius - 6) < 1e-6);
  assert.ok(Math.max(...points.map(([, , z]) => z)) === 6);
  assert.ok(Math.min(...points.map(([, , z]) => z)) === -6);

  const wide = { ...DEFAULT_RANGE, xMin: -10, xMax: 10, yMin: -10, yMax: 10, zMin: -3, zMax: 3 };
  const widePositions = buildGridPositions(wide, "cylindrical");
  assertInsideRange(widePositions, wide);
  assert.ok(
    Math.max(...pointsOf(widePositions).map(([x, y]) => Math.hypot(x, y))) > 6,
  );
});

test("spherical (polar) grid draws latitude and longitude circles within the range", () => {
  const positions = buildGridPositions(DEFAULT_RANGE, "spherical");
  assert.ok(positions.length > 0);
  assertInsideRange(positions, DEFAULT_RANGE);
  const points = pointsOf(positions);
  const radius = Math.max(
    ...points.map(([x, y, z]) => Math.hypot(x, y, z)),
  );
  assert.ok(Math.abs(radius - 6) < 1e-6);
  assert.ok(Math.max(...points.map(([, , z]) => z)) > 5.9);
  assert.ok(Math.min(...points.map(([, , z]) => z)) < -5.9);
});

test("grid clipping and mode normalization handle out-of-range segments", () => {
  const clipped = clipSegmentToRange(
    [-20, 0, 0],
    [20, 0, 0],
    { xMin: -6, xMax: 6, yMin: -1, yMax: 1, zMin: -1, zMax: 1 },
  );
  assert.deepEqual(clipped, [-6, 0, 0, 6, 0, 0]);
  assert.equal(
    clipSegmentToRange(
      [-20, 5, 0],
      [20, 5, 0],
      { xMin: -6, xMax: 6, yMin: -1, yMax: 1, zMin: -1, zMax: 1 },
    ),
    null,
  );
  assert.equal(normalizeGridMode("unknown"), "cartesian");
  assert.equal(normalizeGridMode("spherical"), "spherical");
});
