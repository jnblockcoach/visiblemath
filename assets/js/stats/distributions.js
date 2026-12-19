/**
 * 常见离散 / 连续概率分布及其数值计算。
 * 部分特殊函数采用 Numerical Recipes 中的级数和连分式近似。
 */

const EPS = 3e-12;
const FPMIN = 1e-300;
const MAX_ITERATIONS = 240;
const SQRT2 = Math.SQRT2;
const SQRT2PI = Math.sqrt(2 * Math.PI);

const LANCZOS_COEFFICIENTS = [
  0.99999999999980993,
  676.5203681218851,
  -1259.1392167224028,
  771.32342877765313,
  -176.61502916214059,
  12.507343278686905,
  -0.13857109526572012,
  9.9843695780195716e-6,
  1.5056327351493116e-7,
];

export function logGamma(z) {
  if (!(z > 0)) return NaN;
  if (z < 0.5) {
    return (
      Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z)
    );
  }
  const x = z - 1;
  let sum = LANCZOS_COEFFICIENTS[0];
  for (let index = 1; index < LANCZOS_COEFFICIENTS.length; index += 1) {
    sum += LANCZOS_COEFFICIENTS[index] / (x + index);
  }
  const t = x + 7.5;
  return (
    0.5 * Math.log(2 * Math.PI) +
    (x + 0.5) * Math.log(t) -
    t +
    Math.log(sum)
  );
}

export function gammaFn(z) {
  return Math.exp(logGamma(z));
}

export function erf(x) {
  return 1 - erfc(x);
}

/** Numerical Recipes erfc 近似，绝对误差约 1e-7。 */
export function erfc(x) {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const result =
    t *
    Math.exp(
      -z * z -
        1.26551223 +
        t *
          (1.00002368 +
            t *
              (0.37409196 +
                t *
                  (0.09678418 +
                    t *
                      (-0.18628806 +
                        t *
                          (0.27886807 +
                            t *
                              (-1.13520398 +
                                t *
                                  (1.48851587 +
                                    t * (-0.82215223 + t * 0.17087277)))))))),
    );
  return x >= 0 ? result : 2 - result;
}

function regularizedGammaSeries(a, x) {
  let sum = 1 / a;
  let term = sum;
  let denominator = a;
  for (let iteration = 0; iteration < MAX_ITERATIONS; iteration += 1) {
    denominator += 1;
    term *= x / denominator;
    sum += term;
    if (Math.abs(term) < Math.abs(sum) * EPS) break;
  }
  return (
    sum *
    Math.exp(-x + a * Math.log(x) - logGamma(a))
  );
}

function regularizedGammaContinuedFraction(a, x) {
  let b = x + 1 - a;
  let c = 1 / FPMIN;
  let d = 1 / b;
  let h = d;
  for (let iteration = 1; iteration <= MAX_ITERATIONS; iteration += 1) {
    const an = -iteration * (iteration - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = b + an / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < EPS) break;
  }
  return (
    Math.exp(-x + a * Math.log(x) - logGamma(a)) * h
  );
}

export function regularizedGammaP(a, x) {
  if (!(a > 0) || x < 0) return NaN;
  if (x === 0) return 0;
  if (x === Infinity) return 1;
  if (x < a + 1) return regularizedGammaSeries(a, x);
  return 1 - regularizedGammaContinuedFraction(a, x);
}

export function regularizedGammaQ(a, x) {
  if (!(a > 0) || x < 0) return NaN;
  if (x === 0) return 1;
  if (x === Infinity) return 0;
  if (x < a + 1) return 1 - regularizedGammaSeries(a, x);
  return regularizedGammaContinuedFraction(a, x);
}

function betaContinuedFraction(a, b, x) {
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;

  for (let m = 1; m <= MAX_ITERATIONS; m += 1) {
    const m2 = 2 * m;
    let aa =
      (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;

    aa =
      (-(a + m) * (qab + m) * x) /
      ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < EPS) break;
  }
  return h;
}

export function regularizedBeta(a, b, x) {
  if (!(a > 0) || !(b > 0) || x < 0 || x > 1) return NaN;
  if (x === 0) return 0;
  if (x === 1) return 1;
  const factor = Math.exp(
    logGamma(a + b) -
      logGamma(a) -
      logGamma(b) +
      a * Math.log(x) +
      b * Math.log(1 - x),
  );
  if (x < (a + 1) / (a + b + 2)) {
    return (factor * betaContinuedFraction(a, b, x)) / a;
  }
  return (
    1 -
    (factor * betaContinuedFraction(b, a, 1 - x)) / b
  );
}

