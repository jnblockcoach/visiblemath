import { bindThemeStorage, updateThemeColor } from "./shared/theme.js?v=1.1.0";
import {
  PLUGIN_PREFERENCE_STORAGE_KEY,
  PLUGIN_KIND_LABELS,
  PLUGIN_SOURCES,
  loadPluginCatalog,
  setPluginEnabled,
} from "./shared/plugin-settings.js?v=1.1.0";

const ICONS = {
  moon: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.3 15.4A8.6 8.6 0 0 1 8.6 3.7a8.6 8.6 0 1 0 11.7 11.7Z"/></svg>`,
  sun: `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`,
};

const elements = {
  themeToggle: document.getElementById("themeToggle"),
  summaryTotal: document.getElementById("summaryTotal"),
  summaryEnabled: document.getElementById("summaryEnabled"),
  summaryCategories: document.getElementById("summaryCategories"),
  summaryKinds: document.getElementById("summaryKinds"),
  search: document.getElementById("pluginSearch"),
  kindButtons: [...document.querySelectorAll(".kind-filter .filter-btn")],
  statusButtons: [...document.querySelectorAll(".status-filter .filter-btn")],
  categoryTabs: document.getElementById("pluginCategoryTabs"),
  refresh: document.getElementById("pluginsRefresh"),
  enableAll: document.getElementById("enableAll"),
  disableAll: document.getElementById("disableAll"),
  status: document.getElementById("pluginStatus"),
  error: document.getElementById("pluginError"),
  sections: document.getElementById("pluginSections"),
  empty: document.getElementById("pluginEmpty"),
};

let theme =
  document.documentElement.dataset.theme === "dark" ? "dark" : "light";
let catalog = { plugins: [], categories: [], errors: [] };
let pluginByKey = new Map();
let activeCategory = "all";
let activeStatus = "all";
let activeKind = "all";
let query = "";
let loading = true;
let loaded = false;

function applyTheme(next, persist = true) {
  theme = next === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = theme;
  if (persist) {
    try {
      localStorage.setItem("visiblemath:theme", theme);
    } catch {
      /* ignore */
    }
  }
  updateThemeColor(theme);
  if (elements.themeToggle) {
    elements.themeToggle.innerHTML =
      theme === "dark" ? ICONS.sun : ICONS.moon;
    const label = theme === "dark" ? "切换为浅色主题" : "切换为深色主题";
    elements.themeToggle.setAttribute("aria-label", label);
    elements.themeToggle.title = label;
  }
}

function countsFor(plugins) {
  const total = plugins.length;
  const enabled = plugins.filter((plugin) => plugin.enabled).length;
  return { total, enabled };
}

function updateSummary() {
  const { total, enabled } = countsFor(catalog.plugins);
  if (elements.summaryTotal) {
    elements.summaryTotal.textContent = loaded || !loading ? String(total) : "—";
  }
  if (elements.summaryEnabled) {
    elements.summaryEnabled.textContent =
      loaded || !loading ? String(enabled) : "—";
  }
  if (elements.summaryCategories) {
    elements.summaryCategories.textContent = String(
      catalog.categories.length || PLUGIN_SOURCES.length,
    );
  }
  if (elements.summaryKinds) {
    const dynamicCount = catalog.plugins.filter(
      (plugin) => plugin.kind === "module",
    ).length;
    elements.summaryKinds.textContent = `${dynamicCount} / ${total - dynamicCount}`;
  }
}

function updateCounts() {
  updateSummary();
  for (const tab of elements.categoryTabs.querySelectorAll(".category-tab")) {
    const id = tab.dataset.category;
    const plugins =
      id === "all"
        ? catalog.plugins
        : catalog.categories.find((category) => category.id === id)?.plugins ||
          [];
    const { total, enabled } = countsFor(plugins);
    const counter = tab.querySelector(".category-tab-count");
    if (counter) counter.textContent = `${enabled}/${total}`;
  }
  for (const section of elements.sections.querySelectorAll(
    ".plugin-category-section",
  )) {
    const category = catalog.categories.find(
      (item) => item.id === section.dataset.category,
    );
    const counter = section.querySelector(".category-count");
    if (category && counter) {
      const { total, enabled } = countsFor(category.plugins);
      counter.textContent = `${enabled}/${total}`;
    }
  }
  updateStatus();
}

