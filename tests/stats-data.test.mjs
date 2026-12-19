import test from "node:test";
import assert from "node:assert/strict";
import {
  DataSet,
  buildBoxPlot,
  buildHistogram,
  calculateStatistics,
  computeGrowthSeries,
  fitTrend,
  pearsonCorrelation,
} from "../assets/js/stats/data.js";

test("CSV parsing supports headers, quotes and generated column names", () => {
  const dataset = DataSet.fromCsv(
    '类别,数值,权重\n"A,1",10,1\nB,12,2\n',
  );
  assert.deepEqual(dataset.columns, ["类别", "数值", "权重"]);
  assert.deepEqual(dataset.rows, [
    ["A,1", "10", "1"],
    ["B", "12", "2"],
  ]);

  const noHeader = DataSet.fromCsv("1,2\n3,4\n");
  assert.deepEqual(noHeader.columns, ["列1", "列2"]);
  assert.deepEqual(noHeader.rows, [["1", "2"], ["3", "4"]]);
});

test("descriptive statistics include weighted mean and deviations", () => {
  const values = [10, 14, 12, 18, 16, 20];
  const weights = [1, 1, 2, 1, 1, 1];
  const stats = calculateStatistics(values, weights, {
    percentile: 90,
    varianceMode: "sample",
  });
  assert.equal(stats.count, 6);
  assert.equal(stats.mean, 15);
  assert.equal(stats.median, 15);
  assert.equal(stats.range, 10);
  assert.equal(stats.sampleVariance, 14);
  assert.equal(stats.populationVariance, 70 / 6);
  assert.equal(stats.q1, 12.5);
  assert.equal(stats.q3, 17.5);
  assert.equal(stats.iqr, 5);
  assert.equal(stats.percentile, 19);
  assert.equal(stats.sumSquaredDeviations, 70);
  assert.equal(stats.meanAbsoluteDeviation, 3);
  assert.ok(stats.weightedMean > 0);
  assert.ok(stats.weightedVariance >= 0);
});

test("correlation, histogram, box plot and trend fits", () => {
  const dataset = DataSet.demo();
  const pairs = dataset.getPairedValues(1, 2);
  const correlation = pearsonCorrelation(pairs);
  assert.ok(correlation.r > 0.9);

  const values = dataset
    .getColumnValues(1)
    .map((item) => item.value)
    .filter((value) => value !== null);
  const histogram = buildHistogram(values, 4);
  assert.equal(histogram.length, 4);
  assert.equal(
    histogram.reduce((sum, bin) => sum + bin.count, 0),
    values.length,
  );

  const box = buildBoxPlot(values);
  assert.equal(box.min, 10);
  assert.equal(box.max, 20);
  assert.equal(box.median, 15);

  const linear = fitTrend(pairs, "linear");
  assert.equal(linear.ok, true);
  assert.ok(linear.r2 > 0.9);
  assert.ok(Number.isFinite(linear.predict(15)));

  const exponential = fitTrend(pairs, "exponential");
  assert.equal(exponential.ok, true);
  assert.ok(exponential.r2 > 0.9);
});

test("year-over-year and month-over-month growth rates", () => {
  const dataset = new DataSet(
    ["期间", "数值"],
    [
      ["2023-01", "100"],
      ["2023-02", "110"],
      ["2024-01", "120"],
      ["2024-02", "132"],
    ],
  );
  const growth = computeGrowthSeries(dataset, 1, 0);
  assert.equal(growth.hasYearOverYear, true);
  const latest = growth.latest;
  assert.equal(latest.label, "2024-02");
  assert.ok(Math.abs(latest.monthOverMonth - 10) < 1e-9);
  assert.ok(Math.abs(latest.yearOverYear - 20) < 1e-9);
});

test("polynomial fits stay stable under large offsets and small scales", async () => {
  const { parsePeriodLabel } = await import("../assets/js/stats/data.js");
  const large = Array.from({ length: 20 }, (_, index) => ({
    x: 1000 + index,
    y: (index / 10) ** 2 + 1,
  }));
  const cubic = fitTrend(large, "cubic");
  assert.equal(cubic.ok, true);
  assert.ok(cubic.r2 > 0.999999);
  assert.doesNotMatch(cubic.equation, /0x\^3/);

  const tiny = Array.from({ length: 10 }, (_, index) => {
    const x = index * 1e-4;
    return { x, y: x ** 3 };
  });
  const tinyCubic = fitTrend(tiny, "cubic");
  assert.equal(tinyCubic.ok, true);
  assert.ok(tinyCubic.r2 > 0.999999);

  assert.equal(parsePeriodLabel("2024-13"), null);
  assert.equal(parsePeriodLabel("2024-02-30"), null);
  assert.deepEqual(parsePeriodLabel("2024-02-29"), {
    year: 2024,
    month: 2,
    day: 29,
    level: "day",
  });
});