export function logChoose(n, k) {
  if (!Number.isInteger(n) || !Number.isInteger(k)) return -Infinity;
  if (k < 0 || k > n) return -Infinity;
  return logGamma(n + 1) - logGamma(k + 1) - logGamma(n - k + 1);
}

function bernoulliPmf(k, { p }) {
  if (k === 0) return 1 - p;
  if (k === 1) return p;
  return 0;
}

function bernoulliCdf(x, { p }) {
  if (x < 0) return 0;
  if (x < 1) return 1 - p;
  return 1;
}

function binomialPmf(k, { n, p }) {
  if (!Number.isInteger(k) || k < 0 || k > n) return 0;
  if (p === 0) return k === 0 ? 1 : 0;
  if (p === 1) return k === n ? 1 : 0;
  return Math.exp(
    logChoose(n, k) +
      k * Math.log(p) +
      (n - k) * Math.log(1 - p),
  );
}

function binomialCdf(x, { n, p }) {
  if (x === Infinity) return 1;
  if (x === -Infinity) return 0;
  if (x < 0) return 0;
  if (x >= n) return 1;
  const k = Math.floor(x);
  return regularizedBeta(n - k, k + 1, 1 - p);
}

function poissonPmf(k, { lambda }) {
  if (!Number.isInteger(k) || k < 0) return 0;
  return Math.exp(
    -lambda + k * Math.log(lambda) - logGamma(k + 1),
  );
}

function poissonCdf(x, { lambda }) {
  if (x === Infinity) return 1;
  if (x === -Infinity) return 0;
  if (x < 0) return 0;
  const k = Math.floor(x);
  return regularizedGammaQ(k + 1, lambda);
}

function geometricPmf(k, { p }) {
  if (!Number.isInteger(k) || k < 1) return 0;
  if (p === 1) return k === 1 ? 1 : 0;
  return (1 - p) ** (k - 1) * p;
}

function geometricCdf(x, { p }) {
  if (x === -Infinity) return 0;
  if (x === Infinity) return 1;
  if (x < 1) return 0;
  if (p === 1) return 1;
  return 1 - (1 - p) ** Math.floor(x);
}

function hypergeometricSupport({ N, K, n }) {
  return {
    min: Math.max(0, n - (N - K)),
    max: Math.min(n, K),
  };
}

function hypergeometricPmf(k, { N, K, n }) {
  const { min, max } = hypergeometricSupport({ N, K, n });
  if (!Number.isInteger(k) || k < min || k > max) return 0;
  return Math.exp(
    logChoose(K, k) +
      logChoose(N - K, n - k) -
      logChoose(N, n),
  );
}

function hypergeometricCdf(x, params) {
  const { min, max } = hypergeometricSupport(params);
  if (x < min) return 0;
  if (x >= max) return 1;
  let total = 0;
  for (let k = min; k <= Math.floor(x); k += 1) {
    total += hypergeometricPmf(k, params);
  }
  return Math.min(1, Math.max(0, total));
}

function uniformPdf(x, { a, b }) {
  return x >= a && x <= b ? 1 / (b - a) : 0;
}

function uniformCdf(x, { a, b }) {
  if (x === Infinity) return 1;
  if (x === -Infinity) return 0;
  return Math.min(1, Math.max(0, (x - a) / (b - a)));
}

function normalPdf(x, { mu, sigma }) {
  const z = (x - mu) / sigma;
  return Math.exp(-0.5 * z * z) / (sigma * SQRT2PI);
}

function normalCdf(x, { mu, sigma }) {
  return 0.5 * (1 + erf((x - mu) / (sigma * SQRT2)));
}

function exponentialPdf(x, { lambda }) {
  return x >= 0 ? lambda * Math.exp(-lambda * x) : 0;
}

function exponentialCdf(x, { lambda }) {
  if (x === Infinity) return 1;
  if (x === -Infinity) return 0;
  return x <= 0 ? 0 : 1 - Math.exp(-lambda * x);
}

function chiSquarePdf(x, { df }) {
  if (x < 0) return 0;
  if (x === 0) {
    if (df < 2) return Infinity;
    if (df === 2) return 0.5;
    return 0;
  }
  return Math.exp(
    (df / 2 - 1) * Math.log(x) -
      x / 2 -
      (df / 2) * Math.log(2) -
      logGamma(df / 2),
  );
}

