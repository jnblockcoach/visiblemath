import test from "node:test";
import assert from "node:assert/strict";
import { compileEquation } from "../assets/js/3d/math.js";

test("3D surface and implicit equations compile", () => {
  const surface = compileEquation("z = sin(x)cos(y)");
  assert.equal(surface.error, null);
  assert.equal(surface.mode, "surface");
  assert.match(surface.latex, /z = /);
  assert.ok(Number.isFinite(surface.fn(1, 2, 0, {})));

  const implicit = compileEquation("x^2 + y^2 + z^2 = 9");
  assert.equal(implicit.error, null);
  assert.equal(implicit.mode, "implicit");
  assert.ok(Number.isFinite(implicit.fn(1, 2, 3, {})));
});

test("3D inequalities are rejected", () => {
  const result = compileEquation("x < 1");
  assert.match(result.error, /暂不支持不等式/);
});

test("cylindrical coordinates compile surfaces and implicit equations", async () => {
  const { compileEquation } = await import("../assets/js/3d/math.js");
  const surface = compileEquation("z = ρ^2", {
    coordinateSystem: "cylindrical",
  });
  assert.equal(surface.error, null);
  assert.equal(surface.mode, "surface");
  assert.equal(surface.coordinateSystem, "cylindrical");
  assert.ok(Math.abs(surface.fn(1, 1, 0, {}) - 2) < 1e-9);

  const alias = compileEquation("z = r^2", {
    coordinateSystem: "cylindrical",
  });
  assert.equal(alias.error, null);
  assert.ok(Math.abs(alias.fn(3, 4, 0, {}) - 25) < 1e-9);

  const cylinder = compileEquation("ρ = 2", {
    coordinateSystem: "cylindrical",
  });
  assert.equal(cylinder.mode, "implicit");
  assert.ok(Math.abs(cylinder.fn(2, 0, 0, {})) < 1e-9);
  assert.ok(Math.abs(cylinder.fn(1, 0, 0, {}) + 1) < 1e-9);

  const thetaSurface = compileEquation("z = ρ cos(θ)", {
    coordinateSystem: "cylindrical",
  });
  assert.ok(Math.abs(thetaSurface.fn(2, 3, 0, {}) - 2) < 1e-9);

  const invalid = compileEquation("z = x^2", {
    coordinateSystem: "cylindrical",
  });
  assert.match(invalid.error, /未知符号 "x"/);
});

test("spherical coordinates compile radial equations and reject x/y/z", async () => {
  const { compileEquation } = await import("../assets/js/3d/math.js");
  const sphere = compileEquation("r = 2", {
    coordinateSystem: "spherical",
  });
  assert.equal(sphere.error, null);
  assert.equal(sphere.mode, "implicit");
  assert.equal(sphere.coordinateSystem, "spherical");
  assert.ok(Math.abs(sphere.fn(2, 0, 0, {})) < 1e-9);
  assert.ok(Math.abs(sphere.fn(1, 0, 0, {}) + 1) < 1e-9);

  const radial = compileEquation("r = 1 + cos(θ)", {
    coordinateSystem: "spherical",
  });
  assert.equal(radial.error, null);
  assert.ok(Math.abs(radial.fn(0, 0, 2, {})) < 1e-9);
  assert.ok(Math.abs(radial.fn(0, 0, 1, {}) + 1) < 1e-9);

  const phiPlane = compileEquation("φ = π/2", {
    coordinateSystem: "spherical",
  });
  assert.equal(phiPlane.error, null);
  assert.ok(Math.abs(phiPlane.fn(0, 2, 0, {})) < 1e-9);

  const invalid = compileEquation("z = 2", {
    coordinateSystem: "spherical",
  });
  assert.match(invalid.error, /未知符号 "z"/);
});

test("3D equation systems compile and report parameter unions", async () => {
  const { compileEquationSet } = await import("../assets/js/3d/math.js");
  const system = compileEquationSet(
    "{ x^2 + y^2 + z^2 = r^2; x^2 + y^2 = a^2 }",
  );
  assert.equal(system.error, null);
  assert.equal(system.system, true);
  assert.equal(system.parts.length, 2);
  assert.deepEqual(system.parameters.sort(), ["a", "r"]);
  assert.match(system.latex, /\\begin\{cases\}/);
  assert.match(system.latex, /\\end\{cases\}/);

  const commaSystem = compileEquationSet("z = x^2, z = 4 - y^2");
  assert.equal(commaSystem.system, true);
  assert.equal(commaSystem.parts.length, 2);

  const cylindricalSystem = compileEquationSet(
    "{ z = ρ^2; ρ = 2 }",
    { coordinateSystem: "cylindrical" },
  );
  assert.equal(cylindricalSystem.error, null);
  assert.equal(cylindricalSystem.coordinateSystem, "cylindrical");
  assert.equal(cylindricalSystem.parts.length, 2);
});

test("3D system residuals convert surfaces to zero-set equations", async () => {
  const { compileEquationSet } = await import("../assets/js/3d/math.js");
  const system = compileEquationSet("{ z = x^2 + y^2; x = 1 }");
  assert.equal(system.error, null);
  assert.equal(system.parts.length, 2);
  assert.ok(Math.abs(system.parts[0].residual(1, 1, 2, {})) < 1e-9);
  assert.ok(Math.abs(system.parts[1].residual(1, 5, 7, {})) < 1e-9);
});
