/**
 * 3D 字母 / 希腊字母元数据。
 * x、y、z 是坐标，e、π 是常数，其余单个字母和希腊字母都是可调参数。
 */

export const LATIN_LOWER = [..."abcdefghijklmnopqrstuvwxyz"];
export const LATIN_UPPER = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];

export const GREEK_LOWER = [
  { symbol: "α", name: "alpha", latex: "\\alpha" },
  { symbol: "β", name: "beta", latex: "\\beta" },
  { symbol: "γ", name: "gamma", latex: "\\gamma" },
  { symbol: "δ", name: "delta", latex: "\\delta" },
  { symbol: "ε", name: "epsilon", latex: "\\varepsilon" },
  { symbol: "ζ", name: "zeta", latex: "\\zeta" },
  { symbol: "η", name: "eta", latex: "\\eta" },
  { symbol: "θ", name: "theta", latex: "\\theta" },
  { symbol: "ι", name: "iota", latex: "\\iota" },
  { symbol: "κ", name: "kappa", latex: "\\kappa" },
  { symbol: "λ", name: "lambda", latex: "\\lambda" },
  { symbol: "μ", name: "mu", latex: "\\mu" },
  { symbol: "ν", name: "nu", latex: "\\nu" },
  { symbol: "ξ", name: "xi", latex: "\\xi" },
  { symbol: "ο", name: "omicron", latex: "\\mathrm{o}" },
  { symbol: "π", name: "pi", latex: "\\pi" },
  { symbol: "ρ", name: "rho", latex: "\\rho" },
  { symbol: "σ", name: "sigma", latex: "\\sigma" },
  { symbol: "ς", name: "final sigma", latex: "\\varsigma" },
  { symbol: "τ", name: "tau", latex: "\\tau" },
  { symbol: "υ", name: "upsilon", latex: "\\upsilon" },
  { symbol: "φ", name: "phi", latex: "\\varphi" },
  { symbol: "χ", name: "chi", latex: "\\chi" },
  { symbol: "ψ", name: "psi", latex: "\\psi" },
  { symbol: "ω", name: "omega", latex: "\\omega" },
];

export const GREEK_UPPER = [
  { symbol: "Α", name: "Alpha", latex: "\\mathrm{A}" },
  { symbol: "Β", name: "Beta", latex: "\\mathrm{B}" },
  { symbol: "Γ", name: "Gamma", latex: "\\Gamma" },
  { symbol: "Δ", name: "Delta", latex: "\\Delta" },
  { symbol: "Ε", name: "Epsilon", latex: "\\mathrm{E}" },
  { symbol: "Ζ", name: "Zeta", latex: "\\mathrm{Z}" },
  { symbol: "Η", name: "Eta", latex: "\\mathrm{H}" },
  { symbol: "Θ", name: "Theta", latex: "\\Theta" },
  { symbol: "Ι", name: "Iota", latex: "\\mathrm{I}" },
  { symbol: "Κ", name: "Kappa", latex: "\\mathrm{K}" },
  { symbol: "Λ", name: "Lambda", latex: "\\Lambda" },
  { symbol: "Μ", name: "Mu", latex: "\\mathrm{M}" },
  { symbol: "Ν", name: "Nu", latex: "\\mathrm{N}" },
  { symbol: "Ξ", name: "Xi", latex: "\\Xi" },
  { symbol: "Ο", name: "Omicron", latex: "\\mathrm{O}" },
  { symbol: "Π", name: "Pi", latex: "\\Pi" },
  { symbol: "Ρ", name: "Rho", latex: "\\mathrm{P}" },
  { symbol: "Σ", name: "Sigma", latex: "\\Sigma" },
  { symbol: "Τ", name: "Tau", latex: "\\mathrm{T}" },
  { symbol: "Υ", name: "Upsilon", latex: "\\Upsilon" },
  { symbol: "Φ", name: "Phi", latex: "\\Phi" },
  { symbol: "Χ", name: "Chi", latex: "\\mathrm{X}" },
  { symbol: "Ψ", name: "Psi", latex: "\\Psi" },
  { symbol: "Ω", name: "Omega", latex: "\\Omega" },
];

// 额外接受的希腊字母变体（不显示在屏幕键盘中）
const GREEK_VARIANTS = [
  { symbol: "ϵ", name: "epsilon variant", latex: "\\epsilon" },
  { symbol: "ϕ", name: "phi variant", latex: "\\phi" },
  { symbol: "ϑ", name: "theta variant", latex: "\\vartheta" },
  { symbol: "ϱ", name: "rho variant", latex: "\\varrho" },
  { symbol: "ϖ", name: "pi variant", latex: "\\varpi" },
];

export const PLOT_VARIABLES = new Set(["x", "y", "z"]);
export const CONSTANT_SYMBOLS = new Set(["e", "π"]);

const SYMBOL_LATEX = new Map();
const SYMBOL_NAMES = new Map();

for (const item of [
  ...GREEK_LOWER,
  ...GREEK_UPPER,
  ...GREEK_VARIANTS,
]) {
  SYMBOL_LATEX.set(item.symbol, item.latex);
  SYMBOL_NAMES.set(item.symbol, item.name);
}

for (const symbol of [...LATIN_LOWER, ...LATIN_UPPER]) {
  SYMBOL_NAMES.set(symbol, symbol);
}

const isSingleLatin = (symbol) => /^[A-Za-z]$/.test(symbol);

export function isGreekSymbol(symbol) {
  return (
    typeof symbol === "string" &&
    [...symbol].length === 1 &&
    /\p{Script=Greek}/u.test(symbol)
  );
}

export function isParameterSymbol(symbol) {
  return (
    typeof symbol === "string" &&
    [...symbol].length === 1 &&
    (isSingleLatin(symbol) || isGreekSymbol(symbol)) &&
    !PLOT_VARIABLES.has(symbol) &&
    !CONSTANT_SYMBOLS.has(symbol)
  );
}

export function symbolToLatex(symbol) {
  return SYMBOL_LATEX.get(symbol) ?? symbol;
}

export function symbolName(symbol) {
  return SYMBOL_NAMES.get(symbol) ?? symbol;
}

export function symbolRole(symbol) {
  if (PLOT_VARIABLES.has(symbol)) return "coordinate";
  if (CONSTANT_SYMBOLS.has(symbol)) return "constant";
  return "parameter";
}
