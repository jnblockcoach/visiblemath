/**
 * 共享数学屏幕键盘，供 2D / 3D 方程绘图器复用。
 */
const TABS = [
  { id: "letters", label: "字母" },
  { id: "greek", label: "希腊字母" },
  { id: "numbers", label: "数字" },
  { id: "operators", label: "运算" },
  { id: "functions", label: "函数" },
];

const ROLE_LABELS = {
  coordinate: "坐标",
  constant: "常数",
  parameter: "参数",
};

const isLetterChar = (ch) =>
  typeof ch === "string" &&
  [...ch].length === 1 &&
  (/^[A-Za-z]$/.test(ch) || /\p{Script=Greek}/u.test(ch));

const isDigitChar = (ch) =>
  typeof ch === "string" && /^[0-9]$/.test(ch);

export function createMathKeyboard({
  compileEquation,
  getFunctionArity,
  FUNCTION_GROUPS,
  GREEK_LOWER,
  GREEK_UPPER,
  LATIN_LOWER,
  LATIN_UPPER,
  symbolName,
  symbolRole,
  renderLatexInto,
  maxLength = 200,
}) {
  const dialog = document.getElementById("keyboardDialog");
  const titleElement = document.getElementById("keyboardTitle");
  const input = document.getElementById("keyboardInput");
  const preview = document.getElementById("keyboardPreview");
  const tabsElement = document.getElementById("keyboardTabs");
  const panelsElement = document.getElementById("keyboardPanels");
  const applyButton = document.getElementById("keyboardApply");
  const cancelButton = document.getElementById("keyboardCancel");
  const backspaceButton = document.getElementById("keyboardBackspace");
  const clearButton = document.getElementById("keyboardClear");

  let selection = { start: 0, end: 0 };
  let onSubmit = null;
  let lastValid = null;
  let activeTab = "letters";

  function syncSelection() {
    const value = input.value;
    selection = {
      start: input.selectionStart ?? value.length,
      end: input.selectionEnd ?? value.length,
    };
  }

  function insert(text, caretBack = 0, kind = "operator") {
    const value = input.value;
    const start = Math.max(
      0,
      Math.min(selection.start, value.length),
    );
    const end = Math.max(
      start,
      Math.min(selection.end, value.length),
    );

    const first = [...text][0] ?? "";
    const last = [...text].at(-1) ?? "";
    const before = start > 0 ? value[start - 1] : "";
    const after = end < value.length ? value[end] : "";

    let prefix = "";
    let suffix = "";

    // 自动补乘号，避免 a + cos 变成已知函数 acos 之类的歧义
    if (kind === "symbol" || kind === "function") {
      if (
        isLetterChar(first) &&
        (isLetterChar(before) || isDigitChar(before) || before === ")")
      ) {
        prefix = "*";
      }
      if (
        kind === "symbol" &&
        isLetterChar(last) &&
        (isLetterChar(after) || isDigitChar(after))
      ) {
        suffix = "*";
      }
    } else if (kind === "digit") {
      if (
        isDigitChar(first) &&
        (isLetterChar(before) || before === ")")
      ) {
        prefix = "*";
      }
    }

    const inserted = `${prefix}${text}${suffix}`;
    if (value.length - (end - start) + inserted.length > maxLength) return;

    input.value =
      value.slice(0, start) + inserted + value.slice(end);

    const caret = start + prefix.length + text.length - caretBack;
    selection = { start: caret, end: caret };

    input.focus({ preventScroll: true });
    input.setSelectionRange(caret, caret);
    updatePreview();
  }

  function backspace() {
    let start = selection.start;
    let end = selection.end;

    if (document.activeElement === input) {
      start = input.selectionStart ?? start;
      end = input.selectionEnd ?? end;
    }

    if (start === end && start > 0) {
      start -= 1;
    }

    input.value =
      input.value.slice(0, start) + input.value.slice(end);
    selection = { start, end: start };

    input.focus({ preventScroll: true });
    input.setSelectionRange(start, start);
    updatePreview();
  }

  function clearInput() {
    input.value = "";
    selection = { start: 0, end: 0 };
    input.focus({ preventScroll: true });
    updatePreview();
  }

  function updatePreview() {
    preview.replaceChildren();
    const expression = input.value.trim();
    const result = expression ? compileEquation(expression) : null;
    lastValid = null;

    if (!expression) {
      const hint = document.createElement("span");
      hint.className = "keyboard-preview-hint";
      hint.textContent = "输入函数或方程后，这里会显示 LaTeX 预览";
      preview.append(hint);
      applyButton.disabled = true;
      return;
    }

    if (result?.error) {
      const error = document.createElement("span");
      error.className = "keyboard-preview-error";
      error.textContent = result.error;
      preview.append(error);
      applyButton.disabled = true;
      return;
    }

    const math = document.createElement("div");
    math.className = "keyboard-preview-math";
    renderLatexInto(math, result.latex, expression);
    preview.append(math);

    if (result.parameters.length > 0) {
      const meta = document.createElement("div");
      meta.className = "keyboard-preview-meta";
      meta.textContent = `参数：${result.parameters.join("、")}`;
      preview.append(meta);
    }

    lastValid = result;
    applyButton.disabled = false;
  }

  function makeKey({
    label,
    insertText,
    caretBack = 0,
    title,
    className = "",
    kind = "operator",
  }) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `key-btn ${className}`.trim();
    button.textContent = label;
    button.title = title || `插入 ${insertText}`;
    button.setAttribute("aria-label", button.title);
    button.addEventListener("mousedown", (event) => {
      // 保持方程输入框的焦点和光标位置
      event.preventDefault();
    });
    button.addEventListener("click", () =>
      insert(insertText, caretBack, kind),
    );
    return button;
  }

  function makeGroup(title, keys) {
    const group = document.createElement("div");
    group.className = "key-group";

    if (title) {
      const heading = document.createElement("div");
      heading.className = "key-group-title";
      heading.textContent = title;
      group.append(heading);
    }

    const grid = document.createElement("div");
    grid.className = "key-grid";
    for (const key of keys) grid.append(key);
    group.append(grid);
    return group;
  }

  function roleClass(symbol) {
    return `key-${symbolRole(symbol)}`;
  }

  function symbolKey(symbol, description) {
    return makeKey({
      label: symbol,
      insertText: symbol,
      title: description,
      className: `symbol-key ${roleClass(symbol)}`,
      kind: "symbol",
    });
  }

  function buildLettersPanel(panel) {
    panel.append(
      makeGroup(
        "小写",
        LATIN_LOWER.map((symbol) =>
          symbolKey(
            symbol,
            `${ROLE_LABELS[symbolRole(symbol)]} ${symbol}` +
              (symbol === "e" ? "（自然常数）" : ""),
          ),
        ),
      ),
      makeGroup(
        "大写",
        LATIN_UPPER.map((symbol) =>
          symbolKey(symbol, `${ROLE_LABELS[symbolRole(symbol)]} ${symbol}`),
        ),
      ),
    );
  }

  function buildGreekPanel(panel) {
    panel.append(
      makeGroup(
        "小写",
        GREEK_LOWER.map((item) =>
          makeKey({
            label: item.symbol,
            insertText: item.symbol,
            title: `${item.name} (${item.symbol}) · ${
              ROLE_LABELS[symbolRole(item.symbol)]
            }`,
            className: `symbol-key greek-key ${roleClass(item.symbol)}`,
            kind: "symbol",
          }),
        ),
      ),
      makeGroup(
        "大写",
        GREEK_UPPER.map((item) =>
          makeKey({
            label: item.symbol,
            insertText: item.symbol,
            title: `${item.name} (${item.symbol}) · ${
              ROLE_LABELS[symbolRole(item.symbol)]
            }`,
            className: `symbol-key greek-key ${roleClass(item.symbol)}`,
            kind: "symbol",
          }),
        ),
      ),
    );
  }

  function buildNumbersPanel(panel) {
    const keys = [];
    for (const digit of "1234567890") {
      keys.push(
        makeKey({
          label: digit,
          insertText: digit,
          title: `数字 ${digit}`,
          className: "number-key",
          kind: "digit",
        }),
      );
    }
    keys.push(
      makeKey({
        label: ".",
        insertText: ".",
        title: "小数点",
        className: "number-key",
        kind: "digit",
      }),
    );
    panel.append(makeGroup("数字", keys));
  }

  function buildOperatorsPanel(panel) {
    const basic = [
      ["+", "+", "加"],
      ["−", "-", "减"],
      ["×", "×", "乘"],
      ["÷", "÷", "除"],
      ["^", "^", "幂"],
      ["%", "%", "取模"],
      ["(", "(", "左括号"],
      [")", ")", "右括号"],
      [",", ",", "逗号"],
    ].map(([label, insertText, description]) =>
      makeKey({
        label,
        insertText,
        title: description,
        className: "operator-key",
      }),
    );

    const relation = [
      ["=", "=", "等于"],
      ["<", "<", "小于"],
      ["≤", "≤", "小于等于"],
      [">", ">", "大于"],
      ["≥", "≥", "大于等于"],
    ].map(([label, insertText, description]) =>
      makeKey({
        label,
        insertText,
        title: description,
        className: "operator-key relation-key",
      }),
    );

    panel.append(
      makeGroup("基本运算", basic),
      makeGroup("关系运算", relation),
    );
  }

  function functionInsertion(name) {
    const [min, max] = getFunctionArity(name);

    if (max === 1) {
      return { text: `${name}()`, caretBack: 1 };
    }
    if (max === Infinity) {
      return { text: `${name}()`, caretBack: 1 };
    }

    return {
      text: `${name}(, )`,
      caretBack: 3,
    };
  }

  function buildFunctionsPanel(panel) {
    const constants = [
      makeKey({
        label: "e",
        insertText: "e",
        title: "自然常数 e",
        className: "function-key constant-key key-constant",
        kind: "symbol",
      }),
      makeKey({
        label: "π",
        insertText: "π",
        title: "圆周率 π",
        className: "function-key constant-key key-constant",
        kind: "symbol",
      }),
    ];
    panel.append(makeGroup("常数", constants));

    for (const groupInfo of FUNCTION_GROUPS) {
      const keys = groupInfo.names.map((name) => {
        const { text, caretBack } = functionInsertion(name);
        const [min, max] = getFunctionArity(name);
        const arity =
          max === Infinity
            ? "至少 1 个参数"
            : min === max
              ? `${min} 个参数`
              : `${min}~${max} 个参数`;

        return makeKey({
          label: name,
          insertText: text,
          caretBack,
          title: `${name} 函数 · ${arity}`,
          className: "function-key",
          kind: "function",
        });
      });
      panel.append(makeGroup(groupInfo.label, keys));
    }
  }

  function buildTabs() {
    const builders = {
      letters: buildLettersPanel,
      greek: buildGreekPanel,
      numbers: buildNumbersPanel,
      operators: buildOperatorsPanel,
      functions: buildFunctionsPanel,
    };

    for (const tab of TABS) {
      const tabButton = document.createElement("button");
      tabButton.type = "button";
      tabButton.className = "keyboard-tab";
      tabButton.id = `kb-tab-${tab.id}`;
      tabButton.dataset.tab = tab.id;
      tabButton.setAttribute("role", "tab");
      tabButton.setAttribute("aria-controls", `kb-panel-${tab.id}`);
      tabButton.textContent = tab.label;
      tabButton.addEventListener("click", () => activateTab(tab.id));
      tabsElement.append(tabButton);

      const panel = document.createElement("div");
      panel.className = "keyboard-panel";
      panel.id = `kb-panel-${tab.id}`;
      panel.setAttribute("role", "tabpanel");
      panel.setAttribute("aria-labelledby", `kb-tab-${tab.id}`);
      builders[tab.id](panel);
      panelsElement.append(panel);
    }

    activateTab(activeTab);
  }

  function activateTab(tabId) {
    activeTab = tabId;

    for (const button of tabsElement.querySelectorAll(".keyboard-tab")) {
      const active = button.dataset.tab === tabId;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-selected", String(active));
    }

    for (const panel of panelsElement.querySelectorAll(".keyboard-panel")) {
      panel.hidden = panel.id !== `kb-panel-${tabId}`;
    }
  }

  function resetSelectionToEnd() {
    selection = { start: input.value.length, end: input.value.length };
  }

  function open({ value = "", title = "数学键盘", applyLabel = "添加图像" }) {
    titleElement.textContent = title;
    applyButton.textContent = applyLabel;
    input.value = value;
    resetSelectionToEnd();
    updatePreview();
    dialog.showModal();

    requestAnimationFrame(() => {
      input.focus({ preventScroll: true });
      input.setSelectionRange(selection.start, selection.end);
      dialog.querySelector(".keyboard-panels")?.scrollTo(0, 0);
    });
  }

  function close() {
    if (dialog.open) dialog.close();
  }

  function apply() {
    const expression = input.value.trim();
    if (!expression || !lastValid) return;

    const shouldClose = onSubmit ? onSubmit(expression) !== false : true;
    if (shouldClose) close();
  }

  // 事件绑定
  input.addEventListener("input", () => {
    syncSelection();
    updatePreview();
  });
  input.addEventListener("keyup", syncSelection);
  input.addEventListener("click", syncSelection);
  input.addEventListener("select", syncSelection);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      apply();
    }
  });

  for (const button of [backspaceButton, clearButton]) {
    button.addEventListener("mousedown", (event) => event.preventDefault());
  }
  backspaceButton.addEventListener("click", backspace);
  clearButton.addEventListener("click", clearInput);

  applyButton.addEventListener("click", apply);
  cancelButton.addEventListener("click", close);

  dialog.addEventListener("close", () => {
    onSubmit = null;
  });

  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) close();
  });

  buildTabs();

  return {
    open({ value, title, applyLabel, onSubmit: submit }) {
      onSubmit = submit;
      open({
        value,
        title,
        applyLabel,
      });
    },
    close,
  };
}