function updateStatus() {
  if (!elements.status) return;
  if (loading && !loaded) {
    elements.status.textContent = "正在检测插件…";
  } else {
    const { total, enabled } = countsFor(catalog.plugins);
    const disabled = total - enabled;
    const dynamicCount = catalog.plugins.filter(
      (plugin) => plugin.kind === "module",
    ).length;
    elements.status.textContent = `检测到 ${total} 个插件（${catalog.categories.length} 类：动态模块 ${dynamicCount}、内置功能 ${total - dynamicCount}），已启用 ${enabled} 个，已停用 ${disabled} 个。`;
  }
  if (elements.error) {
    if (catalog.errors.length > 0) {
      elements.error.hidden = false;
      elements.error.textContent = `部分插件清单加载失败：${catalog.errors
        .map((item) => item.error)
        .join("；")}`;
    } else {
      elements.error.hidden = true;
      elements.error.textContent = "";
    }
  }
}

function makeElement(tag, props = {}, children = []) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "className") element.className = value;
    else if (key === "textContent") element.textContent = value;
    else if (key === "dataset") Object.assign(element.dataset, value);
    else if (value !== undefined && value !== null) {
      element.setAttribute(key, value);
    }
  }
  for (const child of children) {
    if (child === null || child === undefined) continue;
    element.append(
      typeof child === "string" ? document.createTextNode(child) : child,
    );
  }
  return element;
}

function renderCategoryTabs() {
  elements.categoryTabs.replaceChildren();
  const tabs = [
    {
      id: "all",
      label: "全部",
      plugins: catalog.plugins,
    },
    ...catalog.categories.map((category) => ({
      id: category.id,
      label: category.label,
      plugins: category.plugins,
    })),
  ];

  for (const entry of tabs) {
    const { total, enabled } = countsFor(entry.plugins);
    const tab = makeElement(
      "button",
      {
        type: "button",
        className: `category-tab ${activeCategory === entry.id ? "is-active" : ""}`.trim(),
        dataset: { category: entry.id },
        role: "tab",
        "aria-selected": String(activeCategory === entry.id),
      },
      [
        makeElement("span", { className: "category-dot" }),
        makeElement("span", { textContent: entry.label }),
        makeElement("span", {
          className: "category-tab-count",
          textContent: `${enabled}/${total}`,
        }),
      ],
    );
    tab.addEventListener("click", () => {
      activeCategory = entry.id;
      renderCategoryTabs();
      applyFilters();
    });
    elements.categoryTabs.append(tab);
  }
}

function updateCard(card, plugin) {
  card.classList.toggle("is-disabled", !plugin.enabled);
  card.dataset.enabled = String(plugin.enabled);
  const checkbox = card.querySelector("input[type='checkbox']");
  const label = card.querySelector(".switch-label");
  if (checkbox) {
    checkbox.checked = plugin.enabled;
    checkbox.setAttribute(
      "aria-label",
      `${plugin.enabled ? "停用" : "启用"}插件 ${plugin.name}`,
    );
  }
  if (label) label.textContent = plugin.enabled ? "已启用" : "已停用";
}

