/**
 * 安全的数学表达式 / 方程解析器。
 *
 * - 变量 x、y、z 是三维坐标
 * - 小写 e 是自然常数，π 是圆周率
 * - 其余单个拉丁字母 / 希腊字母都是参数
 * - 支持 z = f(x, y) 曲面与 F(x, y, z) = 0 隐式曲面
 * - 没有等号时按 z = 表达式 处理
 * - 表达式被编译成 JS 函数，避免直接 eval 用户输入
 */

import {
  PLOT_VARIABLES,
  isParameterSymbol,
  isGreekSymbol,
  symbolToLatex,
} from "./symbols.js";

export const CONSTANTS = Object.freeze({
  e: Math.E,
  pi: Math.PI,
});

const unaryFns = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  arcsin: Math.asin,
  acos: Math.acos,
  arccos: Math.acos,
  atan: Math.atan,
  arctan: Math.atan,
  sinh: Math.sinh,
  cosh: Math.cosh,
  tanh: Math.tanh,
  asinh: Math.asinh,
  acosh: Math.acosh,
  atanh: Math.atanh,
  sqrt: Math.sqrt,
  cbrt: Math.cbrt,
  abs: Math.abs,
  exp: Math.exp,
  ln: Math.log,
  log: Math.log,
  log10: Math.log10,
  lg: Math.log10,
  log2: Math.log2,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  trunc: Math.trunc,
  sign: Math.sign,
  sgn: Math.sign,
  sec: (x) => 1 / Math.cos(x),
  csc: (x) => 1 / Math.sin(x),
  cot: (x) => 1 / Math.tan(x),
};

const MATH = {
  ...unaryFns,
  ...CONSTANTS,
  min: Math.min,
  max: Math.max,
  hypot: Math.hypot,
  pow: Math.pow,
  atan2: Math.atan2,
  mod: (a, b) => ((a % b) + b) % b,
};

const ARITY = {};
for (const name of Object.keys(unaryFns)) ARITY[name] = [1, 1];
ARITY.min = [1, Infinity];
ARITY.max = [1, Infinity];
ARITY.hypot = [1, Infinity];
ARITY.pow = [2, 2];
ARITY.atan2 = [2, 2];
ARITY.mod = [2, 2];

const COORDINATE_SYSTEMS = {
  cartesian: {
    name: "cartesian",
    variables: new Set(["x", "y", "z"]),
    slots: { x: "x", y: "y", z: "z" },
    label: "直角坐标",
  },
  cylindrical: {
    name: "cylindrical",
    variables: new Set(["ρ", "r", "θ", "z"]),
    slots: { ρ: "x", r: "x", θ: "y", z: "z" },
    label: "柱坐标",
  },
  spherical: {
    name: "spherical",
    variables: new Set(["r", "θ", "φ", "ϕ"]),
    slots: { r: "x", θ: "y", φ: "z", ϕ: "z" },
    label: "球坐标",
  },
};

export function resolveCoordinateSystem(value) {
  return COORDINATE_SYSTEMS[value] || COORDINATE_SYSTEMS.cartesian;
}

/** 屏幕键盘使用的函数分组（别名不在键盘中重复显示） */
export const FUNCTION_GROUPS = Object.freeze([
  {
    label: "三角",
    names: ["sin", "cos", "tan", "asin", "acos", "atan"],
  },
  {
    label: "双曲",
    names: ["sinh", "cosh", "tanh", "asinh", "acosh", "atanh"],
  },
  {
    label: "倒数三角",
    names: ["sec", "csc", "cot"],
  },
  {
    label: "根式 / 指数 / 对数",
    names: ["sqrt", "cbrt", "abs", "exp", "ln", "log", "log10", "log2"],
  },
  {
    label: "取整 / 符号",
    names: ["floor", "ceil", "round", "trunc", "sign"],
  },
  {
    label: "多参数",
    names: ["min", "max", "pow", "mod", "atan2", "hypot"],
  },
  {
    label: "别名",
    names: ["arcsin", "arccos", "arctan", "lg", "sgn"],
  },
]);

