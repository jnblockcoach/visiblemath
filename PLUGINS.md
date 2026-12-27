# VisibleMath 插件开发说明

VisibleMath 的功能点按项目四大功能分类组织为插件，并由主页「插件」按钮进入的独立页面 `/plugins/` 统一管理。

本文档说明插件的分类、清单格式、内置功能插件与动态模块插件的开发方式，以及测试与验收流程。

## 1. 插件体系概览

当前固定为 4 个分类，对应项目的 4 大功能：

| 分类 ID | 分类名称 | 清单文件 | 当前数量 |
| --- | --- | --- | --- |
| `2d` | 2D 方程绘图器 | `plugins/2d/manifest.json` | 10 |
| `3d` | 3D 方程绘图器 | `plugins/3d/manifest.json` | 12 |
| `geometry` | 平面几何绘图板 | `plugins/geometry/manifest.json` | 39 |
| `stats` | 统计与概率 | `plugins/stats/manifest.json` | 33 |

插件分两种实现类型：

- **内置功能**：清单条目没有 `entry` 字段。插件实现已经装配在对应页面代码中，由插件设置控制显示、隐藏或禁用。
- **动态模块**：清单条目包含 `entry` 字段，指向一个 ES Module。页面按需动态 `import()` 模块，并将插件声明注册到页面。

目前动态模块加载器接入了平面几何绘图板，示例插件为「切线」（`plugins/geometry/tangent.js`）。其余 3 个分类以清单 + 页面功能装配为主。

## 2. 目录结构

```text
.
├── plugins/
│   ├── index.html               独立插件管理页面
│   ├── 2d/manifest.json         2D 功能插件清单
│   ├── 3d/manifest.json         3D 功能插件清单
│   ├── geometry/
│   │   ├── manifest.json        平面几何插件清单
│   │   └── tangent.js           切线动态模块
│   └── stats/manifest.json      统计与概率插件清单
├── assets/
│   ├── css/plugins.css          插件管理页面样式
│   └── js/
│       ├── plugins-page.js      插件管理页面交互
│       ├── shared/plugin-settings.js
│       │                        插件清单读取与本地偏好
│       └── geometry/plugins.js  几何插件注册表与动态加载器
└── tests/
    ├── plugin-manifests.test.mjs
    ├── plugin-settings.test.mjs
    └── geometry-plugins.test.mjs
```

## 3. 插件清单格式

每个分类的 `manifest.json` 结构如下：

```json
{
  "plugins": [
    {
      "id": "explicit",
      "name": "显式函数",
      "version": "1.0.0",
      "description": "绘制 y = f(x)、x = f(y) 等显式函数曲线。"
    },
    {
      "id": "tangent",
      "name": "切线",
      "version": "1.0.0",
      "description": "选择一点和一圆，自动创建两个切点与两条切线。",
      "entry": "./tangent.js"
    }
  ]
}
```

字段说明：

- `id`：必填，分类内唯一。建议只使用小写字母、数字和连字符。
- `name`：必填，插件管理页面显示的名称。
- `version`：建议填写，插件管理页面会显示为 `v1.0.0`。
- `description`：必填，供插件管理页面展示和搜索。
- `entry`：可选，只有动态模块需要。相对于当前清单文件的模块路径。
- `enabled`：可选，默认 `true`。可显式设为 `false`，但用户在管理页面中的选择会覆盖该默认值。

清单条目只有包含 `entry` 时，插件管理页面才会将它标记为「动态模块」；否则标记为「内置功能」。

## 4. 内置功能插件开发

内置功能插件由两部分组成：

1. 在对应分类的 `manifest.json` 中增加条目，不写 `entry`。
2. 在对应页面代码中接入启用检查，并在插件停用时隐藏、禁用或拒绝相关操作。

### 4.1 读取设置

页面通过共享模块读取偏好：

```js
import {
  isPluginEnabled,
  pluginPreferenceKey,
} from "../shared/plugin-settings.js";

function featureEnabled(id) {
  return isPluginEnabled(pluginPreferenceKey("2d", id), true);
}

if (!featureEnabled("polar")) {
  // 隐藏入口、禁用控件，或提示该功能已停用
}
```

偏好键格式为 `${分类ID}:${插件ID}`，例如 `2d:polar`、`geometry:tangent`、`stats:dist-normal`。

### 4.2 行为约定

插件停用后应至少满足：

- 直接操作型功能：隐藏按钮、工具或选项，或将其禁用。
- 输入型功能：拒绝创建已停用类型的表达式，并给出明确提示。
- 面板 / 设置型功能：隐藏面板、卡片或设置项。
- 模式型功能：若当前模式被停用，自动回退到其它可用模式；全部模式停用时显示空状态。
- 页面不能因为插件停用而抛异常，需处理全部功能停用、全部分布停用、全部工具停用等边界情况。

设置修改后不会热更新已经打开的页面，用户重新打开或刷新对应页面后生效。

### 4.3 平面几何内置工具

平面几何的全部工具栏工具都由清单条目控制：