function chiSquareCdf(x, { df }) {
  if (x === Infinity) return 1;
  if (x <= 0) return 0;
  return regularizedGammaP(df / 2, x / 2);
}

function studentTPdf(x, { df }) {
  return Math.exp(
    logGamma((df + 1) / 2) -
      logGamma(df / 2) -
      0.5 * Math.log(df * Math.PI) -
      ((df + 1) / 2) * Math.log(1 + (x * x) / df),
  );
}

function studentTCdf(x, { df }) {
  const ratio = df / (df + x * x);
  const beta = regularizedBeta(df / 2, 0.5, ratio);
  return x >= 0 ? 1 - 0.5 * beta : 0.5 * beta;
}

function fPdf(x, { d1, d2 }) {
  if (x < 0) return 0;
  if (x === 0) return d1 <= 2 ? Infinity : 0;
  return Math.exp(
    logGamma((d1 + d2) / 2) -
      logGamma(d1 / 2) -
      logGamma(d2 / 2) +
      (d1 / 2) * Math.log(d1) +
      (d2 / 2) * Math.log(d2) +
      (d1 / 2 - 1) * Math.log(x) -
      ((d1 + d2) / 2) * Math.log(d2 + d1 * x),
  );
}

function fCdf(x, { d1, d2 }) {
  if (x === Infinity) return 1;
  if (x <= 0) return 0;
  return regularizedBeta(
    d1 / 2,
    d2 / 2,
    (d1 * x) / (d1 * x + d2),
  );
}

function binomialChartRange({ n, p }) {
  if (p <= 0) return { min: 0, max: Math.min(n, 10) };
  if (p >= 1) {
    return { min: Math.max(0, n - 10), max: n };
  }
  if (n <= 200) return { min: 0, max: n };
  const mean = n * p;
  const deviation = Math.sqrt(Math.max(1e-9, n * p * (1 - p)));
  const min = Math.max(0, Math.floor(mean - 6 * deviation));
  const max = Math.min(n, Math.ceil(mean + 6 * deviation));
  return max > min ? { min, max } : { min: 0, max: n };
}

function poissonChartRange({ lambda }) {
  const mean = lambda;
  const deviation = Math.sqrt(lambda);
  let min = 0;
  let max = Math.max(6, Math.ceil(mean + 7 * deviation + 4));
  if (max - min > 300) {
    min = Math.max(0, Math.floor(mean - 6 * deviation));
    max = Math.ceil(mean + 6 * deviation);
  }
  return { min, max };
}

function geometricChartRange({ p }) {
  if (p >= 1) return { min: 1, max: 5 };
  const max = Math.max(
    10,
    Math.min(
      500,
      Math.ceil(Math.log(0.001) / Math.log(1 - p)) + 2,
    ),
  );
  return { min: 1, max };
}

function hypergeometricChartRange(params) {
  const { min, max } = hypergeometricSupport(params);
  if (max - min <= 200) return { min, max };
  const mean = (params.n * params.K) / params.N;
  const low = Math.max(min, Math.floor(mean - 30));
  const high = Math.min(max, Math.ceil(mean + 30));
  return { min: low, max: high };
}

function normalChartRange({ mu, sigma }) {
  return {
    min: mu - 3.8 * sigma,
    max: mu + 3.8 * sigma,
  };
}

function exponentialChartRange({ lambda }) {
  return { min: 0, max: -Math.log(0.0005) / lambda };
}

function chiSquareChartRange({ df }) {
  return { min: 0, max: chiSquareQuantile(df, 0.9995) };
}

function studentTChartRange({ df }) {
  return {
    min: -studentTQuantile(df, 0.9995),
    max: studentTQuantile(df, 0.9995),
  };
}

function fChartRange({ d1, d2 }) {
  return { min: 0, max: fQuantile(d1, d2, 0.999) };
}

