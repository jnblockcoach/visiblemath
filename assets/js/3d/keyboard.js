import {
  FUNCTION_GROUPS,
  compileEquationSet,
  getFunctionArity,
} from "./math.js";
import {
  GREEK_LOWER,
  GREEK_UPPER,
  LATIN_LOWER,
  LATIN_UPPER,
  symbolName,
  symbolRole,
} from "./symbols.js";
import { renderLatexInto } from "../shared/latex.js";
import { createMathKeyboard } from "../shared/math-keyboard.js";

export function createKeyboard(options = {}) {
  const coordinateSystem =
    typeof options.coordinateSystem === "function"
      ? options.coordinateSystem
      : () => options.coordinateSystem || "cartesian";
  return createMathKeyboard({
    compileEquation: (expression) =>
      compileEquationSet(expression, {
        coordinateSystem: coordinateSystem(),
      }),
    getFunctionArity,
    FUNCTION_GROUPS,
    GREEK_LOWER,
    GREEK_UPPER,
    LATIN_LOWER,
    LATIN_UPPER,
    symbolName,
    symbolRole,
    renderLatexInto,
    maxLength: 400,
  });
}
