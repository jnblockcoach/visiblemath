import test from "node:test";
import assert from "node:assert/strict";
import {
  GeometryPluginRegistry,
  loadPluginManifest,
} from "../assets/js/geometry/plugins.js";
import { Scene } from "../assets/js/geometry/model.js";
import tangentPlugin from "../plugins/geometry/tangent.js";

test("geometry plugin registry registers groups and tools and rejects duplicates", () => {
  const registry = new GeometryPluginRegistry();
  const plugin = {
    id: "demo",
    name: "示例插件",
    version: "1.2.3",
    groups: [{ id: "ext", label: "扩展" }],
    tools: [
      {
        id: "demo-tool",
        group: "ext",
        label: "示例工具",
        hint: "示例提示",
        onClick() {},
      },
    ],
  };

  const registered = registry.register(plugin, { source: "unit-test" });
  assert.equal(registered.id, "demo");
  assert.deepEqual(registered.toolIds, ["demo-tool"]);
  assert.deepEqual(registered.groupIds, ["ext"]);
  assert.equal(registry.getTool("demo-tool").pluginId, "demo");
  assert.equal(registry.getGroup("ext").label, "扩展");
  assert.equal(registry.getPlugin("demo").source, "unit-test");
  assert.equal(registry.listPlugins().length, 1);

  assert.throws(() => registry.register(plugin), /已注册/);
  assert.throws(
    () =>
      registry.register({
        id: "other",
        tools: [{ id: "demo-tool", onClick() {} }],
      }),
    /已存在/,
  );
  assert.throws(
    () => registry.register({ id: "broken", tools: [{ id: "no-click" }] }),
    /onClick/,
  );
});

test("plugin manifest loader resolves entries, runs setup and reports failures", async () => {
  const registry = new GeometryPluginRegistry();
  const events = [];
  let fetchedUrl = null;
  const results = await loadPluginManifest({
    manifestUrl: "https://example.test/plugins/geometry/manifest.json",
    fetchImpl: async (url, options) => {
      fetchedUrl = url;
      assert.equal(options.cache, "no-store");
      return {
        ok: true,
        status: 200,
        json: async () => ({
          plugins: [
            { id: "ok", entry: "./ok.js" },
          { id: "bad", entry: "./bad.js" },
          { id: "disabled", entry: "./disabled.js", enabled: false },
          { id: "feature-only", name: "内置功能" },
          ],
        }),
      };
    },
    importImpl: async (url) => {
      events.push(["import", url]);
      if (url.endsWith("/ok.js")) {
        return {
          default: {
            id: "ok",
            name: "OK",
            tools: [{ id: "ok-tool", onClick() {} }],
            setup(api) {
              events.push(["setup", api.tag]);
            },
          },
        };
      }
      throw new Error("模块不存在");
    },
    register: async (plugin, meta) => {
      const record = registry.register(plugin, meta);
      events.push(["register", plugin.id, meta.source]);
      return record;
    },
    api: { tag: "plugin-api" },
    onError: (error, entry) => {
      events.push(["error", error.message, Boolean(entry)]);
    },
  });

  assert.equal(
    fetchedUrl,
    "https://example.test/plugins/geometry/manifest.json",
  );
  assert.equal(results.length, 4);
  assert.equal(results[0].ok, true);
  assert.equal(results[0].source, "https://example.test/plugins/geometry/ok.js");
  assert.equal(results[1].ok, false);
  assert.match(results[1].error, /模块不存在/);
  assert.equal(results[2].skipped, true);
  assert.equal(results[2].disabled, true);
  assert.equal(results[2].id, "disabled");
  assert.equal(results[3].skipped, true);
  assert.equal(results[3].featureOnly, true);
  assert.equal(results[3].id, "feature-only");
  assert.equal(registry.hasTool("ok-tool"), true);
  assert.equal(
    events.some((event) => event[0] === "setup" && event[1] === "plugin-api"),
    true,
  );
  assert.equal(events.filter((event) => event[0] === "error").length, 1);
  assert.equal(events.some((event) => event[0] === "import" && event[1].includes("disabled")), false);

  await assert.rejects(
    () =>
      loadPluginManifest({
        manifestUrl: "https://example.test/missing.json",
        fetchImpl: async () => ({ ok: false, status: 404 }),
        register: () => {},
        api: {},
      }),
    /HTTP 404/,
  );
});

test("plugin manifest loader honors shouldLoad and validates manifest ids", async () => {
  const imported = [];
  const results = await loadPluginManifest({
    manifestUrl: "https://example.test/plugins/geometry/manifest.json",
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        plugins: [
          { id: "skip-me", entry: "./skip.js" },
          { id: "mismatch", entry: "./mismatch.js" },
        ],
      }),
    }),
    importImpl: async (url) => {
      imported.push(url);
      if (url.endsWith("/mismatch.js")) {
        return {
          default: {
            id: "other-id",
            tools: [{ id: "other-tool", onClick() {} }],
          },
        };
      }
      return {
        default: {
          id: "skip-me",
          tools: [{ id: "skip-tool", onClick() {} }],
        },
      };
    },
    shouldLoad: (entry) => entry.id !== "skip-me",
    register: () => {
      throw new Error("不应注册");
    },
    api: {},
  });

  assert.equal(results[0].skipped, true);
  assert.equal(results[0].disabled, true);
  assert.equal(imported.length, 1);
  assert.equal(results[1].ok, false);
  assert.match(results[1].error, /插件 id 不一致/);
});

