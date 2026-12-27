/**
 * 插件目录检测与本地启用设置。
 * 主页和插件宿主页面共享同一份清单与偏好存储。
 */

export const PLUGIN_PREFERENCE_STORAGE_KEY = "visiblemath:plugins";

export const PLUGIN_KIND_LABELS = Object.freeze({
  module: "动态模块",
  builtin: "内置功能",
});

export const PLUGIN_SOURCES = Object.freeze([
  Object.freeze({
    id: "2d",
    label: "2D 方程绘图器",
    manifestUrl: new URL(
      "../../../plugins/2d/manifest.json",
      import.meta.url,
    ).href,
  }),
  Object.freeze({
    id: "3d",
    label: "3D 方程绘图器",
    manifestUrl: new URL(
      "../../../plugins/3d/manifest.json",
      import.meta.url,
    ).href,
  }),
  Object.freeze({
    id: "geometry",
    label: "平面几何绘图板",
    manifestUrl: new URL(
      "../../../plugins/geometry/manifest.json",
      import.meta.url,
    ).href,
  }),
  Object.freeze({
    id: "stats",
    label: "统计与概率",
    manifestUrl: new URL(
      "../../../plugins/stats/manifest.json",
      import.meta.url,
    ).href,
  }),
]);

export function pluginPreferenceKey(sourceId, pluginId) {
  return `${sourceId}:${pluginId}`;
}

function readPreferences() {
  try {
    const raw = localStorage.getItem(PLUGIN_PREFERENCE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed
      : {};
  } catch {
    return {};
  }
}

export function isPluginEnabled(key, fallback = true) {
  const preferences = readPreferences();
  return typeof preferences[key] === "boolean"
    ? preferences[key]
    : Boolean(fallback);
}

export function setPluginEnabled(key, enabled) {
  const preferences = readPreferences();
  preferences[key] = Boolean(enabled);
  try {
    localStorage.setItem(
      PLUGIN_PREFERENCE_STORAGE_KEY,
      JSON.stringify(preferences),
    );
  } catch {
    /* localStorage may be unavailable */
  }
  return preferences;
}

function fallbackIdFromEntry(entry, index) {
  const path = String(entry ?? "").split("?")[0].split("#")[0];
  const file = path.split("/").filter(Boolean).at(-1) || "";
  const stem = file.replace(/\.[^.]+$/, "").replace(/[^a-z0-9-]/gi, "-");
  return stem || `plugin-${index + 1}`;
}

function normalizeEntry(entry, index) {
  if (typeof entry === "string") {
    const id = fallbackIdFromEntry(entry, index);
    return {
      id,
      name: id,
      version: "",
      description: "",
      entry,
      enabledByDefault: true,
    };
  }
  if (!entry || typeof entry !== "object") return null;
  const relative = String(entry.entry || entry.url || "");
  const declaredId = String(entry.id ?? "").trim();
  if (!declaredId && !relative) return null;
  const id = declaredId || fallbackIdFromEntry(relative, index);
  return {
    id,
    name: String(entry.name ?? "").trim() || id,
    version: String(entry.version ?? "").trim(),
    description: String(entry.description ?? "").trim(),
    entry: relative || null,
    enabledByDefault: entry.enabled !== false,
  };
}

/**
 * 读取所有插件清单。插件条目来自清单元数据，不执行插件代码。
 * 返回 { plugins, errors }，单项或清单失败不会阻断其余检测。
 */
export async function loadPluginCatalog({
  sources = PLUGIN_SOURCES,
  fetchImpl = globalThis.fetch?.bind(globalThis),
} = {}) {
  const plugins = [];
  const errors = [];
  const categories = [];
  if (typeof fetchImpl !== "function") {
    return {
      plugins,
      errors: [{ source: null, error: "当前环境不支持 fetch，无法检测插件" }],
      categories,
    };
  }

  for (const source of sources) {
    const category = {
      id: source.id,
      label: source.label,
      manifestUrl: source.manifestUrl,
      plugins: [],
      errors: [],
    };
    categories.push(category);
    try {
      const response = await fetchImpl(source.manifestUrl, {
        cache: "no-store",
      });
      if (!response.ok) {
        throw new Error(`插件清单加载失败（HTTP ${response.status}）`);
      }
      const manifest = await response.json();
      const entries = Array.isArray(manifest?.plugins)
        ? manifest.plugins
        : [];
      entries.forEach((entry, index) => {
        const plugin = normalizeEntry(entry, index);
        if (!plugin) {
          const item = {
            source,
            error: `第 ${index + 1} 个插件条目无效`,
          };
          errors.push(item);
          category.errors.push(item);
          return;
        }
        const key = pluginPreferenceKey(source.id, plugin.id);
        const record = {
          ...plugin,
          key,
          kind: plugin.entry ? "module" : "builtin",
          sourceId: source.id,
          sourceLabel: source.label,
          manifestUrl: source.manifestUrl,
          enabled: isPluginEnabled(key, plugin.enabledByDefault),
        };
        plugins.push(record);
        category.plugins.push(record);
      });
    } catch (error) {
      const item = {
        source,
        error: error instanceof Error ? error.message : String(error),
      };
      errors.push(item);
      category.errors.push(item);
    }
  }

  return { plugins, errors, categories };
}