export function getFunctionArity(name) {
  return ARITY[name] || [1, 1];
}

const isDigit = (ch) => ch >= "0" && ch <= "9";
const isAsciiLetter = (ch) =>
  (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_";

const isLetter = (ch) => isAsciiLetter(ch) || isGreekSymbol(ch);
const isIdentifierChar = (ch) => /[A-Za-z0-9_]/.test(ch) || isGreekSymbol(ch);

/** 把常见 Unicode 数学符号统一为普通字符 */
export function normalizeExpression(input, coordinateSystem = "cartesian") {
  const system = resolveCoordinateSystem(coordinateSystem);
  let s = String(input ?? "");
  s = s
    .replace(/[×·⋅]/g, "*")
    .replace(/÷/g, "/")
    .replace(/[−–—]/g, "-")
    .replace(/（/g, "(")
    .replace(/）/g, ")")
    .replace(/[≤≦⩽]/g, "<=")
    .replace(/[≥≧⩾]/g, ">=")
    .replace(/＜/g, "<")
    .replace(/＞/g, ">")
    .replace(/＝/g, "=")
    .replace(/\*\*/g, "^");

  if (system.name === "cylindrical") {
    // f(ρ, θ) = ... 是 z = ... 的简写
    s = s.replace(
      /^\s*f\s*\(\s*(?:ρ|r)\s*,\s*θ\s*\)\s*=\s*/i,
      "z = ",
    );
  } else if (system.name === "spherical") {
    // f(θ, φ) = ... 是 r = ... 的简写
    s = s.replace(
      /^\s*f\s*\(\s*θ\s*,\s*φ\s*\)\s*=\s*/i,
      "r = ",
    );
  } else {
    // f(x, y) = ... 是 z = ... 的简写
    s = s.replace(
      /^\s*f\s*\(\s*x\s*,\s*y\s*\)\s*=\s*/i,
      "z = ",
    );
  }
  return s.trim();
}

function tokenize(src) {
  const tokens = [];
  let i = 0;

  while (i < src.length) {
    const ch = src[i];

    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // 数字：支持 12、.5、1.2、3e-4
    if (isDigit(ch) || (ch === "." && isDigit(src[i + 1]))) {
      const start = i;

      while (i < src.length) {
        const c = src[i];
        if (isDigit(c)) {
          i++;
        } else if (c === ".") {
          i++;
        } else {
          break;
        }
      }

      if (src[i] === "e" || src[i] === "E") {
        let j = i + 1;
        if (src[j] === "+" || src[j] === "-") j++;
        if (isDigit(src[j] ?? "")) {
          i = j + 1;
          while (isDigit(src[i] ?? "")) i++;
        }
      }

      const raw = src.slice(start, i);
      const value = Number(raw);
      if (!Number.isFinite(value)) {
        throw new Error(`无效的数字 "${raw}"`);
      }
      tokens.push({ type: "number", value, raw, pos: start });
      continue;
    }

    if (isLetter(ch)) {
      const start = i;
      i++;
      while (i < src.length && isIdentifierChar(src[i])) i++;
      tokens.push({
        type: "ident",
        value: src.slice(start, i),
        pos: start,
      });
      continue;
    }

    if ("+-*/^%(),<>=".includes(ch)) {
      tokens.push({ type: ch, pos: i });
      i++;
      continue;
    }

    throw new Error(`无法识别的字符 "${ch}"`);
  }

  tokens.push({ type: "eof", pos: src.length });
  return tokens;
}

/**
 * 把连续字母序列拆成单个符号，支持 ax、ab、αβ 这类隐式乘法；
 * 已知函数名（sin、log10 等）保持完整。
 */
function expandIdentifiers(tokens) {
  const result = [];

  for (const token of tokens) {
    if (token.type !== "ident" || token.value.length <= 1) {
      result.push(token);
      continue;
    }

    const lower = token.value.toLowerCase();
    if (ARITY[lower]) {
      result.push(token);
      continue;
    }

    const chars = [...token.value];
    if (
      chars.every(
        (ch) => /^[A-Za-z]$/.test(ch) || isGreekSymbol(ch),
      )
    ) {
      for (const ch of chars) {
        result.push({ type: "ident", value: ch, pos: token.pos });
      }
    } else {
      result.push(token);
    }
  }

  return result;
}

function describe(token) {
  if (token.type === "eof") return "表达式不完整";
  if (token.type === "number") return `数字 ${token.raw ?? token.value}`;
  if (token.type === "ident") return `"${token.value}"`;
  return `"${token.type}"`;
}

class Parser {
  constructor(tokens, variables = COORDINATE_SYSTEMS.cartesian.variables) {
    this.tokens = tokens;
    this.variables = variables;
    this.index = 0;
  }

  peek(offset = 0) {
    return this.tokens[Math.min(this.index + offset, this.tokens.length - 1)];
  }

  next() {
    return this.tokens[this.index++];
  }

  expect(type) {
    const token = this.next();
    if (token.type !== type) {
      throw new Error(`此处应为 "${type}"，而不是 ${describe(token)}`);
    }
    return token;
  }

  parse() {
    if (this.peek().type === "eof") {
      throw new Error("表达式为空");
    }
    const node = this.parseExpression();
    if (this.peek().type !== "eof") {
      throw new Error(`无法解析 ${describe(this.peek())}，请检查符号是否完整`);
    }
    return node;
  }

  parseExpression() {
    let node = this.parseTerm();
    while (this.peek().type === "+" || this.peek().type === "-") {
      const op = this.next().type;
      node = { type: "binary", op, left: node, right: this.parseTerm() };
    }
    return node;
  }

  parseTerm() {
    let node = this.parseUnary();

    for (;;) {
      const token = this.peek();

      if (token.type === "*" || token.type === "/" || token.type === "%") {
        this.next();
        node = {
          type: "binary",
          op: token.type,
          left: node,
          right: this.parseUnary(),
        };
        continue;
      }

      // 隐式乘法：2x、2(x+1)、(x+1)(x-1)、sin(x)cos(x)
      if (
        token.type === "number" ||
        token.type === "ident" ||
        token.type === "("
      ) {
        node = {
          type: "binary",
          op: "*",
          implicit: true,
          left: node,
          right: this.parseUnary(),
        };
        continue;
      }

      break;
    }

    return node;
  }

  parseUnary() {
    const token = this.peek();
    if (token.type === "+" || token.type === "-") {
      this.next();
      return {
        type: "unary",
        op: token.type,
        argument: this.parseUnary(),
      };
    }
    return this.parsePower();
  }

  parsePower() {
    const base = this.parsePrimary();
    if (this.peek().type === "^") {
      this.next();
      return {
        type: "binary",
        op: "^",
        left: base,
        right: this.parseUnary(),
      };
    }
    return base;
  }

  parsePrimary() {
    const token = this.next();

    if (token.type === "number") {
      return { type: "number", value: token.value, raw: token.raw };
    }

    if (token.type === "(") {
      const node = this.parseExpression();
      this.expect(")");
      return node;
    }

    if (token.type === "ident") {
      const name = token.value;
      const lower = name.toLowerCase();

      if (this.peek().type === "(" && ARITY[lower]) {
        this.next();
        const args = [];

        if (this.peek().type !== ")") {
          do {
            args.push(this.parseExpression());
          } while (this.peek().type === "," && this.next());
        }
        this.expect(")");

        const [min, max] = ARITY[lower];
        if (args.length < min || args.length > max) {
          const need = min === max ? `${min}` : `${min}~${max}`;
          throw new Error(`函数 ${lower} 需要 ${need} 个参数`);
        }

        return { type: "call", name: lower, args };
      }

      if (this.variables.has(name)) {
        return { type: "variable", name };
      }
      if (name === "e") {
        return { type: "constant", name: "e" };
      }
      if (name === "π") {
        return { type: "constant", name: "pi" };
      }
      if (isParameterSymbol(name)) {
        return { type: "variable", name };
      }

      if (ARITY[lower]) {
        throw new Error(`函数 ${lower} 需要括号，例如 ${lower}(x)`);
      }
      throw new Error(
        `未知符号 "${name}"，变量仅支持单个字母或希腊字母`,
      );
    }

    if (token.type === "eof") {
      throw new Error("表达式不完整");
    }

    throw new Error(`此处不应出现 ${describe(token)}`);
  }
}

function toSource(
  node,
  variables = COORDINATE_SYSTEMS.cartesian.variables,
  slots = COORDINATE_SYSTEMS.cartesian.slots,
) {
  switch (node.type) {
    case "number":
      return `(${node.value})`;
    case "variable":
      if (variables.has(node.name)) {
        return slots[node.name] || "x";
      }
      return `P[${JSON.stringify(node.name)}]`;
    case "constant":
      return `M.${node.name}`;
    case "unary":
      return `(${node.op}${toSource(node.argument, variables, slots)})`;
    case "binary": {
      const left = toSource(node.left, variables, slots);
      const right = toSource(node.right, variables, slots);
      if (node.op === "^") return `M.pow(${left}, ${right})`;
      if (node.op === "%") return `M.mod(${left}, ${right})`;
      return `(${left} ${node.op} ${right})`;
    }
    case "call":
      return `M.${node.name}(${node.args
        .map((arg) => toSource(arg, variables, slots))
        .join(", ")})`;
    default:
      throw new Error("内部解析错误");
  }
}

function parseSource(
  source,
  variables = COORDINATE_SYSTEMS.cartesian.variables,
) {
  return new Parser(expandIdentifiers(tokenize(source)), variables).parse();
}

function usesVariable(node, name) {
  if (node.type === "variable") return node.name === name;
  if (node.type === "unary") return usesVariable(node.argument, name);
  if (node.type === "binary") {
    return usesVariable(node.left, name) || usesVariable(node.right, name);
  }
  if (node.type === "call") {
    return node.args.some((arg) => usesVariable(arg, name));
  }
  return false;
}

function isVariable(node, name) {
  return node.type === "variable" && node.name === name;
}

function collectParameters(
  node,
  output = new Set(),
  variables = COORDINATE_SYSTEMS.cartesian.variables,
) {
  if (node.type === "variable") {
    if (!variables.has(node.name) && isParameterSymbol(node.name)) {
      output.add(node.name);
    }
  } else if (node.type === "unary") {
    collectParameters(node.argument, output, variables);
  } else if (node.type === "binary") {
    collectParameters(node.left, output, variables);
    collectParameters(node.right, output, variables);
  } else if (node.type === "call") {
    for (const arg of node.args) {
      collectParameters(arg, output, variables);
    }
  }
  return output;
}

function mergedParameters(variables, ...nodes) {
  const set = new Set();
  for (const node of nodes) {
    if (node) collectParameters(node, set, variables);
  }
  return [...set];
}

function compileNode(node, system) {
  const code = toSource(node, system.variables, system.slots);
  const raw = new Function(
    "x",
    "y",
    "z",
    "P",
    "M",
    `"use strict"; return (${code});`,
  );
  return (x, y, z, parameters) => raw(x, y, z, parameters, MATH);
}

function compileResidual(left, right, system) {
  const code = `(${toSource(left, system.variables, system.slots)}) - (${toSource(
    right,
    system.variables,
    system.slots,
  )})`;
  const raw = new Function(
    "x",
    "y",
    "z",
    "P",
    "M",
    `"use strict"; return (${code});`,
  );
  return (x, y, z, parameters) => raw(x, y, z, parameters, MATH);
}

function toCartesianEvaluator(native, system) {
  if (system.name === "cylindrical") {
    return (x, y, z, parameters) =>
      native(Math.hypot(x, y), Math.atan2(y, x), z, parameters);
  }
  if (system.name === "spherical") {
    return (x, y, z, parameters) => {
      const radius = Math.hypot(x, y, z);
      const theta =
        radius < 1e-12
          ? 0
          : Math.acos(Math.min(1, Math.max(-1, z / radius)));
      const phi =
        Math.hypot(x, y) < 1e-12 ? 0 : Math.atan2(y, x);
      return native(radius, theta, phi, parameters);
    };
  }
  return native;
}

/* ------------------------------ LaTeX 输出 ------------------------------ */

const FUNCTION_LATEX = {
  sin: "\\sin",
  cos: "\\cos",
  tan: "\\tan",
  asin: "\\arcsin",
  arcsin: "\\arcsin",
  acos: "\\arccos",
  arccos: "\\arccos",
  atan: "\\arctan",
  arctan: "\\arctan",
  sinh: "\\sinh",
  cosh: "\\cosh",
  tanh: "\\tanh",
  asinh: "\\operatorname{asinh}",
  acosh: "\\operatorname{acosh}",
  atanh: "\\operatorname{atanh}",
  exp: "\\exp",
  ln: "\\ln",
  log: "\\log",
  log10: "\\log_{10}",
  lg: "\\log_{10}",
  log2: "\\log_{2}",
  sec: "\\sec",
  csc: "\\csc",
  cot: "\\cot",
  min: "\\min",
  max: "\\max",
  sign: "\\operatorname{sgn}",
  sgn: "\\operatorname{sgn}",
  round: "\\operatorname{round}",
  trunc: "\\operatorname{trunc}",
  pow: "\\operatorname{pow}",
  mod: "\\operatorname{mod}",
  atan2: "\\operatorname{atan2}",
  hypot: "\\operatorname{hypot}",
};

const RELATION_LATEX = {
  "=": "=",
  "<": "<",
  ">": ">",
  "<=": "\\le",
  ">=": "\\ge",
};

function latexParen(latex) {
  return `\\left(${latex}\\right)`;
}

function numberToLatex(node) {
  const raw = node.raw ?? String(node.value);
  if (/e/i.test(raw)) {
    const [mantissa, exponent] = raw.toLowerCase().split("e");
    return `${mantissa}\\times 10^{${exponent}}`;
  }
  return raw;
}

function renderFunction(node) {
  const args = node.args.map((arg) => nodeToLatex(arg));
  const joined = args.join(",\\,");

  if (node.name === "sqrt") return `\\sqrt{${args[0]}}`;
  if (node.name === "cbrt") return `\\sqrt[3]{${args[0]}}`;
  if (node.name === "abs") return `\\left|${args[0]}\\right|`;
  if (node.name === "floor") {
    return `\\left\\lfloor ${args[0]}\\right\\rfloor`;
  }
  if (node.name === "ceil") {
    return `\\left\\lceil ${args[0]}\\right\\rceil`;
  }

  const command =
    FUNCTION_LATEX[node.name] ||
    `\\operatorname{${node.name}}`;
  return `${command}\\left(${joined}\\right)`;
}

function nodeToLatex(node, parentPrecedence = 0) {
  switch (node.type) {
    case "number":
      return numberToLatex(node);

    case "variable":
      if (PLOT_VARIABLES.has(node.name)) return node.name;
      return symbolToLatex(node.name);

    case "constant":
      return node.name === "pi" ? "\\pi" : "e";

    case "call":
      return renderFunction(node);

    case "unary": {
      const inner = nodeToLatex(node.argument, 3);
      const latex = `${node.op}${inner}`;
      return parentPrecedence > 3 ? latexParen(latex) : latex;
    }

    case "binary": {
      if (node.op === "/") {
        return `\\frac{${nodeToLatex(node.left)}}{${nodeToLatex(
          node.right,
        )}}`;
      }

      if (node.op === "^") {
        const baseAtomic =
          node.left.type === "number" ||
          node.left.type === "variable" ||
          node.left.type === "constant" ||
          node.left.type === "call";
        const base = nodeToLatex(node.left);
        const wrappedBase = baseAtomic ? base : latexParen(base);
        return `${wrappedBase}^{${nodeToLatex(node.right)}}`;
      }

      const precedence =
        node.op === "+" || node.op === "-" ? 1 : 2;
      const left = nodeToLatex(
        node.left,
        precedence,
      );
      const right = nodeToLatex(
        node.right,
        precedence + (node.op === "-" ? 1 : 0),
      );

      let latex;
      if (node.op === "*" && node.implicit) {
        latex = `${left}\\,${right}`;
      } else {
        const operator = node.op === "*" ? "\\cdot" : node.op === "%" ? "\\bmod" : node.op;
        latex = `${left} ${operator} ${right}`;
      }
      return parentPrecedence > precedence
        ? latexParen(latex)
        : latex;
    }

    default:
      return "";
  }
}

function relationLatex(operator) {
  return RELATION_LATEX[operator] || "=";
}

/* -------------------------------- 结果构造 ------------------------------- */

function failed(source, message, mode = "explicit", usesY = false, extra = {}) {
  return {
    fn: null,
    error: message,
    empty: false,
    source,
    mode,
    usesY,
    parameters: [],
    latex: null,
    expressionAst: null,
    ...extra,
  };
}

function ok(source, fn, mode, usesY, extra = {}) {
  return {
    fn,
    error: null,
    empty: false,
    source,
    mode,
    usesY,
    parameters: [],
    latex: null,
    expressionAst: null,
    ...extra,
  };
}

const EMPTY_RESULT = (source, coordinateSystem = "cartesian") => ({
  fn: null,
  error: null,
  empty: true,
  source,
  mode: "explicit",
  usesY: false,
  parameters: [],
  latex: null,
  expressionAst: null,
  coordinateSystem,
});

function parseBothSides(leftSource, rightSource, label, variables) {
  let left;
  let right;

  try {
    left = parseSource(leftSource, variables);
  } catch (error) {
    return {
      error: `${label}左侧：${error instanceof Error ? error.message : "表达式无效"}`,
    };
  }

  try {
    right = parseSource(rightSource, variables);
  } catch (error) {
    return {
      error: `${label}右侧：${error instanceof Error ? error.message : "表达式无效"}`,
    };
  }

  return {
    left,
    right,
    leftUsesY: usesVariable(left, "y"),
    rightUsesY: usesVariable(right, "y"),
  };
}

function splitInequality(source) {
  const matches = [...source.matchAll(/(<=|>=|<|>)/g)];
  if (matches.length === 0) return null;
  if (matches.length > 1) {
    return { error: "一次只能包含一个不等号" };
  }

  const match = matches[0];
  return {
    operator: match[0],
    leftSource: source.slice(0, match.index).trim(),
    rightSource: source.slice(match.index + match[0].length).trim(),
  };
}

/**
 * 按顶层逗号 / 分号 / 换行切分，用于方程组。
 */
function splitTopLevelParts(source) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === "(") depth += 1;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    else if (
      depth === 0 &&
      (ch === "," || ch === ";" || ch === "\n" || ch === "\r")
    ) {
      if (ch === "\r" && source[i + 1] === "\n") i += 1;
      const part = source.slice(start, i).trim();
      if (part) parts.push(part);
      start = i + 1;
    }
  }
  const last = source.slice(start).trim();
  if (last) parts.push(last);
  return parts;
}

