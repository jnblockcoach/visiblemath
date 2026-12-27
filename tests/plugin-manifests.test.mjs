import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const MANIFESTS = {
  "2d": 10,
  "3d": 12,
  geometry: 39,
  stats: 33,
};

function readManifest(category) {
  return JSON.parse(
    readFileSync(
      new URL(`../plugins/${category}/manifest.json`, import.meta.url),
      "utf8",
    ),
  );
}

test("all four plugin categories have complete, unique manifests", () => {
  for (const [category, minimumCount] of Object.entries(MANIFESTS)) {
    const manifest = readManifest(category);
    assert.ok(Array.isArray(manifest.plugins), category);
    assert.ok(manifest.plugins.length >= minimumCount, category);
    const ids = new Set();
    for (const plugin of manifest.plugins) {
      assert.ok(plugin.id, `${category} plugin without id`);
      assert.ok(plugin.name, `${category}:${plugin.id} without name`);
      assert.ok(
        plugin.description,
        `${category}:${plugin.id} without description`,
      );
      assert.equal(ids.has(plugin.id), false, `duplicate ${category}:${plugin.id}`);
      ids.add(plugin.id);
      if (plugin.entry) {
        assert.match(plugin.entry, /^\.\/.+\.js$/);
      }
    }
  }
});

test("representative feature plugins exist in each category", () => {
  const ids = (category) =>
    new Set(readManifest(category).plugins.map((plugin) => plugin.id));

  const twoD = ids("2d");
  for (const id of [
    "explicit",
    "implicit",
    "inequality",
    "system",
    "polar",
    "parametric",
    "parameters",
    "analysis",
    "polar-grid",
    "display-bounds",
  ]) {
    assert.ok(twoD.has(id), `2d:${id}`);
  }

  const threeD = ids("3d");
  for (const id of [
    "surface",
    "implicit",
    "system",
    "coord-cartesian",
    "coord-cylindrical",
    "coord-spherical",
    "grid-cartesian",
    "grid-cylindrical",
    "grid-spherical",
    "display-range",
  ]) {
    assert.ok(threeD.has(id), `3d:${id}`);
  }

  const geometry = ids("geometry");
  for (const id of [
    "select",
    "point",
    "segment",
    "circle",
    "tangent",
    "translate",
    "rotate",
    "measure-distance",
    "constraint-fixed",
  ]) {
    assert.ok(geometry.has(id), `geometry:${id}`);
  }

  const stats = ids("stats");
  for (const id of [
    "data-mode",
    "prob-mode",
    "chart-bar",
    "chart-trend",
    "fit-linear",
    "fit-logarithmic",
    "dist-normal",
    "dist-f",
    "prob-cdf",
  ]) {
    assert.ok(stats.has(id), `stats:${id}`);
  }
});

test("dynamic module entries are distinguishable from built-in feature plugins", () => {
  let dynamicCount = 0;
  let builtinCount = 0;
  for (const category of Object.keys(MANIFESTS)) {
    for (const plugin of readManifest(category).plugins) {
      if (plugin.entry) dynamicCount += 1;
      else builtinCount += 1;
    }
  }
  assert.ok(dynamicCount >= 1);
  assert.ok(builtinCount > 0);
  const tangent = readManifest("geometry").plugins.find(
    (plugin) => plugin.id === "tangent",
  );
  assert.equal(tangent.entry, "./tangent.js");
  const point = readManifest("geometry").plugins.find(
    (plugin) => plugin.id === "point",
  );
  assert.equal(point.entry, undefined);
});
