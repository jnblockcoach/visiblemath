/**
 * 统计数据模型、CSV 解析、描述统计、时间序列增长率和曲线拟合。
 */

export function tryNumber(value) {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  const text = String(value ?? "").trim();
  if (!text) return null;
  const normalized = text
    .replace(/[−–—]/g, "-")
    .replace(/，/g, ",")
    .replace(/\s+/g, "");
  const clean = /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(normalized)
    ? normalized.replace(/,/g, "")
    : normalized;
  const number = Number(clean);
  return Number.isFinite(number) ? number : null;
}

function quoteCsvCell(value) {
  const text = String(value ?? "");
  return /[",\n\r]/.test(text)
    ? `"${text.replace(/"/g, '""')}"`
    : text;
}

function normalizeHeaders(headers) {
  const seen = new Map();
  return headers.map((header, index) => {
    let name = String(header ?? "").trim() || `列${index + 1}`;
    const count = (seen.get(name) || 0) + 1;
    seen.set(name, count);
    if (count > 1) name = `${name} (${count})`;
    return name;
  });
}

export function parseCsv(text) {
  const source = String(text ?? "").replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      quoted = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && source[i + 1] === "\n") i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  while (
    rows.length > 0 &&
    rows[rows.length - 1].every((cell) => String(cell).trim() === "")
  ) {
    rows.pop();
  }

  if (rows.length === 0) {
    return {
      columns: ["类别", "数值 X", "数值 Y", "权重"],
      rows: [],
    };
  }

  const first = rows[0];
  const firstHasText = first.some(
    (cell) =>
      String(cell).trim() !== "" && tryNumber(cell) === null,
  );
  const width = Math.max(...rows.map((item) => item.length));
  const hasHeader = firstHasText;
  const headerSource = hasHeader
    ? Array.from({ length: width }, (_, index) => String(first[index] ?? ""))
    : Array.from({ length: width }, (_, index) => `列${index + 1}`);
  const columns = normalizeHeaders(headerSource);
  const dataRows = (hasHeader ? rows.slice(1) : rows).map((item) => {
    const next = Array.from({ length: columns.length }, (_, index) =>
      String(item[index] ?? ""),
    );
    return next;
  });

  if (columns.length === 0) {
    columns.push("列1");
  }

  return { columns, rows: dataRows };
}

export class DataSet {
  constructor(columns = [], rows = []) {
    this.columns = [...columns];
    this.rows = rows.map((row) =>
      Array.from({ length: this.columns.length }, (_, index) =>
        String(row[index] ?? ""),
      ),
    );
  }

  static fromCsv(text) {
    const parsed = parseCsv(text);
    return new DataSet(parsed.columns, parsed.rows);
  }

  static demo() {
    return new DataSet(
      ["类别", "数值 X", "数值 Y", "权重"],
      [
        ["A", "10", "12", "1"],
        ["B", "14", "18", "1"],
        ["C", "12", "15", "2"],
        ["D", "18", "21", "1"],
        ["E", "16", "19", "1"],
        ["F", "20", "25", "1"],
      ],
    );
  }

  get rowCount() {
    return this.rows.length;
  }

  get columnCount() {
    return this.columns.length;
  }

  getCell(rowIndex, columnIndex) {
    return this.rows[rowIndex]?.[columnIndex] ?? "";
  }

  setCell(rowIndex, columnIndex, value) {
    while (this.rows.length <= rowIndex) {
      this.addRow();
    }
    while (this.columns.length <= columnIndex) {
      this.addColumn(`列${this.columns.length + 1}`);
    }
    this.rows[rowIndex][columnIndex] = String(value ?? "");
  }

  addRow(index = this.rows.length) {
    const position = Math.max(0, Math.min(index, this.rows.length));
    this.rows.splice(
      position,
      0,
      Array.from({ length: this.columns.length }, () => ""),
    );
  }

  removeRow(index) {
    if (index < 0 || index >= this.rows.length) return;
    this.rows.splice(index, 1);
  }