function stripOuterBraces(source) {
  const trimmed = source.trim();
  if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) return null;
  let depth = 0;
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0 && i !== trimmed.length - 1) return null;
    }
  }
  return depth === 0 ? trimmed.slice(1, -1).trim() : null;
}

/**
 * 编译一个普通表达式，返回 fn(x, y, z, parameters)。
 */
export function compileExpression(input, options = {}) {
  const system = resolveCoordinateSystem(options.coordinateSystem);
  const source = normalizeExpression(input, system.name);
  if (!source) return EMPTY_RESULT(source, system.name);

  try {
    const ast = parseSource(source, system.variables);
    const native = compileNode(ast, system);
    return ok(
      source,
      toCartesianEvaluator(native, system),
      "surface",
      false,
      {
        parameters: mergedParameters(system.variables, ast),
        latex: nodeToLatex(ast),
        expressionAst: ast,
        coordinateSystem: system.name,
      },
    );
  } catch (error) {
    return failed(
      source,
      error instanceof Error ? error.message : "表达式无效",
      "surface",
      false,
      { coordinateSystem: system.name },
    );
  }
}

/**
 * 编译 3D 方程。
 *
 * @returns {{
 *   fn: ((x:number,y:number,z:number,parameters:object)=>number)|null,
 *   error: string|null,
 *   empty: boolean,
 *   source: string,
 *   mode: "surface"|"implicit",
 *   parameters: string[],
 *   latex: string|null,
 *   expressionAst: object|null
 * }}
 */
