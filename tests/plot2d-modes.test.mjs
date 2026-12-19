import test from "node:test";
import assert from "node:assert/strict";
import { compileEquation } from "../assets/js/2d/math.js";

test("polar equations compile with default θ range", () => {
  const result = compileEquation("r = 1 + cos(θ)");
  assert.equal(result.error, null);
  assert.equal(result.mode, "polar");
  assert.equal(result.rangeVariable, "θ");
  assert.equal(result.defaultRange.min, 0);
  assert.ok(Math.abs(result.defaultRange.max - Math.PI * 2) < 1e-12);
  assert.deepEqual(result.parameters, []);
  assert.match(result.latex, /^r = /);
  assert.ok(
    Math.abs(result.fn(Math.PI / 2, undefined, {}) - 1) < 1e-9,
  );
});

test("parametric equations compile with t and θ as curve parameter", () => {
  const result = compileEquation("x = a cos(t), y = b sin(t)");
  assert.equal(result.error, null);
  assert.equal(result.mode, "parametric");
  assert.equal(result.rangeVariable, "t");
  assert.deepEqual(result.parameters, ["a", "b"]);
  assert.match(result.latex, /x = .*\\quad y = /);
  assert.ok(
    Math.abs(result.fnX(Math.PI / 2, undefined, { a: 2, b: 3 })) < 1e-9,
  );
  assert.ok(
    Math.abs(result.fnY(Math.PI / 2, undefined, { a: 2, b: 3 }) - 3) <
      1e-9,
  );

  const thetaResult = compileEquation("x = cos(θ), y = sin(θ)");
  assert.equal(thetaResult.mode, "parametric");
  assert.equal(thetaResult.rangeVariable, "θ");
  assert.deepEqual(thetaResult.parameters, []);
  assert.ok(Number.isFinite(thetaResult.fnX(1, undefined, {})));
});

test("polar and parametric equations reject x/y on the right side", () => {
  assert.match(compileEquation("r = x").error, /不能使用 x、y/);
  assert.match(
    compileEquation("x = y + 1, y = t").error,
    /不能使用 x、y/,
  );
});

test("x(t) and r(θ) shorthand is normalized", () => {
  const parametric = compileEquation(
    "x(t) = cos(t), y(t) = sin(t)",
  );
  assert.equal(parametric.mode, "parametric");
  const polar = compileEquation("r(θ) = sin(3θ)");
  assert.equal(polar.mode, "polar");
});

test("x = f(y) is compiled as an explicit-x curve", async () => {
  const { compileEquation } = await import("../assets/js/2d/math.js");
  const result = compileEquation("x = sin(y)");
  assert.equal(result.error, null);
  assert.equal(result.mode, "explicit-x");
  assert.ok(Math.abs(result.fn(0, Math.PI / 2, {}) - 1) < 1e-9);
});

test("equation systems compile braces, separators and keep parametric pairs", async () => {
  const { compileEquation, compileEquationSet } = await import(
    "../assets/js/2d/math.js"
  );
  const system = compileEquationSet("{ x^2 + y^2 = r^2; y = x }");
  assert.equal(system.error, null);
  assert.equal(system.system, true);
  assert.equal(system.parts.length, 2);
  assert.deepEqual(system.parameters, ["r"]);
  assert.match(system.latex, /\\begin\{cases\}/);
  assert.match(system.latex, /\\end\{cases\}/);

  const commaSystem = compileEquationSet("x + y = 3, x - y = 1");
  assert.equal(commaSystem.system, true);
  assert.equal(commaSystem.parts.length, 2);

  const lines = compileEquationSet("y = x^2\ny = 2x");
  assert.equal(lines.system, true);
  assert.equal(lines.parts.length, 2);

  const xEqualsOne = compileEquationSet("x = 1, y = 2");
  assert.equal(xEqualsOne.system, true);
  assert.equal(xEqualsOne.parts.length, 2);

  const parametric = compileEquationSet("x = cos(t), y = sin(t)");
  assert.equal(parametric.system, undefined);
  assert.equal(parametric.mode, "parametric");

  const mixed = compileEquation("x = cos(t), y = sin(t + θ)");
  assert.match(mixed.error, /不要同时混用/);
});

test("2D system residuals represent all equation forms as zero sets", async () => {
  const { compileEquationSet } = await import("../assets/js/2d/math.js");
  const system = compileEquationSet("{ y = x^2; x + y = 3 }");
  assert.equal(system.error, null);
  assert.equal(system.parts.length, 2);
  assert.ok(Math.abs(system.parts[0].residual(2, 4, {})) < 1e-9);
  assert.ok(Math.abs(system.parts[1].residual(1, 2, {})) < 1e-9);

  const unsupported = compileEquationSet("{ x < 1; y = 0 }");
  assert.match(unsupported.error, /不是 x、y 的等式方程/);

  const xExplicit = compileEquationSet("{ x = y^2; x = 2y }");
  assert.equal(xExplicit.error, null);
  assert.ok(Math.abs(xExplicit.parts[0].residual(4, 2, {})) < 1e-9);
});
