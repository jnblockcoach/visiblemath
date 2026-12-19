import test from "node:test";
import assert from "node:assert/strict";
import { compileEquation } from "../assets/js/2d/math.js";
import { analyzeFunction } from "../assets/js/2d/analysis.js";

function analyze(source) {
  const compiled = compileEquation(source);
  assert.equal(compiled.error, null, compiled.error || "");
  return analyzeFunction({
    fn: (x) => compiled.fn(x, undefined, {}),
    ast: compiled.expressionAst,
    parameters: {},
  });
}

function item(analysis, key) {
  return analysis.items.find((entry) => entry.key === key);
}

test("tangent and reciprocal tangent asymptotes are distinguished", () => {
  const tangent = analyze("tan(x)");
  assert.match(item(tangent, "asymptote-vertical").value, /π\/2 \+ kπ/);

  const reciprocal = analyze("1/tan(x)");
  assert.match(item(reciprocal, "asymptote-vertical").value, /k·π/);
  assert.doesNotMatch(item(reciprocal, "asymptote-vertical").value, /π\/2 \+ kπ/);

  const combined = analyze("tan(x)+1/tan(x)");
  assert.match(item(combined, "asymptote-vertical").value, /k·π\/2/);
});

test("exponential function is reported differentiable", () => {
  const analysis = analyze("e^x");
  assert.doesNotMatch(item(analysis, "differentiability").value, /无能为力/);
});

test("two simple poles are listed finitely", () => {
  const analysis = analyze("1/(x^2-1)");
  const value = item(analysis, "discontinuities").value;
  assert.match(value, /x = -1/);
  assert.match(value, /x = 1/);
});

test("exponential decay range keeps the unattained limit open", () => {
  const analysis = analyze("e^(-x^2)");
  assert.equal(item(analysis, "range").value, "(0, 1]");
});