export function compileEquation(input, options = {}) {
  const system = resolveCoordinateSystem(options.coordinateSystem);
  const source = normalizeExpression(input, system.name);
  const withSystem = (result) => ({
    ...result,
    coordinateSystem: system.name,
  });
  if (!source) return EMPTY_RESULT(source, system.name);

  if (/[<>]/.test(source)) {
    return withSystem(
      failed(source, "3D 暂不支持不等式，请输入等式或曲面方程", "implicit"),
    );
  }

  const parts = source.split("=");
  if (parts.length > 2) {
    return withSystem(
      failed(source, "方程只能包含一个等号", "implicit"),
    );
  }

  if (parts.length === 2) {
    const leftSource = parts[0].trim();
    const rightSource = parts[1].trim();

    if (!leftSource || !rightSource) {
      return withSystem(
        failed(source, "等号两侧都需要表达式", "implicit"),
      );
    }

    const sides = parseBothSides(
      leftSource,
      rightSource,
      "等号",
      system.variables,
    );
    if (sides.error) {
      return withSystem(failed(source, sides.error, "implicit"));
    }

    const { left, right } = sides;
    const parameters = mergedParameters(system.variables, left, right);
    const latex = `${nodeToLatex(left)} = ${nodeToLatex(right)}`;
    const leftUsesZ = usesVariable(left, "z");
    const rightUsesZ = usesVariable(right, "z");

    try {
      if (system.name !== "spherical") {
        if (isVariable(left, "z") && !rightUsesZ) {
          const native = compileNode(right, system);
          return withSystem(
            ok(
              source,
              toCartesianEvaluator(native, system),
              "surface",
              false,
              {
                parameters,
                latex,
                expressionAst: right,
              },
            ),
          );
        }
        if (isVariable(right, "z") && !leftUsesZ) {
          const native = compileNode(left, system);
          return withSystem(
            ok(
              source,
              toCartesianEvaluator(native, system),
              "surface",
              false,
              {
                parameters,
                latex,
                expressionAst: left,
              },
            ),
          );
        }
      }
      const native = compileResidual(left, right, system);
      return withSystem(
        ok(
          source,
          toCartesianEvaluator(native, system),
          "implicit",
          true,
          { parameters, latex },
        ),
      );
    } catch (error) {
      return withSystem(
        failed(
          source,
          error instanceof Error ? error.message : "表达式无效",
          "implicit",
        ),
      );
    }
  }

  // 没有等号：直角/柱坐标按 z = 表达式处理；球坐标按 r = 表达式处理
  try {
    if (system.name === "spherical") {
      const ast = parseSource(source, system.variables);
      if (usesVariable(ast, "r")) {
        return withSystem(
          failed(
            source,
            "含 r 的表达式请使用等号写成方程，例如 r = 2",
            "implicit",
          ),
        );
      }
      const native = compileResidual(
        { type: "variable", name: "r" },
        ast,
        system,
      );
      return withSystem(
        ok(
          source,
          toCartesianEvaluator(native, system),
          "implicit",
          true,
          {
            parameters: mergedParameters(system.variables, ast),
            latex: `r = ${nodeToLatex(ast)}`,
            expressionAst: ast,
          },
        ),
      );
    }

    const ast = parseSource(source, system.variables);
    if (usesVariable(ast, "z")) {
      return withSystem(
        failed(
          source,
          system.name === "cylindrical"
            ? "含 z 的表达式请使用等号写成方程，例如 z = ρ^2 或 ρ = z"
            : "含 z 的表达式请使用等号写成方程，例如 x^2 + y^2 + z^2 = 16",
          "implicit",
        ),
      );
    }
    const native = compileNode(ast, system);
    return withSystem(
      ok(
        source,
        toCartesianEvaluator(native, system),
        "surface",
        false,
        {
          parameters: mergedParameters(system.variables, ast),
          latex: `z = ${nodeToLatex(ast)}`,
          expressionAst: ast,
        },
      ),
    );
  } catch (error) {
    return withSystem(
      failed(
        source,
        error instanceof Error ? error.message : "表达式无效",
        "surface",
      ),
    );
  }
}