export const DISTRIBUTIONS = Object.freeze([
  {
    id: "bernoulli",
    name: "0-1 分布（伯努利分布）",
    shortName: "伯努利",
    type: "discrete",
    params: [
      {
        key: "p",
        label: "成功概率 p",
        default: 0.5,
        min: 0,
        max: 1,
        step: 0.01,
      },
    ],
    support: () => ({ min: 0, max: 1 }),
    mean: ({ p }) => p,
    variance: ({ p }) => p * (1 - p),
    pmf: bernoulliPmf,
    cdf: bernoulliCdf,
    chartRange: () => ({ min: 0, max: 1 }),
    supportText: () => "k = 0, 1",
  },
  {
    id: "binomial",
    name: "二项分布",
    shortName: "二项",
    type: "discrete",
    params: [
      {
        key: "n",
        label: "试验次数 n",
        default: 10,
        min: 0,
        max: 10000,
        step: 1,
        integer: true,
      },
      {
        key: "p",
        label: "成功概率 p",
        default: 0.5,
        min: 0,
        max: 1,
        step: 0.01,
      },
    ],
    support: ({ n }) => ({ min: 0, max: n }),
    mean: ({ n, p }) => n * p,
    variance: ({ n, p }) => n * p * (1 - p),
    pmf: binomialPmf,
    cdf: binomialCdf,
    chartRange: binomialChartRange,
    supportText: ({ n }) => `k = 0, 1, …, ${n}`,
  },
  {
    id: "poisson",
    name: "泊松分布",
    shortName: "泊松",
    type: "discrete",
    params: [
      {
        key: "lambda",
        label: "平均发生率 λ",
        default: 3,
        min: 0.0001,
        max: 1000,
        step: 0.1,
      },
    ],
    support: () => ({ min: 0, max: null }),
    mean: ({ lambda }) => lambda,
    variance: ({ lambda }) => lambda,
    pmf: poissonPmf,
    cdf: poissonCdf,
    chartRange: poissonChartRange,
    supportText: () => "k = 0, 1, 2, …",
  },
  {
    id: "geometric",
    name: "几何分布",
    shortName: "几何",
    type: "discrete",
    params: [
      {
        key: "p",
        label: "单次成功概率 p",
        default: 0.3,
        min: 0.0001,
        max: 1,
        step: 0.01,
      },
    ],
    support: () => ({ min: 1, max: null }),
    mean: ({ p }) => 1 / p,
    variance: ({ p }) => (1 - p) / (p * p),
    pmf: geometricPmf,
    cdf: geometricCdf,
    chartRange: geometricChartRange,
    supportText: () => "k = 1, 2, 3, …（首次成功所需试验次数）",
  },
  {
    id: "hypergeometric",
    name: "超几何分布",
    shortName: "超几何",
    type: "discrete",
    params: [
      {
        key: "N",
        label: "总体容量 N",
        default: 20,
        min: 1,
        max: 10000,
        step: 1,
        integer: true,
      },
      {
        key: "K",
        label: "总体中成功数 K",
        default: 7,
        min: 0,
        max: 10000,
        step: 1,
        integer: true,
      },
      {
        key: "n",
        label: "抽取数量 n",
        default: 5,
        min: 0,
        max: 10000,
        step: 1,
        integer: true,
      },
    ],
    support: hypergeometricSupport,
    mean: ({ N, K, n }) => (n * K) / N,
    variance: ({ N, K, n }) => {
      if (N <= 1) return 0;
      return (
        n *
        (K / N) *
        (1 - K / N) *
        ((N - n) / (N - 1))
      );
    },
    pmf: hypergeometricPmf,
    cdf: hypergeometricCdf,
    chartRange: hypergeometricChartRange,
    supportText: ({ N, K, n }) => {
      const { min, max } = hypergeometricSupport({ N, K, n });
      return `k = ${min}, …, ${max}`;
    },
    validate: ({ N, K, n }) => {
      const errors = [];
      if (K > N) errors.push({ key: "K", message: "K 不能大于 N" });
      if (n > N) errors.push({ key: "n", message: "n 不能大于 N" });
      return errors;
    },
  },
  {
    id: "uniform",
    name: "均匀分布",
    shortName: "均匀",
    type: "continuous",
    params: [
      {
        key: "a",
        label: "下界 a",
        default: 0,
        step: "any",
      },
      {
        key: "b",
        label: "上界 b",
        default: 1,
        step: "any",
      },
    ],
    support: ({ a, b }) => ({ min: a, max: b }),
    mean: ({ a, b }) => (a + b) / 2,
    variance: ({ a, b }) => (b - a) ** 2 / 12,
    pdf: uniformPdf,
    cdf: uniformCdf,
    chartRange: ({ a, b }) => ({ min: a, max: b }),
    supportText: ({ a, b }) => `[${a}, ${b}]`,
    validate: ({ a, b }) =>
      a < b
        ? []
        : [{ key: "b", message: "需要满足 a < b" }],
  },
  {
    id: "normal",
    name: "正态分布",
    shortName: "正态",
    type: "continuous",
    params: [
      {
        key: "mu",
        label: "均值 μ",
        default: 0,
        step: "any",
      },
      {
        key: "sigma",
        label: "标准差 σ",
        default: 1,
        min: 0.0001,
        step: "any",
      },
    ],
    support: () => ({ min: null, max: null }),
    mean: ({ mu }) => mu,
    variance: ({ sigma }) => sigma * sigma,
    pdf: normalPdf,
    cdf: normalCdf,
    chartRange: normalChartRange,
    supportText: () => "(-∞, +∞)",
  },
  {
    id: "exponential",
    name: "指数分布",
    shortName: "指数",
    type: "continuous",
    params: [
      {
        key: "lambda",
        label: "率参数 λ",
        default: 1,
        min: 0.0001,
        step: "any",
      },
    ],
    support: () => ({ min: 0, max: null }),
    mean: ({ lambda }) => 1 / lambda,
    variance: ({ lambda }) => 1 / (lambda * lambda),
    pdf: exponentialPdf,
    cdf: exponentialCdf,
    chartRange: exponentialChartRange,
    supportText: () => "[0, +∞)",
  },
  {
    id: "chi-square",
    name: "卡方分布",
    shortName: "卡方",
    type: "continuous",
    params: [
      {
        key: "df",
        label: "自由度 k",
        default: 3,
        min: 0.0001,
        step: "any",
      },
    ],
    support: () => ({ min: 0, max: null }),
    mean: ({ df }) => df,
    variance: ({ df }) => 2 * df,
    pdf: chiSquarePdf,
    cdf: chiSquareCdf,
    chartRange: chiSquareChartRange,
    supportText: () => "[0, +∞)",
  },
  {
    id: "student-t",
    name: "t 分布",
    shortName: "t",
    type: "continuous",
    params: [
      {
        key: "df",
        label: "自由度 ν",
        default: 5,
        min: 0.0001,
        step: "any",
      },
    ],
    support: () => ({ min: null, max: null }),
    mean: ({ df }) => (df > 1 ? 0 : null),
    variance: ({ df }) =>
      df > 2 ? df / (df - 2) : null,
    pdf: studentTPdf,
    cdf: studentTCdf,
    chartRange: studentTChartRange,
    supportText: () => "(-∞, +∞)",
  },
  {
    id: "f",
    name: "F 分布",
    shortName: "F",
    type: "continuous",
    params: [
      {
        key: "d1",
        label: "分子自由度 d₁",
        default: 5,
        min: 0.0001,
        step: "any",
      },
      {
        key: "d2",
        label: "分母自由度 d₂",
        default: 10,
        min: 0.0001,
        step: "any",
      },
    ],
    support: () => ({ min: 0, max: null }),
    mean: ({ d2 }) => (d2 > 2 ? d2 / (d2 - 2) : null),
    variance: ({ d1, d2 }) =>
      d2 > 4
        ? (2 * d2 * d2 * (d1 + d2 - 2)) /
          (d1 * (d2 - 2) ** 2 * (d2 - 4))
        : null,
    pdf: fPdf,
    cdf: fCdf,
    chartRange: fChartRange,
    supportText: () => "[0, +∞)",
  },
]);

