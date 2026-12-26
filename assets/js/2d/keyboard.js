import {
  FUNCTION_GROUPS,
  compileEquationSet,
  getFunctionArity,
} from "./math.js?v=1.0.1";
import {
  GREEK_LOWER,
  GREEK_UPPER,
  LATIN_LOWER,
  LATIN_UPPER,
  symbolName,
  symbolRole,
} from "./symbols.js?v=1.0.1";
import { renderLatexInto } from "../shared/latex.js?v=1.0.1";
import { createMathKeyboard } from "../shared/math-keyboard.js?v=1.0.1";

export function createKeyboard() {
  return createMathKeyboard({
    compileEquation: compileEquationSet,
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