  addColumn(name = `列${this.columns.length + 1}`, index = this.columns.length) {
    const position = Math.max(0, Math.min(index, this.columns.length));
    this.columns.splice(position, 0, name);
    for (const row of this.rows) {
      row.splice(position, 0, "");
    }
  }

  removeColumn(index) {
    if (index < 0 || index >= this.columns.length) return;
    this.columns.splice(index, 1);
    for (const row of this.rows) row.splice(index, 1);
  }

  renameColumn(index, name) {
    if (index < 0 || index >= this.columns.length) return;
    this.columns[index] = String(name ?? "").trim() || `列${index + 1}`;
  }

  numericColumnIndexes() {
    return this.columns
      .map((_, index) => index)
      .filter((index) =>
        this.rows.some(
          (row) => tryNumber(row[index]) !== null,
        ),
      );
  }

  getColumnValues(columnIndex) {
    return this.rows.map((row, rowIndex) => ({
      rowIndex,
      value: tryNumber(row[columnIndex]),
    }));
  }

  getPairedValues(xIndex, yIndex) {
    const points = [];
    for (let index = 0; index < this.rows.length; index += 1) {
      const x = tryNumber(this.rows[index][xIndex]);
      const y = tryNumber(this.rows[index][yIndex]);
      if (x !== null && y !== null) points.push({ x, y, rowIndex: index });
    }
    return points;
  }

  toCsv() {
    const lines = [
      this.columns.map(quoteCsvCell).join(","),
      ...this.rows.map((row) =>
        row.map(quoteCsvCell).join(","),
      ),
    ];
    return lines.join("\n");
  }
}

/* -------------------------------- 描述统计 -------------------------------- */

export function quantileSorted(sorted, probability) {
  if (sorted.length === 0) return null;
  const p = Math.max(0, Math.min(1, probability));
  const position = (sorted.length - 1) * p;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  if (lower === upper) return sorted[lower];
  const fraction = position - lower;
  return sorted[lower] * (1 - fraction) + sorted[upper] * fraction;
}

export function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return quantileSorted(sorted, 0.5);
}