export const DISTRIBUTION_MAP = new Map(
  DISTRIBUTIONS.map((distribution) => [distribution.id, distribution]),
);

export function getDistribution(id) {
  return DISTRIBUTION_MAP.get(id) || DISTRIBUTIONS[0];
}

export function defaultParams(distribution) {
  return Object.fromEntries(
    distribution.params.map((param) => [param.key, param.default]),
  );
}

export function validateParams(distribution, input) {
  const params = {};
  const errors = [];
  for (const definition of distribution.params) {
    const value = Number(input[definition.key]);
    if (!Number.isFinite(value)) {
      errors.push({
        key: definition.key,
        message: `${definition.label}需要是数值`,
      });
      continue;
    }
    if (definition.integer && !Number.isInteger(value)) {
      errors.push({
        key: definition.key,
        message: `${definition.label}需要是整数`,
      });
      continue;
    }
    if (definition.min !== undefined && value < definition.min) {
      errors.push({
        key: definition.key,
        message: `${definition.label}不能小于 ${definition.min}`,
      });
      continue;
    }
    if (definition.max !== undefined && value > definition.max) {
      errors.push({
        key: definition.key,
        message: `${definition.label}不能大于 ${definition.max}`,
      });
      continue;
    }
    params[definition.key] = value;
  }

  if (errors.length === 0 && distribution.validate) {
    errors.push(...distribution.validate(params));
  }
  return { ok: errors.length === 0, params, errors };
}

