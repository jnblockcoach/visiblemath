/**
 * 使用本地 KaTeX 将 LaTeX 字符串渲染到 DOM。
 * 如果 KaTeX 未加载，则退回显示原始文本。
 */
export function renderLatexInto(element, latex, fallback = "") {
  element.replaceChildren();

  if (latex && globalThis.katex?.renderToString) {
    try {
      const html = globalThis.katex.renderToString(latex, {
        throwOnError: false,
        displayMode: false,
        output: "html",
        strict: "ignore",
        trust: false,
      });
      element.innerHTML = html;
      return true;
    } catch {
      /* fall through */
    }
  }

  element.textContent = fallback;
  return false;
}