function tangentHarness({ objects = [], points = [], addObjects } = {}) {
  const state = {
    points: [...points],
    objects: [...objects],
    added: null,
    resetCount: 0,
    hintCount: 0,
    toasts: [],
  };
  const api = {
    objectsFromPending: () => state.objects,
    pointsFromPending: () => state.points,
    pushPendingObject: (object) => state.objects.push(object),
    pushPendingPoint: (point) => state.points.push(point),
    getOrCreatePointFromClick: (hit, world) =>
      hit?.type === "point"
        ? hit
        : {
            id: "new-point",
            type: "point",
            subtype: "free",
            valid: true,
            x: world.x,
            y: world.y,
          },
    addObjects:
      addObjects ||
      ((newObjects, options) => {
        state.added = { objects: newObjects, options };
        return newObjects.map((object, index) => ({
          ...object,
          id: `new-${index}`,
        }));
      }),
    resetToolState: () => {
      state.resetCount += 1;
      state.points = [];
      state.objects = [];
    },
    updateToolHint: () => {
      state.hintCount += 1;
    },
    showToast: (message, tone) => {
      state.toasts.push({ message, tone });
    },
  };
  return { api, state };
}

const CIRCLE = {
  id: "c1",
  type: "circle",
  valid: true,
  center: { x: 0, y: 0 },
  radius: 1,
};
const POINT = {
  id: "p1",
  type: "point",
  subtype: "free",
  valid: true,
  x: 2,
  y: 0,
};

test("tangent plugin creates two tangent points and two tangent lines from a circle and external point", () => {
  const tool = tangentPlugin.tools[0];
  const { api, state } = tangentHarness({ objects: [CIRCLE] });
  tool.onClick(api, { hit: POINT, world: { x: 2, y: 0 } });

  assert.ok(state.added);
  assert.equal(state.added.options.select, true);
  assert.equal(state.added.objects.length, 4);
  const tangentPoints = state.added.objects.filter(
    (object) => object.type === "point" && object.subtype === "tangent",
  );
  const tangentLines = state.added.objects.filter(
    (object) => object.type === "line" && object.subtype === "tangent",
  );
  assert.equal(tangentPoints.length, 2);
  assert.equal(tangentLines.length, 2);
  assert.deepEqual(
    tangentPoints.map((object) => object.branch).sort(),
    [0, 1],
  );
  assert.ok(
    [...tangentPoints, ...tangentLines].every(
      (object) => object.circleId === CIRCLE.id && object.pointId === POINT.id,
    ),
  );
  assert.equal(state.resetCount, 1);
  assert.equal(state.hintCount, 1);
  assert.match(state.toasts.at(-1).message, /两条切线/);

  const reverse = tangentHarness({ points: [POINT] });
  tool.onClick(reverse.api, { hit: CIRCLE, world: { x: 1, y: 0 } });
  assert.equal(reverse.state.added.objects.length, 4);

  const blankClick = tangentHarness({ objects: [CIRCLE] });
  tool.onClick(blankClick.api, { hit: null, world: { x: 3, y: 0 } });
  assert.equal(blankClick.state.added.objects.length, 4);
  assert.ok(
    blankClick.state.added.objects.every(
      (object) => object.pointId === "new-point",
    ),
  );
});

test("tangent plugin rejects points inside the circle and previews external tangents", () => {
  const tool = tangentPlugin.tools[0];
  const inside = tangentHarness({ objects: [CIRCLE] });
  tool.onClick(inside.api, {
    hit: { ...POINT, id: "inside", x: 0.5, y: 0 },
    world: { x: 0.5, y: 0 },
  });
  assert.equal(inside.state.added, null);
  assert.equal(inside.state.toasts.at(-1).tone, "error");
  assert.equal(inside.state.resetCount, 1);

  const previewHarness = tangentHarness({ objects: [CIRCLE] });
  const preview = tool.onPreview(previewHarness.api, {
    pointer: {
      hit: null,
      world: { x: 2, y: 0 },
      snap: null,
    },
  });
  assert.equal(preview.points.length, 2);
  assert.equal(preview.segments.length, 2);
  assert.match(preview.label.text, /两条切线/);
});

test("tangent plugin output integrates with the geometry scene model", () => {
  const scene = new Scene();
  const center = scene.add({ type: "point", subtype: "free", x: 0, y: 0 });
  const rim = scene.add({ type: "point", subtype: "free", x: 1, y: 0 });
  const circle = scene.add({
    type: "circle",
    subtype: "center-point",
    centerId: center.id,
    radiusPointId: rim.id,
  });
  const external = scene.add({ type: "point", subtype: "free", x: 2, y: 0 });
  const tool = tangentPlugin.tools[0];
  const { api, state } = tangentHarness({
    objects: [circle],
    addObjects: (objects) => {
      const added = scene.addMany(objects);
      scene.recompute();
      return added;
    },
  });
  tool.onClick(api, { hit: external, world: { x: 2, y: 0 } });

  const tangentPoints = scene.objects.filter(
    (object) => object.type === "point" && object.subtype === "tangent",
  );
  const tangentLines = scene.objects.filter(
    (object) => object.type === "line" && object.subtype === "tangent",
  );
  assert.equal(tangentPoints.length, 2);
  assert.equal(tangentLines.length, 2);
  assert.ok(tangentPoints.every((point) => point.valid));
  assert.ok(tangentLines.every((line) => line.valid));
  for (const point of tangentPoints) {
    assert.ok(Math.abs(Math.hypot(point.x, point.y) - 1) < 1e-9);
  }
  for (const line of tangentLines) {
    const lineDistance =
      Math.abs(
        (line.b.x - line.a.x) * (external.y - line.a.y) -
          (line.b.y - line.a.y) * (external.x - line.a.x),
      ) / Math.hypot(line.b.x - line.a.x, line.b.y - line.a.y);
    assert.ok(lineDistance < 1e-9);
  }
  assert.equal(state.resetCount, 1);
});
