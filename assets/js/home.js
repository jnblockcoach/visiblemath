(() => {
  for (const key of ["functiondraw:v1", "visiblemath:3d:v1"]) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  }

  const root = document.documentElement;
  const themeButton = document.getElementById("themeToggle");
  const themeColor = document.querySelector('meta[name="theme-color"]');
  const year = document.getElementById("year");

  const ICONS = {
    moon: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.3 15.4A8.6 8.6 0 0 1 8.6 3.7a8.6 8.6 0 1 0 11.7 11.7Z"/></svg>`,
    sun: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`,
  };

  function applyTheme(theme, persist) {
    const next = theme === "dark" ? "dark" : "light";
    root.dataset.theme = next;

    if (themeColor) {
      themeColor.content = next === "dark" ? "#0d1014" : "#f6f7f9";
    }

    if (themeButton) {
      themeButton.innerHTML = next === "dark" ? ICONS.sun : ICONS.moon;
      const label =
        next === "dark" ? "切换为浅色主题" : "切换为深色主题";
      themeButton.setAttribute("aria-label", label);
      themeButton.title = label;
    }

    if (persist) {
      try {
        localStorage.setItem("visiblemath:theme", next);
      } catch {
        /* localStorage may be unavailable */
      }
    }
  }

  applyTheme(root.dataset.theme === "dark" ? "dark" : "light", false);

  if (themeButton) {
    themeButton.addEventListener("click", () => {
      const next = root.dataset.theme === "dark" ? "light" : "dark";
      applyTheme(next, true);
    });
  }

  window.addEventListener("storage", (event) => {
    if (
      event.key === "visiblemath:theme" &&
      (event.newValue === "dark" || event.newValue === "light")
    ) {
      applyTheme(event.newValue, false);
    }
  });

  if (year) {
    year.textContent = String(new Date().getFullYear());
  }
})();