- 工具 `id` 必须与 `assets/js/geometry/app.js` 中 `BASE_TOOL_GROUPS` 的工具 `id` 一致。
- 页面通过 `rebuildToolCatalog()` 按 `geometry:<toolId>` 过滤内置工具。
- 新增内置工具时，需要同时更新：
  - `plugins/geometry/manifest.json`
  - `BASE_TOOL_GROUPS` 中的工具定义
  - `handleToolClick()` 中对应工具处理逻辑
- 若某个分组下所有工具都停用，该分组标签会隐藏。

### 4.4 其它分类

`2d/app.js`、`3d/app.js`、`stats/app.js` 各自内置了 `featureEnabled(id)` 或 `featureIdsForResult` 等辅助函数。新增功能点时，在清单中登记后，在对应渲染或事件入口处加入启用判断即可。

## 5. 动态模块插件开发（平面几何）

动态模块插件目前运行在平面几何绘图板中。模块必须是本地 ES Module，默认导出插件对象。

### 5.1 模块格式

```js
export default {
  id: "my-plugin",
  name: "我的插件",
  version: "1.0.0",
  description: "插件功能说明。",
  groups: [
    { id: "my-group", label: "我的分组" },
  ],
  setup(api) {
    // 可选：注册完成后调用
  },
  tools: [
    {
      id: "my-tool",
      group: "construct",
      label: "我的工具",
      hint: "在画布上的操作提示",
      onClick(api, context) {},
      onPreview(api, context) {},
    },
  ],
};
```

约束：

- `plugin.id` 必须与清单条目的 `id` 一致，否则加载器会报错并跳过。
- `tool.id` 全局唯一，不能与已有内置工具或其它插件工具冲突，否则冲突项不会加入工具栏。
- `tool.group` 可以是已有分组（`draw` / `construct` / `transform` / `measure` / `constraint`），也可以是 `groups` 中声明的新分组。
- `onClick` 是必需函数；`onPreview`、`setup`、`groups` 为可选。
- 模块代码是本地受信任代码，与页面共享浏览器权限，没有沙箱隔离。

### 5.2 在清单中登记

在 `plugins/geometry/manifest.json` 中增加包含 `entry` 的条目：

```json
{
  "id": "my-plugin",
  "name": "我的插件",
  "version": "1.0.0",
  "description": "插件功能说明。",
  "entry": "./my-plugin.js"
}
```

模块文件放在 `plugins/geometry/my-plugin.js`。`entry` 相对清单文件解析，并使用浏览器原生动态导入加载。

### 5.3 插件 API

`onClick`、`onPreview` 和 `setup` 都会收到 `api` 对象。当前提供：

| API | 说明 |
| --- | --- |
| `scene` | 当前平面几何 `Scene` 实例 |
| `renderer` | 当前 `GeometryRenderer` 实例 |
| `activeTool` | 当前工具 ID（只读 getter） |
| `selection` | 当前选中对象 ID 集合的副本（只读 getter） |
| `pointsFromPending()` | 当前待选点对象数组 |
| `objectsFromPending()` | 当前待选对象数组 |
| `pushPendingPoint(point)` | 将点加入待选状态并刷新预览 |
| `pushPendingObject(object)` | 将对象加入待选状态并刷新预览 |
| `getOrCreatePointFromClick(hit, world)` | 命中已有点时复用，否则根据命中对象创建依附点或在空白处创建自由点 |
| `addObject(object, options)` | 向场景添加对象；`options.select` 可自动选中，`options.history` 控制撤销快照 |
| `addObjects(objects, options)` | 批量添加对象 |
| `setSelection(ids)` | 设置当前选择并刷新对象列表 / 属性面板 |
| `showToast(message, tone)` | 显示画布提示；`tone` 可为 `"error"` 等 |
| `resetToolState()` | 清空当前工具栏待选状态 |
| `updateToolHint()` | 刷新工具栏提示文本 |
| `refreshAll()` | 刷新场景、列表、属性面板、历史和约束提示 |
| `requestRender()` | 请求重绘画布 |

`onClick(api, context)` 的 `context`：

```js
{
  screen,     // 画布像素坐标 { x, y }
  rawWorld,   // 未吸附的世界坐标 { x, y }
  world,      // 吸附后的世界坐标 { x, y }
  snap,       // { world, point, type }
  hit,        // 命中对象（含 type、id、valid 等字段），未命中时为 null
}
```

`onPreview(api, context)` 的 `context` 包含 `preview`、`pendingPoints`、`pendingObjects` 和 `pointer`。返回 `undefined` 时使用画板默认预览；返回预览对象时覆盖默认预览。预览对象支持字段：

- `points: [{ x, y }]`
- `segments: [[pointA, pointB]]`
- `lines: [[pointA, pointB]]`
- `circle: { center, radius }`
- `polygon: [point]`
- `snap: { x, y }`
- `marquee: { x1, y1, x2, y2 }`
- `label: { text, x?, y? }`

### 5.4 完整示例：两点中点

在 `plugins/geometry/midpoint-demo.js` 中创建一个演示插件：

