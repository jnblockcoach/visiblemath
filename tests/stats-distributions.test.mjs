import test from "node:test";
import assert from "node:assert/strict";
import {
  chartRangeFor,
  cdfAt,
  defaultParams,
  getDistribution,
  intervalProbability,
  rightProbability,
  validateParams,
  valueAt,
} from "../assets/js/stats/distributions.js";

const close = (actual, expected, tolerance = 1e-6) => {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${actual} is not close to ${expected}`,
  );
};

test("discrete distributions produce expected probabilities", () => {
  const binomial = getDistribution("binomial");
  close(valueAt(binomial, 3, { n: 10, p: 0.5 }), 120 / 1024);
  close(cdfAt(binomial, 5, { n: 10, p: 0.5 }), 0.623046875);

  const poisson = getDistribution("poisson");
  close(valueAt(poisson, 3, { lambda: 2 }), Math.exp(-2) * 8 / 6);
  close(cdfAt(poisson, 3, { lambda: 2 }), 0.8571234605, 1e-7);

  const geometric = getDistribution("geometric");
  close(valueAt(geometric, 3, { p: 0.3 }), 0.7 ** 2 * 0.3);
  close(cdfAt(geometric, 3, { p: 0.3 }), 1 - 0.7 ** 3);

  const hypergeometric = getDistribution("hypergeometric");
  close(
    valueAt(hypergeometric, 2, { N: 20, K: 7, n: 5 }),
    0.3873839009,
    1e-7,
  );
});

test("continuous distributions produce expected CDF values", () => {
  const normal = getDistribution("normal");
  close(cdfAt(normal, 0, { mu: 0, sigma: 1 }), 0.5, 1e-7);
  close(cdfAt(normal, 1.96, { mu: 0, sigma: 1 }), 0.975, 1e-5);
  close(
    intervalProbability(normal, -1, 1, { mu: 0, sigma: 1 }),
    0.6826894921,
    1e-6,
  );

  const exponential = getDistribution("exponential");
  close(cdfAt(exponential, 1, { lambda: 1 }), 1 - Math.exp(-1));

  const chiSquare = getDistribution("chi-square");
  close(cdfAt(chiSquare, 2, { df: 2 }), 1 - Math.exp(-1), 1e-6);

  const studentT = getDistribution("student-t");
  close(cdfAt(studentT, 1, { df: 1 }), 0.75, 1e-6);

  const f = getDistribution("f");
  close(cdfAt(f, 1, { d1: 5, d2: 10 }), 0.5348805735, 1e-6);
});

test("right-tail and interval probabilities", () => {
  const binomial = getDistribution("binomial");
  close(
    rightProbability(binomial, 3, { n: 10, p: 0.5 }),
    1 - 0.0546875,
  );
  const uniform = getDistribution("uniform");
  close(
    intervalProbability(uniform, 0.2, 0.7, { a: 0, b: 1 }),
    0.5,
  );
});

test("parameter validation and chart ranges", () => {
  for (const distribution of [
    "bernoulli",
    "binomial",
    "poisson",
    "geometric",
    "hypergeometric",
    "uniform",
    "normal",
    "exponential",
    "chi-square",
    "student-t",
    "f",
  ]) {
    const dist = getDistribution(distribution);
    const params = defaultParams(dist);
    const validation = validateParams(dist, params);
    assert.equal(validation.ok, true, distribution);
    const range = chartRangeFor(dist, params);
    assert.ok(range.max > range.min, distribution);
  }

  const uniform = getDistribution("uniform");
  assert.equal(
    validateParams(uniform, { a: 1, b: 1 }).ok,
    false,
  );
  const hyper = getDistribution("hypergeometric");
  assert.equal(
    validateParams(hyper, { N: 10, K: 12, n: 3 }).ok,
    false,
  );
});

test("strict tail probabilities exclude the point mass for discrete distributions", async () => {
  const { strictLeftProbability, strictRightProbability } = await import(
    "../assets/js/stats/distributions.js"
  );
  const bernoulli = getDistribution("bernoulli");
  const params = { p: 0.5 };
  assert.equal(strictRightProbability(bernoulli, 1, params), 0);
  assert.equal(strictLeftProbability(bernoulli, 1, params), 0.5);
  const binomial = getDistribution("binomial");
  close(
    strictRightProbability(binomial, 3, { n: 10, p: 0.5 }),
    1 - 0.171875,
  );
  close(
    strictLeftProbability(binomial, 3, { n: 10, p: 0.5 }),
    0.171875 - 120 / 1024,
  );
});

test("CDF functions handle infinite boundaries directly", async () => {
  for (const id of [
    "bernoulli",
    "binomial",
    "poisson",
    "geometric",
    "hypergeometric",
    "uniform",
    "normal",
    "exponential",
    "chi-square",
    "student-t",
    "f",
  ]) {
    const distribution = getDistribution(id);
    const params = defaultParams(distribution);
    assert.equal(distribution.cdf(Infinity, params), 1, id);
    assert.equal(distribution.cdf(-Infinity, params), 0, id);
  }
});
