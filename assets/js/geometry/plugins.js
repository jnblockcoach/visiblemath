/**
 * 平面几何画板插件注册与清单加载。
 *
 * 插件对象形状：
 * {
 *   id, name, version, description,
 *   groups?: [{ id, label }],
 *   tools: [{
 *     id, group, label, hint,
 *     onClick(api, context),
 *     onPreview?(api, context),
 *   }],
 *   setup?(api),
 * }
 */

const ID_PATTERN = /^[a-z][a-z0-9-]*$/i;

function requireId(value, label) {
  const id = String(value ?? "").trim();
  if (!ID_PATTERN.test(id)) {
    throw new Error(`${label} id "${id}" 无效，只能包含字母、数字和连字符`);
  }
  return id;
}

function requireText(value, fallback) {
  const text = String(value ?? "").trim();
  return text || fallback;
}

export class GeometryPluginRegistry {
  constructor() {
    this.plugins = new Map();
    this.groups = new Map();
    this.tools = new Map();
  }

  register(plugin, { source = "inline" } = {}) {
    if (!plugin || typeof plugin !== "object") {
      throw new Error("插件必须是一个对象");
    }

    const pluginId = requireId(plugin.id, "插件");
    if (this.plugins.has(pluginId)) {
      throw new Error(`插件 "${pluginId}" 已注册`);
    }
    const pluginName = requireText(plugin.name || plugin.label, pluginId);
    const groupDefinitions = Array.isArray(plugin.groups) ? plugin.groups : [];
    const toolDefinitions = Array.isArray(plugin.tools) ? plugin.tools : [];

    const pendingGroups = [];
    for (const definition of groupDefinitions) {
      if (!definition || typeof definition !== "object") {
        throw new Error(`插件 "${pluginId}" 的分组定义无效`);
      }
      const id = requireId(definition.id, "分组");
      if (this.groups.has(id) || pendingGroups.some((group) => group.id === id)) {
        throw new Error(`插件 "${pluginId}" 的分组 "${id}" 已存在`);
      }
      pendingGroups.push({
        id,
        label: requireText(definition.label, id),
        pluginId,
      });
    }

    const pendingTools = [];
    for (const definition of toolDefinitions) {
      if (!definition || typeof definition !== "object") {
        throw new Error(`插件 "${pluginId}" 的工具定义无效`);
      }
      const id = requireId(definition.id, "工具");
      if (this.tools.has(id) || pendingTools.some((tool) => tool.id === id)) {
        throw new Error(`工具 "${id}" 已存在`);
      }
      if (typeof definition.onClick !== "function") {
        throw new Error(`工具 "${id}" 缺少 onClick 处理函数`);
      }
      const group = requireText(definition.group, pluginId);
      pendingTools.push({
        ...definition,
        id,
        group,
        label: requireText(definition.label, id),
        hint: requireText(definition.hint, ""),
        pluginId,
      });
    }

    const record = {
      id: pluginId,
      name: pluginName,
      version: requireText(plugin.version, "1.0.0"),
      description: requireText(plugin.description, ""),
      source,
      toolIds: pendingTools.map((tool) => tool.id),
      groupIds: pendingGroups.map((group) => group.id),
    };

    for (const group of pendingGroups) this.groups.set(group.id, group);
    for (const tool of pendingTools) this.tools.set(tool.id, tool);
    this.plugins.set(pluginId, record);

    return {
      ...record,
      toolIds: [...record.toolIds],
      groupIds: [...record.groupIds],
    };
  }

  getTool(id) {
    return this.tools.get(id) || null;
  }

  hasTool(id) {
    return this.tools.has(id);
  }

  listTools() {
    return [...this.tools.values()];
  }

  getGroup(id) {
    return this.groups.get(id) || null;
  }

  listGroups() {
    return [...this.groups.values()];
  }

  getPlugin(id) {
    return this.plugins.get(id) || null;
  }

  listPlugins() {
    return [...this.plugins.values()].map((plugin) => ({
      ...plugin,
      toolIds: [...plugin.toolIds],
      groupIds: [...plugin.groupIds],
    }));
  }
}

/**
 * 读取插件清单并逐个动态导入插件模块。
 * 清单格式：{ "plugins": [{ "id", "name", "entry": "./tangent.js" }] }
 */
export async function loadPluginManifest({
  manifestUrl,
  register,
  api,
  shouldLoad = null,
  fetchImpl = globalThis.fetch?.bind(globalThis),
  importImpl = (url) => import(url),
  onError = () => {},
}) {
  if (typeof register !== "function") {
    throw new Error("缺少插件注册函数");
  }
  if (typeof fetchImpl !== "function") {
    throw new Error("当前环境不支持 fetch，无法加载插件清单");
  }

  const response = await fetchImpl(manifestUrl, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`插件清单加载失败（HTTP ${response.status}）`);
  }
  const manifest = await response.json();
  const entries = Array.isArray(manifest?.plugins) ? manifest.plugins : [];
  const results = [];

  for (const entry of entries) {
    if (!entry) continue;
    const relative =
      typeof entry === "string" ? entry : entry.entry || entry.url;
    if (!relative) {
      results.push({
        ok: true,
        skipped: true,
        featureOnly: true,
        id: typeof entry === "object" ? entry.id ?? null : null,
        source: null,
      });
      continue;
    }

    let pluginUrl = null;
    try {
      pluginUrl = new URL(relative, manifestUrl).href;
      const include =
        typeof shouldLoad === "function"
          ? await shouldLoad(entry)
          : !(typeof entry === "object" && entry.enabled === false);
      if (!include) {
        results.push({
          ok: true,
          skipped: true,
          disabled: true,
          id: typeof entry === "object" ? entry.id ?? null : null,
          source: pluginUrl,
        });
        continue;
      }
      const module = await importImpl(pluginUrl);
      const plugin = module?.default ?? module?.plugin;
      if (!plugin) {
        throw new Error("插件模块需要默认导出插件对象");
      }
      const declaredId =
        typeof entry === "object" ? String(entry.id ?? "").trim() : "";
      if (declaredId && String(plugin.id ?? "").trim() !== declaredId) {
        throw new Error(
          `插件 id 不一致：清单为 "${declaredId}"，模块为 "${plugin.id ?? ""}"`,
        );
      }
      const registered = await register(plugin, { source: pluginUrl });
      if (typeof plugin.setup === "function") {
        await plugin.setup(api);
      }
      results.push({
        ok: true,
        id: registered?.id || plugin.id,
        source: pluginUrl,
      });
    } catch (error) {
      const normalized =
        error instanceof Error ? error : new Error(String(error));
      results.push({
        ok: false,
        source: pluginUrl || null,
        error: normalized.message,
      });
      onError(normalized, entry);
    }
  }

  return results;
}