export function valueAt(distribution, x, params) {
  if (!Number.isFinite(x)) return 0;
  if (distribution.type === "discrete") {
    return distribution.pmf(x, params);
  }
  return distribution.pdf(x, params);
}

export function cdfAt(distribution, x, params) {
  if (!Number.isFinite(x)) {
    if (x === Infinity) return 1;
    if (x === -Infinity) return 0;
    return 0;
  }
  return Math.min(1, Math.max(0, distribution.cdf(x, params)));
}

export function leftProbability(distribution, x, params) {
  return cdfAt(distribution, x, params);
}

export function rightProbability(distribution, x, params) {
  if (distribution.type === "discrete") {
    const previous = Math.ceil(x) - 1;
    return Math.min(
      1,
      Math.max(0, 1 - cdfAt(distribution, previous, params)),
    );
  }
  return Math.min(1, Math.max(0, 1 - cdfAt(distribution, x, params)));
}

/** 严格左尾概率 P(X < x) */
export function strictLeftProbability(distribution, x, params) {
  if (distribution.type === "discrete") {
    const previous = Math.ceil(x) - 1;
    return cdfAt(distribution, previous, params);
  }
  return cdfAt(distribution, x, params);
}

/** 严格右尾概率 P(X > x) */
export function strictRightProbability(distribution, x, params) {
  if (distribution.type === "discrete") {
    return Math.min(1, Math.max(0, 1 - cdfAt(distribution, x, params)));
  }
  return Math.min(1, Math.max(0, 1 - cdfAt(distribution, x, params)));
}

export function intervalProbability(distribution, a, b, params) {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  if (a > b) return null;
  if (distribution.type === "discrete") {
    const start = Math.ceil(a);
    const end = Math.floor(b);
    if (start > end) return 0;
    return Math.min(
      1,
      Math.max(
        0,
        cdfAt(distribution, end, params) -
          cdfAt(distribution, start - 1, params),
      ),
    );
  }
  return Math.min(
    1,
    Math.max(0, cdfAt(distribution, b, params) - cdfAt(distribution, a, params)),
  );
}

export function probabilityAtPoint(distribution, x, params) {
  if (distribution.type === "discrete") {
    return Math.max(0, Math.min(1, valueAt(distribution, x, params)));
  }
  return valueAt(distribution, x, params);
}

export function inverseCdf(distribution, params, probability) {
  const p = Math.max(0, Math.min(1, probability));
  const support = distribution.support(params);
  let lower = Number.isFinite(support.min) ? support.min : -1;
  let upper = Number.isFinite(support.max) ? support.max : 1;

  if (!Number.isFinite(support.min)) {
    let step = 1;
    while (
      cdfAt(distribution, lower, params) > p &&
      Math.abs(lower) < 1e12
    ) {
      lower -= step;
      step *= 2;
    }
  }
  if (!Number.isFinite(support.max)) {
    let step = 1;
    while (
      cdfAt(distribution, upper, params) < p &&
      Math.abs(upper) < 1e12
    ) {
      upper += step;
      step *= 2;
    }
  }

  if (!(upper > lower)) return lower;
  for (let iteration = 0; iteration < 100; iteration += 1) {
    const middle = (lower + upper) / 2;
    if (cdfAt(distribution, middle, params) < p) {
      lower = middle;
    } else {
      upper = middle;
    }
  }
  return (lower + upper) / 2;
}

export function chiSquareQuantile(df, p) {
  return inverseCdf(
    getDistribution("chi-square"),
    { df },
    p,
  );
}

export function studentTQuantile(df, p) {
  return inverseCdf(
    getDistribution("student-t"),
    { df },
    p,
  );
}

export function fQuantile(d1, d2, p) {
  return inverseCdf(
    getDistribution("f"),
    { d1, d2 },
    p,
  );
}

export function chartRangeFor(distribution, params) {
  const range = distribution.chartRange(params);
  if (distribution.type === "discrete") {
    return {
      min: Math.ceil(range.min),
      max: Math.floor(range.max),
    };
  }
  return range;
}

export function probabilityLabel(distribution) {
  return distribution.type === "discrete" ? "概率" : "概率密度";
}
