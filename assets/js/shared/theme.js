/**
 * 跨页面共享的主题辅助函数。
 */
export function updateThemeColor(theme) {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) return;
  meta.content = theme === "dark" ? "#0d1014" : "#f6f7f9";
}

export function bindThemeStorage(applyTheme) {
  window.addEventListener("storage", (event) => {
    if (
      event.key === "visiblemath:theme" &&
      (event.newValue === "dark" || event.newValue === "light")
    ) {
      applyTheme(event.newValue, false);
    }
  });
}