/* ------------------------------ 方程组编译 ------------------------------ */

export function compileEquationSet(input, options = {}) {
  const system = resolveCoordinateSystem(options.coordinateSystem);
  const rawSource = normalizeExpression(input, system.name);
  if (!rawSource) {
    return compileEquation(rawSource, options);
  }

  const braced = stripOuterBraces(rawSource);
  const body = braced !== null ? braced : rawSource;
  if (!body) {
    return {
      ...failed(rawSource, "方程组不能为空，请写入至少一个方程", "system", true),
      coordinateSystem: system.name,
      system: true,
      parts: [],
      results: [],
    };
  }

  const parts = splitTopLevelParts(body);
  if (parts.length === 0) {
    return {
      ...failed(rawSource, "方程组不能为空，请写入至少一个方程", "system", true),
      coordinateSystem: system.name,
      system: true,
      parts: [],
      results: [],
    };
  }
  if (parts.length === 1) {
    return compileEquation(parts[0], options);
  }

  const results = parts.map((part) => compileEquation(part, options));
  const errorIndex = results.findIndex((result) => result.error);
  const error =
    errorIndex >= 0
      ? `方程组第 ${errorIndex + 1} 个方程：${results[errorIndex].error}`
      : null;

  const parameters = [];
  const seen = new Set();
  for (const result of results) {
    for (const symbol of result.parameters || []) {
      if (seen.has(symbol)) continue;
      seen.add(symbol);
      parameters.push(symbol);
    }
  }

  const equationModes = new Set(["surface", "implicit"]);
  const partsWithResidual = results.map((result, index) => {
    let residual = null;
    if (!result.error && equationModes.has(result.mode) && result.fn) {
      const fn = result.fn;
      residual =
        result.mode === "implicit"
          ? fn
          : (x, y, z, parameters) => fn(x, y, z, parameters) - z;
    }
    return { source: parts[index], result, residual };
  });

  const latexParts = results.map((result, index) =>
    result.error ? parts[index] : result.latex || parts[index],
  );
  const latex = error
    ? null
    : `\\begin{cases}${latexParts.join(" \\\\ ")}\\end{cases}`;

  return {
    fn: null,
    error,
    empty: false,
    source: rawSource,
    mode: "system",
    usesY: true,
    parameters,
    latex,
    expressionAst: null,
    coordinateSystem: system.name,
    system: true,
    parts: partsWithResidual,
    results,
  };
}