```js
export default {
  id: "midpoint-demo",
  name: "两点中点",
  version: "1.0.0",
  description: "依次选择两个点，创建动态中点。",
  tools: [
    {
      id: "midpoint-demo-tool",
      group: "construct",
      label: "演示中点",
      hint: "依次点击两个点，创建它们的中点",
      onClick(api, context) {
        const point = api.getOrCreatePointFromClick(
          context.hit,
          context.world,
        );
        const pending = api.pointsFromPending();
        if (pending.length === 0) {
          api.pushPendingPoint(point);
          return;
        }
        const first = pending[0];
        if (first.id === point.id) {
          api.showToast("请选择两个不同的点。", "error");
          return;
        }
        api.addObject(
          {
            type: "point",
            subtype: "midpoint",
            pointIds: [first.id, point.id],
          },
          { select: true },
        );
        api.resetToolState();
        api.updateToolHint();
      },
    },
  ],
};
```

然后在 `plugins/geometry/manifest.json` 注册：

```json
{
  "id": "midpoint-demo",
  "name": "两点中点",
  "version": "1.0.0",
  "description": "依次选择两个点，创建动态中点。",
  "entry": "./midpoint-demo.js"
}
```

更完整的真实示例见 `plugins/geometry/tangent.js`，其中包含：

- 鼠标移动时的切线与切点预览
- 点和圆的顺序兼容
- 点在圆上 / 圆内 / 圆外三种情况
- 通过 `assets/js/geometry/geometry.js` 中的 `tangentPoints` 等几何工具函数计算切点

### 5.5 动态运行时注册

几何页面还暴露了运行时 API：

```js
await window.VisibleMathGeometry.registerPlugin(pluginObject);
```

可用方法：

- `registerPlugin(plugin)`：注册插件并执行 `setup`
- `listPlugins()`：列出已加载的动态插件
- `listTools()`：列出当前可用工具 ID
- `getWarnings()`：查看工具 ID 冲突等提示

## 6. 插件管理页面与偏好设置

独立页面 `/plugins/` 读取四个清单，展示：

- 分类、启用状态、插件类型（动态模块 / 内置功能）筛选
- 插件名称、版本、说明、类型标签和来源
- 单个插件开关
- 每个分类的「启用本类 / 停用本类」
- 全局「全部启用 / 全部停用」
- 搜索与「重新检测」

偏好存储：

- `localStorage` 键：`visiblemath:plugins`
- 存储格式：`{ "2d:polar": false, "geometry:tangent": true }`
- 默认值：`true`（清单中显式设置 `enabled: false` 时默认关闭）

修改后，对应工具页面在下次打开或刷新时读取新设置。

## 7. 添加插件的检查清单

### 新增内置功能

1. 在对应分类清单中添加条目（无 `entry`）。
2. 在对应页面实现或接入功能。
3. 用 `isPluginEnabled(pluginPreferenceKey(...))` 控制显示、禁用或拒绝操作。
4. 处理停用后的空状态、回退逻辑。
5. 如为平面几何工具，同步更新 `plugins/geometry/manifest.json`、`BASE_TOOL_GROUPS` 和 `handleToolClick()`。

### 新增动态模块（平面几何）

1. 在 `plugins/geometry/` 下新增 ES Module 文件，默认导出插件对象。
2. 在 `plugins/geometry/manifest.json` 中登记相同 `id` 与 `entry`。
3. 确保工具 ID 不与内置工具或其它插件冲突。
4. 如使用新分组，声明 `groups`；使用已有分组则填写已有 group id。
5. 测试停用后模块不会被导入、工具不会出现；启用后恢复。

### 通用验证

```bash
node --test tests/*.test.mjs
```

重点测试文件：

- `tests/plugin-manifests.test.mjs`：清单格式、分类完整性与动态模块区分
- `tests/plugin-settings.test.mjs`：偏好存储、清单读取与类型标记
- `tests/geometry-plugins.test.mjs`：插件注册表、清单加载、切线插件与模型集成
- 如修改页面逻辑，补充对应数学 / 模型测试

手动验收：

1. 运行 `./start.sh`，打开 <http://localhost:9999/plugins/>。
2. 确认新插件出现在正确分类，类型标签正确。
3. 停用插件后刷新对应工具页面，确认入口隐藏或操作被拒绝。
4. 重新启用后刷新页面，确认功能恢复。
5. 回归测试其它分类页面，确保停用边界场景不报错。

## 8. 约定与注意事项

- 清单条目 `id` 在同一分类内必须唯一；工具 ID 在整个平面几何工具集中必须唯一。
- 动态模块的 `plugin.id` 必须与清单 `id` 完全一致。
- 不要把用户输入作为插件模块 URL 或执行任意动态代码；插件清单和模块均视为本地可信资源。
- 插件页面只读取清单元数据，不会为了展示而执行内置功能模块代码；动态模块只有在对应页面按设置加载时才会执行。
- 修改插件后无需构建步骤，直接通过 HTTP 刷新页面即可；项目没有打包器。
- 新增动态模块时注意同步调整相关测试中关于动态模块数量的断言。
- 页面自身的公式、参数和几何工程仍按原有方式处理；插件偏好是额外保存在浏览器本地的设置。