function createPluginCard(category, plugin) {
  const card = makeElement("article", {
    className: `plugin-card ${plugin.enabled ? "" : "is-disabled"}`.trim(),
    dataset: {
      category: category.id,
      pluginKey: plugin.key,
      pluginId: plugin.id,
      enabled: String(plugin.enabled),
      kind: plugin.kind,
      search: [
        plugin.id,
        plugin.name,
        plugin.description,
        plugin.version,
        PLUGIN_KIND_LABELS[plugin.kind] || "",
        category.label,
      ]
        .join(" ")
        .toLowerCase(),
    },
  });

  const checkbox = makeElement("input", {
    type: "checkbox",
    "aria-label": `${plugin.enabled ? "停用" : "启用"}插件 ${plugin.name}`,
  });
  checkbox.checked = plugin.enabled;
  checkbox.addEventListener("change", () => {
    plugin.enabled = checkbox.checked;
    setPluginEnabled(plugin.key, plugin.enabled);
    updateCard(card, plugin);
    updateCounts();
    applyFilters();
  });

  const head = makeElement("div", { className: "plugin-card-head" }, [
    makeElement("div", { className: "plugin-title-wrap" }, [
      makeElement("span", {
        className: "plugin-name",
        textContent: plugin.name,
      }),
      plugin.version
        ? makeElement("span", {
            className: "plugin-version",
            textContent: `v${plugin.version}`,
          })
        : null,
      makeElement("span", {
        className: `plugin-kind is-${plugin.kind}`,
        textContent: PLUGIN_KIND_LABELS[plugin.kind] || "内置功能",
      }),
    ]),
    makeElement("label", { className: "plugin-switch" }, [
      checkbox,
      makeElement("span", { className: "switch-track" }),
      makeElement("span", {
        className: "switch-label",
        textContent: plugin.enabled ? "已启用" : "已停用",
      }),
    ]),
  ]);

  const description = makeElement("p", {
    className: "plugin-description",
    textContent: plugin.description || "未提供功能说明。",
  });

  const foot = makeElement("div", { className: "plugin-card-foot" }, [
    makeElement("code", {
      className: "plugin-id",
      textContent: plugin.id,
    }),
    makeElement("span", {
      className: "plugin-source",
      textContent: plugin.entry
        ? `动态模块 · ${plugin.entry}`
        : "内置功能 · 页面装配",
    }),
  ]);

  card.append(head, description, foot);
  return card;
}

function setCategoryEnabled(category, enabled) {
  for (const plugin of category.plugins) {
    if (plugin.enabled === enabled) continue;
    plugin.enabled = enabled;
    setPluginEnabled(plugin.key, enabled);
  }
  for (const card of elements.sections.querySelectorAll(
    `.plugin-card[data-category="${category.id}"]`,
  )) {
    const plugin = pluginByKey.get(card.dataset.pluginKey);
    if (plugin) updateCard(card, plugin);
  }
  updateCounts();
  applyFilters();
}

function setAllEnabled(enabled) {
  for (const plugin of catalog.plugins) {
    if (plugin.enabled === enabled) continue;
    plugin.enabled = enabled;
    setPluginEnabled(plugin.key, enabled);
  }
  for (const card of elements.sections.querySelectorAll(".plugin-card")) {
    const plugin = pluginByKey.get(card.dataset.pluginKey);
    if (plugin) updateCard(card, plugin);
  }
  updateCounts();
  applyFilters();
}

function renderSections() {
  elements.sections.replaceChildren();
  for (const category of catalog.categories) {
    const { total, enabled } = countsFor(category.plugins);
    const section = makeElement("section", {
      className: "plugin-category-section",
      dataset: { category: category.id },
      "aria-labelledby": `plugin-category-${category.id}`,
    });

    const enableButton = makeElement("button", {
      type: "button",
      className: "category-action",
      textContent: "启用本类",
    });
    enableButton.addEventListener("click", () =>
      setCategoryEnabled(category, true),
    );
    const disableButton = makeElement("button", {
      type: "button",
      className: "category-action",
      textContent: "停用本类",
    });
    disableButton.addEventListener("click", () =>
      setCategoryEnabled(category, false),
    );

    const head = makeElement("div", { className: "category-head" }, [
      makeElement("div", { className: "category-title-group" }, [
        makeElement("span", { className: "category-dot" }),
        makeElement("h2", {
          id: `plugin-category-${category.id}`,
          textContent: category.label,
        }),
        makeElement("span", {
          className: "category-count",
          textContent: `${enabled}/${total}`,
        }),
      ]),
      makeElement("div", { className: "category-actions" }, [
        enableButton,
        disableButton,
      ]),
    ]);
    section.append(head);

    if (category.errors.length > 0) {
      section.append(
        makeElement("p", {
          className: "category-error",
          textContent: category.errors.map((item) => item.error).join("；"),
        }),
      );
    }

    if (category.plugins.length === 0) {
      section.append(
        makeElement("p", {
          className: "category-description",
          textContent:
            category.errors.length > 0
              ? "该分类插件清单加载失败。"
              : "该分类暂无启用的插件清单条目。",
        }),
      );
    } else {
      const grid = makeElement("div", { className: "plugin-grid" });
      for (const plugin of category.plugins) {
        grid.append(createPluginCard(category, plugin));
      }
      section.append(grid);
    }

    elements.sections.append(section);
  }
}