export function modes(values) {
  if (values.length === 0) return [];
  const counts = new Map();
  for (const value of values) {
    const key = String(value);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const maxCount = Math.max(...counts.values());
  if (maxCount <= 1) return [];
  const result = [];
  for (const [key, count] of counts) {
    if (count === maxCount) result.push(Number(key));
  }
  return result.sort((a, b) => a - b);
}

export function calculateStatistics(
  values,
  weights = null,
  options = {},
) {
  const cleanValues = values.filter((value) => Number.isFinite(value));
  const n = cleanValues.length;
  const percentile = Math.max(
    0,
    Math.min(100, Number(options.percentile) || 90),
  );
  const varianceMode =
    options.varianceMode === "population" ? "population" : "sample";

  if (n === 0) {
    return {
      count: 0,
      sum: 0,
      mean: null,
      weightedMean: null,
      median: null,
      modes: [],
      min: null,
      max: null,
      range: null,
      variance: null,
      sampleVariance: null,
      populationVariance: null,
      standardDeviation: null,
      q1: null,
      q2: null,
      q3: null,
      iqr: null,
      percentile: null,
      percentileLabel: percentile,
      meanAbsoluteDeviation: null,
      sumSquaredDeviations: null,
      weightSum: null,
      weightedVariance: null,
      varianceMode,
    };
  }

  const sorted = [...cleanValues].sort((a, b) => a - b);
  const sum = cleanValues.reduce((total, value) => total + value, 0);
  const mean = sum / n;
  const q1 = quantileSorted(sorted, 0.25);
  const q2 = quantileSorted(sorted, 0.5);
  const q3 = quantileSorted(sorted, 0.75);
  const sampleVariance =
    n > 1
      ? cleanValues.reduce(
          (total, value) => total + (value - mean) ** 2,
          0,
        ) /
        (n - 1)
      : null;
  const populationVariance =
    cleanValues.reduce(
      (total, value) => total + (value - mean) ** 2,
      0,
    ) / n;
  const variance =
    varianceMode === "population"
      ? populationVariance
      : sampleVariance;

  let weightSum = null;
  let weightedMean = null;
  let weightedVariance = null;
  if (weights && weights.some((weight) => weight !== null)) {
    let totalWeight = 0;
    let weightedSum = 0;
    for (let index = 0; index < cleanValues.length; index += 1) {
      const weight = weights[index] ?? 1;
      if (!Number.isFinite(weight) || weight < 0) continue;
      totalWeight += weight;
      weightedSum += cleanValues[index] * weight;
    }
    if (totalWeight > 0) {
      weightSum = totalWeight;
      weightedMean = weightedSum / totalWeight;
      weightedVariance =
        cleanValues.reduce((total, value, index) => {
          const weight = weights[index] ?? 1;
          if (!Number.isFinite(weight) || weight < 0) return total;
          return total + weight * (value - weightedMean) ** 2;
        }, 0) / totalWeight;
    }
  }

  return {
    count: n,
    sum,
    mean,
    weightedMean,
    median: q2,
    modes: modes(cleanValues),
    min: sorted[0],
    max: sorted[sorted.length - 1],
    range: sorted[sorted.length - 1] - sorted[0],
    variance,
    sampleVariance,
    populationVariance,
    standardDeviation: variance === null ? null : Math.sqrt(variance),
    q1,
    q2,
    q3,
    iqr: q1 === null || q3 === null ? null : q3 - q1,
    percentile: quantileSorted(sorted, percentile / 100),
    percentileLabel: percentile,
    meanAbsoluteDeviation:
      cleanValues.reduce(
        (total, value) => total + Math.abs(value - mean),
        0,
      ) / n,
    sumSquaredDeviations: cleanValues.reduce(
      (total, value) => total + (value - mean) ** 2,
      0,
    ),
    weightSum,
    weightedVariance,
    varianceMode,
  };
}

export function pearsonCorrelation(points) {
  const n = points.length;
  if (n < 2) return { r: null, n, covariance: null };
  const meanX = points.reduce((sum, point) => sum + point.x, 0) / n;
  const meanY = points.reduce((sum, point) => sum + point.y, 0) / n;
  let covariance = 0;
  let varianceX = 0;
  let varianceY = 0;
  for (const point of points) {
    const dx = point.x - meanX;
    const dy = point.y - meanY;
    covariance += dx * dy;
    varianceX += dx * dx;
    varianceY += dy * dy;
  }
  if (varianceX === 0 || varianceY === 0) {
    return { r: null, n, covariance: null };
  }
  return {
    r: covariance / Math.sqrt(varianceX * varianceY),
    n,
    covariance: covariance / (n - 1),
  };
}

/* -------------------------------- 时间序列 -------------------------------- */

const PERIOD_PATTERNS = [
  {
    regex: /^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/,
    parse: (match) => ({
      year: Number(match[1]),
      month: Number(match[2]),
      day: Number(match[3]),
      level: "day",
    }),
  },
  {
    regex: /^(\d{4})[-/.年](\d{1,2})月?$/,
    parse: (match) => ({
      year: Number(match[1]),
      month: Number(match[2]),
      level: "month",
    }),
  },
  {
    regex: /^(\d{4})\s*[-/]?\s*[Qq]([1-4])$/,
    parse: (match) => ({
      year: Number(match[1]),
      quarter: Number(match[2]),
      level: "quarter",
    }),
  },
  {
    regex: /^(\d{4})\s*年?\s*第?([1-4])季度$/,
    parse: (match) => ({
      year: Number(match[1]),
      quarter: Number(match[2]),
      level: "quarter",
    }),
  },
  {
    regex: /^(\d{4})$/,
    parse: (match) => ({
      year: Number(match[1]),
      level: "year",
    }),
  },
];

function isValidPeriod(period) {
  if (!period) return false;
  if (period.level === "year") return period.year >= 1;
  if (period.level === "quarter") {
    return period.quarter >= 1 && period.quarter <= 4;
  }
  if (period.level === "month") {
    return period.month >= 1 && period.month <= 12;
  }
  if (period.level === "day") {
    if (
      period.month < 1 ||
      period.month > 12 ||
      period.day < 1 ||
      period.day > 31
    ) {
      return false;
    }
    const date = new Date(
      Date.UTC(period.year, period.month - 1, period.day),
    );
    return (
      date.getUTCFullYear() === period.year &&
      date.getUTCMonth() === period.month - 1 &&
      date.getUTCDate() === period.day
    );
  }
  return false;
}

export function parsePeriodLabel(label) {
  const text = String(label ?? "").trim();
  if (!text) return null;
  for (const pattern of PERIOD_PATTERNS) {
    const match = text.match(pattern.regex);
    if (match) {
      const period = pattern.parse(match);
      if (isValidPeriod(period)) return period;
    }
  }
  return null;
}

function periodKey(period) {
  if (!period) return null;
  if (period.level === "day") {
    return period.year * 10000 + period.month * 100 + period.day;
  }
  if (period.level === "month") {
    return period.year * 10000 + period.month * 100;
  }
  if (period.level === "quarter") {
    return period.year * 10000 + period.quarter * 100;
  }
  return period.year * 10000;
}

function samePeriodPreviousYear(period, previous) {
  if (!period || !previous) return false;
  if (period.level !== previous.level) return false;
  if (previous.year !== period.year - 1) return false;
  if (period.level === "year") return true;
  if (period.level === "quarter") {
    return period.quarter === previous.quarter;
  }
  if (period.level === "month") {
    return period.month === previous.month;
  }
  return (
    period.month === previous.month && period.day === previous.day
  );
}

function growthRate(current, previous) {
  if (
    !Number.isFinite(current) ||
    !Number.isFinite(previous) ||
    previous === 0
  ) {
    return null;
  }
  return ((current - previous) / Math.abs(previous)) * 100;
}

export function computeGrowthSeries(dataset, valueIndex, labelIndex) {
  const rows = dataset.rows
    .map((row, rowIndex) => ({
      rowIndex,
      label:
        labelIndex === null || labelIndex === undefined
          ? String(rowIndex + 1)
          : String(row[labelIndex] ?? ""),
      value: tryNumber(row[valueIndex]),
      period:
        labelIndex === null || labelIndex === undefined
          ? null
          : parsePeriodLabel(row[labelIndex]),
    }))
    .filter((row) => row.value !== null);

  if (rows.length === 0) {
    return {
      hasLabels: false,
      hasYearOverYear: false,
      series: [],
      latest: null,
    };
  }

  const allParsed = rows.every((row) => row.period);
  if (allParsed) {
    rows.sort((a, b) => periodKey(a.period) - periodKey(b.period));
  }

  const series = rows.map((row, index) => {
    const previous = rows[index - 1];
    const yearAgo = allParsed
      ? rows.find((candidate) =>
          samePeriodPreviousYear(row.period, candidate.period),
        )
      : null;
    return {
      ...row,
      monthOverMonth: previous
        ? growthRate(row.value, previous.value)
        : null,
      yearOverYear: yearAgo
        ? growthRate(row.value, yearAgo.value)
        : null,
    };
  });

  const latest = series.filter(
    (row) =>
      row.monthOverMonth !== null || row.yearOverYear !== null,
  ).at(-1);

  return {
    hasLabels: labelIndex !== null && labelIndex !== undefined,
    hasYearOverYear: series.some((row) => row.yearOverYear !== null),
    series,
    latest: latest || null,
  };
}

/* --------------------------------- 图表数据 -------------------------------- */

export function buildHistogram(values, binCount = 8) {
  const clean = values.filter((value) => Number.isFinite(value));
  if (clean.length === 0) return [];
  const min = Math.min(...clean);
  const max = Math.max(...clean);
  const count = Math.max(1, Math.min(50, Math.round(binCount) || 8));

  if (min === max) {
    const half = Math.max(0.5, Math.abs(min) * 0.05);
    return [
      {
        start: min - half,
        end: max + half,
        count: clean.length,
      },
    ];
  }

  const width = (max - min) / count;
  const bins = Array.from({ length: count }, (_, index) => ({
    start: min + index * width,
    end: min + (index + 1) * width,
    count: 0,
  }));
  for (const value of clean) {
    const index = Math.min(
      count - 1,
      Math.max(0, Math.floor((value - min) / width)),
    );
    bins[index].count += 1;
  }
  return bins;
}

export function buildBoxPlot(values) {
  const clean = values
    .filter((value) => Number.isFinite(value))
    .sort((a, b) => a - b);
  if (clean.length === 0) return null;

  const q1 = quantileSorted(clean, 0.25);
  const medianValue = quantileSorted(clean, 0.5);
  const q3 = quantileSorted(clean, 0.75);
  const iqr = q3 - q1;
  const lowerFence = q1 - 1.5 * iqr;
  const upperFence = q3 + 1.5 * iqr;
  const inside = clean.filter(
    (value) => value >= lowerFence && value <= upperFence,
  );
  return {
    min: clean[0],
    lowerWhisker: inside.length ? inside[0] : clean[0],
    q1,
    median: medianValue,
    q3,
    upperWhisker: inside.length
      ? inside[inside.length - 1]
      : clean[clean.length - 1],
    max: clean[clean.length - 1],
    iqr,
    outliers: clean.filter(
      (value) => value < lowerFence || value > upperFence,
    ),
  };
}

/* --------------------------------- 曲线拟合 -------------------------------- */

function solveLinearSystem(matrix, vector) {
  const size = vector.length;
  const a = matrix.map((row, index) => [...row, vector[index]]);

  for (let column = 0; column < size; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < size; row += 1) {
      if (Math.abs(a[row][column]) > Math.abs(a[pivot][column])) {
        pivot = row;
      }
    }
    if (Math.abs(a[pivot][column]) < 1e-12) return null;
    if (pivot !== column) {
      [a[column], a[pivot]] = [a[pivot], a[column]];
    }
    const divisor = a[column][column];
    for (let col = column; col <= size; col += 1) {
      a[column][col] /= divisor;
    }
    for (let row = 0; row < size; row += 1) {
      if (row === column) continue;
      const factor = a[row][column];
      if (factor === 0) continue;
      for (let col = column; col <= size; col += 1) {
        a[row][col] -= factor * a[column][col];
      }
    }
  }

  return a.map((row) => row[size]);
}

