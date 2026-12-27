import test from "node:test";
import assert from "node:assert/strict";
import {
  PLUGIN_KIND_LABELS,
  PLUGIN_PREFERENCE_STORAGE_KEY,
  isPluginEnabled,
  loadPluginCatalog,
  pluginPreferenceKey,
  setPluginEnabled,
} from "../assets/js/shared/plugin-settings.js";

function installStorageMock() {
  const original = globalThis.localStorage;
  const values = new Map();
  globalThis.localStorage = {
    getItem(key) {
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      values.set(key, String(value));
    },
    removeItem(key) {
      values.delete(key);
    },
  };
  return () => {
    if (original === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = original;
  };
}

test("plugin preferences default to enabled and can be persisted", () => {
  const restore = installStorageMock();
  try {
    const key = pluginPreferenceKey("geometry", "tangent");
    assert.equal(isPluginEnabled(key, true), true);
    assert.equal(isPluginEnabled(key, false), false);
    setPluginEnabled(key, false);
    assert.equal(isPluginEnabled(key, true), false);
    assert.equal(
      globalThis.localStorage.getItem(PLUGIN_PREFERENCE_STORAGE_KEY),
      '{"geometry:tangent":false}',
    );
    setPluginEnabled(key, true);
    assert.equal(isPluginEnabled(key, false), true);
  } finally {
    restore();
  }
});

test("plugin catalog reads manifest metadata without importing plugin code", async () => {
  const restore = installStorageMock();
  try {
    const key = pluginPreferenceKey("geometry", "tangent");
    setPluginEnabled(key, false);
    const source = {
      id: "geometry",
      label: "平面几何绘图板",
      manifestUrl: "https://example.test/plugins/geometry/manifest.json",
    };
    let options = null;
    const catalog = await loadPluginCatalog({
      sources: [source],
      fetchImpl: async (url, requestOptions) => {
        assert.equal(url, source.manifestUrl);
        options = requestOptions;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            plugins: [
              {
                id: "tangent",
                name: "切线",
                version: "1.0.0",
                description: "由一点和一圆创建两条切线",
                entry: "./tangent.js",
              },
              {
                id: "demo",
                name: "演示",
                entry: "./demo.js",
                enabled: false,
              },
              {
                id: "feature-only",
                name: "内置功能",
                description: "无独立模块入口的功能插件",
              },
            ],
          }),
        };
      },
    });

    assert.equal(options.cache, "no-store");
    assert.equal(catalog.errors.length, 0);
    assert.equal(catalog.plugins.length, 3);
    assert.equal(catalog.categories.length, 1);
    assert.equal(catalog.categories[0].plugins.length, 3);
    const tangent = catalog.plugins.find((plugin) => plugin.id === "tangent");
    assert.equal(tangent.key, "geometry:tangent");
    assert.equal(tangent.name, "切线");
    assert.equal(tangent.version, "1.0.0");
    assert.equal(tangent.sourceLabel, "平面几何绘图板");
    assert.equal(tangent.enabled, false);
    assert.equal(tangent.kind, "module");
    const demo = catalog.plugins.find((plugin) => plugin.id === "demo");
    assert.equal(demo.enabled, false);
    const featureOnly = catalog.plugins.find(
      (plugin) => plugin.id === "feature-only",
    );
    assert.equal(featureOnly.entry, null);
    assert.equal(featureOnly.enabled, true);
    assert.equal(featureOnly.kind, "builtin");
    assert.equal(PLUGIN_KIND_LABELS.module, "动态模块");
    assert.equal(PLUGIN_KIND_LABELS.builtin, "内置功能");
    setPluginEnabled(demo.key, true);
    const updated = await loadPluginCatalog({
      sources: [source],
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          plugins: [{ id: "demo", name: "演示", entry: "./demo.js", enabled: false }],
        }),
      }),
    });
    assert.equal(updated.plugins[0].enabled, true);
  } finally {
    restore();
  }
});

test("plugin catalog reports manifest fetch failures without throwing", async () => {
  const source = {
    id: "broken",
    label: "损坏的清单",
    manifestUrl: "https://example.test/missing.json",
  };
  const catalog = await loadPluginCatalog({
    sources: [source],
    fetchImpl: async () => ({ ok: false, status: 404 }),
  });
  assert.equal(catalog.plugins.length, 0);
  assert.equal(catalog.errors.length, 1);
  assert.match(catalog.errors[0].error, /HTTP 404/);
});