function applyFilters() {
  const needle = query.trim().toLowerCase();
  let visibleCount = 0;
  for (const section of elements.sections.querySelectorAll(
    ".plugin-category-section",
  )) {
    const category = catalog.categories.find(
      (item) => item.id === section.dataset.category,
    );
    if (!category) continue;
    const categoryMatches =
      activeCategory === "all" || activeCategory === category.id;
    if (!categoryMatches) {
      section.hidden = true;
      continue;
    }

    let visibleInCategory = 0;
    for (const card of section.querySelectorAll(".plugin-card")) {
      const plugin = pluginByKey.get(card.dataset.pluginKey);
      if (!plugin) continue;
      const statusMatches =
        activeStatus === "all" ||
        (activeStatus === "enabled" && plugin.enabled) ||
        (activeStatus === "disabled" && !plugin.enabled);
      const kindMatches =
        activeKind === "all" || plugin.kind === activeKind;
      const queryMatches = !needle || card.dataset.search.includes(needle);
      const visible = statusMatches && kindMatches && queryMatches;
      card.hidden = !visible;
      if (visible) {
        visibleInCategory += 1;
        visibleCount += 1;
      }
    }

    const emptyCategory =
      category.plugins.length === 0 &&
      activeStatus === "all" &&
      !needle;
    section.hidden = visibleInCategory === 0 && !emptyCategory;
  }

  if (elements.empty) {
    elements.empty.hidden =
      loading ||
      catalog.plugins.length === 0 ||
      visibleCount > 0 ||
      (activeCategory !== "all" &&
        catalog.categories.find((item) => item.id === activeCategory)
          ?.plugins.length === 0);
  }
}

function renderAll() {
  pluginByKey = new Map(catalog.plugins.map((plugin) => [plugin.key, plugin]));
  if (
    activeCategory !== "all" &&
    !catalog.categories.some((category) => category.id === activeCategory)
  ) {
    activeCategory = "all";
  }
  renderCategoryTabs();
  renderSections();
  updateCounts();
  applyFilters();
}

async function refreshCatalog() {
  loading = true;
  updateStatus();
  if (elements.refresh) elements.refresh.disabled = true;
  try {
    catalog = await loadPluginCatalog();
  } catch (error) {
    catalog = {
      plugins: [],
      categories: PLUGIN_SOURCES.map((source) => ({
        id: source.id,
        label: source.label,
        manifestUrl: source.manifestUrl,
        plugins: [],
        errors: [
          {
            error: error instanceof Error ? error.message : String(error),
          },
        ],
      })),
      errors: [
        {
          error: error instanceof Error ? error.message : String(error),
        },
      ],
    };
  } finally {
    loading = false;
    loaded = true;
    if (elements.refresh) elements.refresh.disabled = false;
    renderAll();
  }
}

elements.themeToggle?.addEventListener("click", () => {
  applyTheme(theme === "dark" ? "light" : "dark");
});

elements.search?.addEventListener("input", () => {
  query = elements.search.value;
  applyFilters();
});

for (const button of elements.kindButtons) {
  button.addEventListener("click", () => {
    activeKind = button.dataset.kind || "all";
    for (const item of elements.kindButtons) {
      const active = item === button;
      item.classList.toggle("is-active", active);
      item.setAttribute("aria-pressed", String(active));
    }
    applyFilters();
  });
}

for (const button of elements.statusButtons) {
  button.addEventListener("click", () => {
    activeStatus = button.dataset.status || "all";
    for (const item of elements.statusButtons) {
      const active = item === button;
      item.classList.toggle("is-active", active);
      item.setAttribute("aria-pressed", String(active));
    }
    applyFilters();
  });
}

elements.refresh?.addEventListener("click", () => {
  void refreshCatalog();
});
elements.enableAll?.addEventListener("click", () => setAllEnabled(true));
elements.disableAll?.addEventListener("click", () => setAllEnabled(false));

window.addEventListener("storage", (event) => {
  if (event.key === PLUGIN_PREFERENCE_STORAGE_KEY) {
    void refreshCatalog();
  }
});

applyTheme(theme, false);
bindThemeStorage(applyTheme);
renderAll();
void refreshCatalog();