function calculateR2(points, predict) {
  if (points.length < 2) return null;
  const meanY =
    points.reduce((sum, point) => sum + point.y, 0) / points.length;
  let ssTotal = 0;
  let ssResidual = 0;
  for (const point of points) {
    const prediction = predict(point.x);
    if (!Number.isFinite(prediction)) return null;
    ssTotal += (point.y - meanY) ** 2;
    ssResidual += (point.y - prediction) ** 2;
  }
  if (ssTotal === 0) return ssResidual === 0 ? 1 : 0;
  return 1 - ssResidual / ssTotal;
}

function coefficientText(value) {
  if (!Number.isFinite(value)) return "0";
  const rounded = Number(value.toFixed(6));
  if (rounded === 0) return "0";
  if (Math.abs(rounded) >= 1e5 || Math.abs(rounded) < 1e-4) {
    return rounded.toExponential(4).replace("e+", "e");
  }
  return String(rounded);
}

function linearEquation(slope, intercept) {
  const sign = intercept < 0 ? "−" : "+";
  return `y = ${coefficientText(slope)}x ${sign} ${coefficientText(
    Math.abs(intercept),
  )}`;
}

export function fitTrend(points, type = "linear") {
  const clean = points.filter(
    (point) =>
      Number.isFinite(point.x) && Number.isFinite(point.y),
  );
  if (clean.length < 2) {
    return { ok: false, message: "至少需要两个有效数据点。" };
  }

  if (type === "exponential") {
    if (clean.some((point) => point.y <= 0)) {
      return {
        ok: false,
        message: "指数拟合要求所有 y 值大于 0。",
      };
    }
    const transformed = clean.map((point) => ({
      x: point.x,
      y: Math.log(point.y),
    }));
    const linear = fitTrend(transformed, "linear");
    if (!linear.ok) return linear;
    const a = Math.exp(linear.coefficients[0]);
    const b = linear.coefficients[1];
    const predict = (x) => a * Math.exp(b * x);
    return {
      ok: true,
      type,
      predict,
      r2: calculateR2(clean, predict),
      equation:
        b === 0
          ? `y = ${coefficientText(a)}`
          : `y = ${coefficientText(a)} e^{${coefficientText(b)}x}`,
    };
  }

  if (type === "logarithmic") {
    if (clean.some((point) => point.x <= 0)) {
      return {
        ok: false,
        message: "对数拟合要求所有 x 值大于 0。",
      };
    }
    const transformed = clean.map((point) => ({
      x: Math.log(point.x),
      y: point.y,
    }));
    const linear = fitTrend(transformed, "linear");
    if (!linear.ok) return linear;
    const predict = (x) =>
      linear.coefficients[0] + linear.coefficients[1] * Math.log(x);
    const intercept = linear.coefficients[0];
    const slope = linear.coefficients[1];
    const sign = slope >= 0 ? "+" : "−";
    return {
      ok: true,
      type,
      predict,
      r2: calculateR2(clean, predict),
      equation: `y = ${coefficientText(intercept)} ${sign} ${coefficientText(
        Math.abs(slope),
      )} ln(x)`,
    };
  }

  const degree =
    type === "quadratic" ? 2 : type === "cubic" ? 3 : 1;
  const size = degree + 1;
  const pointCount = clean.length;
  const meanX =
    clean.reduce((total, point) => total + point.x, 0) / pointCount;
  let maxDelta = 0;
  for (const point of clean) {
    maxDelta = Math.max(maxDelta, Math.abs(point.x - meanX));
  }
  if (!(maxDelta > 1e-12)) {
    return {
      ok: false,
      message: "数据点不足或过于集中，无法完成拟合。",
    };
  }
  const scaleX = maxDelta;
  const normalized = clean.map((point) => ({
    u: (point.x - meanX) / scaleX,
    y: point.y,
  }));

  const matrix = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => 0),
  );
  const vector = Array.from({ length: size }, () => 0);
  for (const point of normalized) {
    for (let row = 0; row < size; row += 1) {
      vector[row] += point.y * point.u ** row;
      for (let column = 0; column < size; column += 1) {
        matrix[row][column] += point.u ** (row + column);
      }
    }
  }
  const uCoefficients = solveLinearSystem(matrix, vector);
  if (!uCoefficients) {
    return {
      ok: false,
      message: "数据点不足或过于集中，无法完成拟合。",
    };
  }

  // 把关于 u = (x - meanX) / scaleX 的系数展开为关于 x 的系数
  const coefficients = Array.from({ length: size }, () => 0);
  let power = [1];
  for (let k = 0; k < size; k += 1) {
    const factor = uCoefficients[k] / scaleX ** k;
    for (let j = 0; j < power.length; j += 1) {
      coefficients[j] += factor * power[j];
    }
    const nextPower = Array.from({ length: power.length + 1 }, () => 0);
    for (let j = 0; j < power.length; j += 1) {
      nextPower[j] += -meanX * power[j];
      nextPower[j + 1] += power[j];
    }
    power = nextPower;
  }

  const predict = (x) => {
    const u = (x - meanX) / scaleX;
    return uCoefficients.reduce(
      (total, coefficient, index) => total + coefficient * u ** index,
      0,
    );
  };

  let equation;
  if (degree === 1) {
    equation = linearEquation(coefficients[1], coefficients[0]);
  } else {
    const terms = [];
    for (let index = coefficients.length - 1; index >= 0; index -= 1) {
      const coefficient = coefficients[index];
      const formatted = coefficientText(Math.abs(coefficient));
      if (formatted === "0") continue;
      const powerText =
        index === 0 ? "" : index === 1 ? "x" : `x^${index}`;
      const coefficientOut =
        formatted === "1" && powerText ? "" : formatted;
      const sign = terms.length === 0 ? "" : coefficient < 0 ? " − " : " + ";
      terms.push(`${sign}${coefficientOut}${powerText}`);
    }
    equation = `y = ${terms.join("") || "0"}`;
  }

  return {
    ok: true,
    type,
    predict,
    r2: calculateR2(clean, predict),
    equation,
    coefficients,
  };
}
