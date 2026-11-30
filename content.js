(function () {
  const APP_KEY = "__FLOATING_NUMERIC_KEYPAD_APP__";

  if (window[APP_KEY]) {
    return;
  }

  const STORAGE_KEYS = {
    lastBrowserUrl: "lastBrowserUrl",
    language: "language",
  };

  const MESSAGE_TYPES = {
    GET_ENABLED: "GET_ENABLED",
    GET_LANGUAGE: "GET_LANGUAGE",
    STATE_CHANGED: "STATE_CHANGED",
    LANGUAGE_CHANGED: "LANGUAGE_CHANGED",
    NAVIGATE_FROM_CONTENT: "NAVIGATE_FROM_CONTENT",
  };

  const SUPPORTED_LANGUAGES = new Set(["en", "es"]);

  const I18N = {
    en: {
      panelAria: "Floating numeric keypad",
      title: "Numeric Keypad",
      min: "Minimize keypad",
      max: "Expand keypad",
      hide: "Hide",
      modeAria: "Keypad mode",
      numeric: "Numeric",
      browser: "Browser",
      hint: "Use keypad digits in fields or browser inputs.",
      browserToolsAria: "Browser tools",
      mainPlaceholder: "URL or search query",
      tailPlaceholder: "Tail segment (optional)",
      go: "Go",
      clear: "Clear",
      back: "Back",
      del: "Del",
    },
    es: {
      panelAria: "Teclado numérico flotante",
      title: "Teclado Numérico",
      min: "Minimizar teclado",
      max: "Expandir teclado",
      hide: "Ocultar",
      modeAria: "Modo del teclado",
      numeric: "Numérico",
      browser: "Navegador",
      hint: "Usa dígitos en campos o en entradas del navegador.",
      browserToolsAria: "Herramientas de navegador",
      mainPlaceholder: "URL o búsqueda",
      tailPlaceholder: "Segmento final (opcional)",
      go: "Ir",
      clear: "Limpiar",
      back: "Atrás",
      del: "Supr",
    },
  };

  function normalizeLanguage(value) {
    const language = typeof value === "string" ? value.toLowerCase() : "en";
    return SUPPORTED_LANGUAGES.has(language) ? language : "en";
  }

  const BLOCKED_INPUT_TYPES = new Set([
    "button",
    "checkbox",
    "color",
    "file",
    "hidden",
    "image",
    "radio",
    "range",
    "reset",
    "submit",
    "date",
    "datetime-local",
    "month",
    "time",
    "week",
  ]);

  function isInputLike(element) {
    return (
      element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement
    );
  }

  function isEditableElement(element) {
    if (!(element instanceof HTMLElement)) {
      return false;
    }

    if (element instanceof HTMLTextAreaElement) {
      return !element.disabled && !element.readOnly;
    }

    if (element instanceof HTMLInputElement) {
      const type = (element.type || "text").toLowerCase();
      return (
        !element.disabled && !element.readOnly && !BLOCKED_INPUT_TYPES.has(type)
      );
    }

    return element.isContentEditable;
  }

  function sendRuntimeMessage(message) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(message, (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve(response);
      });
    });
  }

  function storageGet(defaults) {
    return new Promise((resolve) => {
      chrome.storage.local.get(defaults, (result) => resolve(result));
    });
  }

  function storageSet(value) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.set(value, () => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve();
      });
    });
  }

  class EditableTargetTracker {
    constructor() {
      this.activeElement = null;
      this.selectionStart = null;
      this.selectionEnd = null;
      this.selectionDirection = "none";
      this.contentEditableRange = null;
      this.cleanupFns = [];

      this.onFocusIn = this.onFocusIn.bind(this);
      this.onSelectionChange = this.onSelectionChange.bind(this);
      this.onKeyOrMouse = this.onKeyOrMouse.bind(this);
    }

    start() {
      if (this.cleanupFns.length > 0) {
        return;
      }

      document.addEventListener("focusin", this.onFocusIn, true);
      document.addEventListener("selectionchange", this.onSelectionChange);
      document.addEventListener("keyup", this.onKeyOrMouse, true);
      document.addEventListener("mouseup", this.onKeyOrMouse, true);

      this.cleanupFns.push(
        () => document.removeEventListener("focusin", this.onFocusIn, true),
        () =>
          document.removeEventListener(
            "selectionchange",
            this.onSelectionChange,
          ),
        () => document.removeEventListener("keyup", this.onKeyOrMouse, true),
        () => document.removeEventListener("mouseup", this.onKeyOrMouse, true),
      );
    }

    stop() {
      for (const cleanup of this.cleanupFns.splice(0)) {
        cleanup();
      }
      this.activeElement = null;
      this.selectionStart = null;
      this.selectionEnd = null;
      this.selectionDirection = "none";
      this.contentEditableRange = null;
    }

    onFocusIn(event) {
      const target = event.target;
      if (isEditableElement(target)) {
        this.setActiveElement(target);
        this.captureSelection();
      }
    }

    onSelectionChange() {
      this.captureSelection();
    }

    onKeyOrMouse() {
      this.captureSelection();
    }

    setActiveElement(element) {
      if (!element || !isEditableElement(element)) {
        return;
      }
      this.activeElement = element;
      if (!isInputLike(element)) {
        this.updateContentEditableRange();
      }
    }

    captureSelection() {
      if (!this.activeElement || !this.activeElement.isConnected) {
        this.activeElement = null;
        this.contentEditableRange = null;
        return;
      }

      if (isInputLike(this.activeElement)) {
        this.updateInputSelectionFromElement();
      } else {
        this.updateContentEditableRange();
      }
    }

    updateInputSelectionFromElement() {
      if (!this.activeElement || !isInputLike(this.activeElement)) {
        return;
      }

      this.selectionStart = this.activeElement.selectionStart;
      this.selectionEnd = this.activeElement.selectionEnd;
      this.selectionDirection = this.activeElement.selectionDirection || "none";
    }

    updateContentEditableRange() {
      if (!this.activeElement || isInputLike(this.activeElement)) {
        return;
      }

      const selection = window.getSelection();
      if (!selection || selection.rangeCount === 0) {
        return;
      }

      const range = selection.getRangeAt(0);
      if (
        this.activeElement.contains(range.startContainer) &&
        this.activeElement.contains(range.endContainer)
      ) {
        this.contentEditableRange = range.cloneRange();
      }
    }

    restoreFocusAndSelection() {
      const element = this.activeElement;
      if (!element || !element.isConnected) {
        return null;
      }

      element.focus({ preventScroll: true });

      if (isInputLike(element)) {
        const valueLength = element.value.length;
        let start =
          typeof this.selectionStart === "number"
            ? this.selectionStart
            : valueLength;
        let end =
          typeof this.selectionEnd === "number" ? this.selectionEnd : start;

        start = Math.max(0, Math.min(start, valueLength));
        end = Math.max(0, Math.min(end, valueLength));

        try {
          element.setSelectionRange(
            start,
            end,
            this.selectionDirection || "none",
          );
        } catch (_error) {}
        return element;
      }

      const selection = window.getSelection();
      if (!selection) {
        return element;
      }

      selection.removeAllRanges();
      if (this.contentEditableRange) {
        const range = this.contentEditableRange;
        if (
          element.contains(range.startContainer) &&
          element.contains(range.endContainer)
        ) {
          selection.addRange(range.cloneRange());
          return element;
        }
      }

      const fallbackRange = document.createRange();
      fallbackRange.selectNodeContents(element);
      fallbackRange.collapse(false);
      selection.addRange(fallbackRange);
      this.contentEditableRange = fallbackRange.cloneRange();
      return element;
    }
  }

  class EditableOperator {
    constructor(tracker) {
      this.tracker = tracker;
    }

    insertDigit(character) {
      if (typeof character !== "string" || character.length !== 1) {
        return;
      }
      this.performOnPageEditable(
        (element) => {
          this.applyOperationToInputLike(element, "insert", character);
        },
        (element) => {
          this.applyOperationToContentEditable(element, "insert", character);
        },
      );
    }

    backspace() {
      this.performOnPageEditable(
        (element) => {
          this.applyOperationToInputLike(element, "backspace");
        },
        (element) => {
          this.applyOperationToContentEditable(element, "backspace");
        },
      );
    }

    deleteForward() {
      this.performOnPageEditable(
        (element) => {
          this.applyOperationToInputLike(element, "delete");
        },
        (element) => {
          this.applyOperationToContentEditable(element, "delete");
        },
      );
    }

    performOnPageEditable(inputLikeHandler, contentEditableHandler) {
      const element = this.tracker.restoreFocusAndSelection();
      if (!element || !element.isConnected) {
        return;
      }

      if (isInputLike(element)) {
        inputLikeHandler(element);
      } else if (element instanceof HTMLElement && element.isContentEditable) {
        contentEditableHandler(element);
      }
    }

    applyOperationToInputLike(element, operation, value) {
      const rawValue = element.value || "";
      const length = rawValue.length;
      const selectionStart =
        typeof element.selectionStart === "number"
          ? element.selectionStart
          : length;
      const selectionEnd =
        typeof element.selectionEnd === "number"
          ? element.selectionEnd
          : selectionStart;

      let start = Math.max(0, Math.min(selectionStart, length));
      let end = Math.max(0, Math.min(selectionEnd, length));
      let nextValue = rawValue;
      let nextCaret = start;

      if (operation === "insert") {
        nextValue = rawValue.slice(0, start) + value + rawValue.slice(end);
        nextCaret = start + value.length;
      } else if (operation === "backspace") {
        if (start !== end) {
          nextValue = rawValue.slice(0, start) + rawValue.slice(end);
          nextCaret = start;
        } else if (start > 0) {
          nextValue = rawValue.slice(0, start - 1) + rawValue.slice(end);
          nextCaret = start - 1;
        }
      } else if (operation === "delete") {
        if (start !== end) {
          nextValue = rawValue.slice(0, start) + rawValue.slice(end);
          nextCaret = start;
        } else if (end < length) {
          nextValue = rawValue.slice(0, start) + rawValue.slice(end + 1);
          nextCaret = start;
        }
      }

      const changed = nextValue !== rawValue;
      if (!changed) {
        return;
      }

      this.setNativeInputValue(element, nextValue);
      try {
        element.setSelectionRange(nextCaret, nextCaret, "none");
      } catch (_error) {}

      this.dispatchEditableEvents(element);
      this.tracker.updateInputSelectionFromElement();
    }

    setNativeInputValue(element, value) {
      const prototype =
        element instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      const descriptor = Object.getOwnPropertyDescriptor(prototype, "value");

      if (descriptor && typeof descriptor.set === "function") {
        descriptor.set.call(element, value);
      } else {
        element.value = value;
      }
    }

    getTextNodes(root) {
      const textNodes = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node) {
        textNodes.push(node);
        node = walker.nextNode();
      }
      return textNodes;
    }

    rangeToOffsets(root, range) {
      const preStart = range.cloneRange();
      preStart.selectNodeContents(root);
      preStart.setEnd(range.startContainer, range.startOffset);

      const preEnd = range.cloneRange();
      preEnd.selectNodeContents(root);
      preEnd.setEnd(range.endContainer, range.endOffset);

      return {
        start: preStart.toString().length,
        end: preEnd.toString().length,
      };
    }

    rangeFromOffsets(root, startOffset, endOffset) {
      const range = document.createRange();
      const nodes = this.getTextNodes(root);

      if (nodes.length === 0) {
        range.setStart(root, 0);
        range.setEnd(root, 0);
        return range;
      }

      let total = 0;
      let startNode = nodes[0];
      let startInnerOffset = 0;
      let endNode = nodes[nodes.length - 1];
      let endInnerOffset = endNode.textContent.length;

      for (const node of nodes) {
        const nodeLength = node.textContent.length;
        const nextTotal = total + nodeLength;

        if (startOffset >= total && startOffset <= nextTotal) {
          startNode = node;
          startInnerOffset = Math.max(
            0,
            Math.min(startOffset - total, nodeLength),
          );
        }

        if (endOffset >= total && endOffset <= nextTotal) {
          endNode = node;
          endInnerOffset = Math.max(0, Math.min(endOffset - total, nodeLength));
          break;
        }

        total = nextTotal;
      }

      range.setStart(startNode, startInnerOffset);
      range.setEnd(endNode, endInnerOffset);
      return range;
    }

    applyOperationToContentEditable(element, operation, value) {
      const selection = window.getSelection();
      if (!selection) {
        return;
      }

      let workingRange;
      if (selection.rangeCount > 0) {
        const liveRange = selection.getRangeAt(0);
        if (
          element.contains(liveRange.startContainer) &&
          element.contains(liveRange.endContainer)
        ) {
          workingRange = liveRange.cloneRange();
        }
      }

      if (!workingRange) {
        workingRange = document.createRange();
        workingRange.selectNodeContents(element);
        workingRange.collapse(false);
      }

      const offsets = this.rangeToOffsets(element, workingRange);
      const text = element.textContent || "";

      let nextText = text;
      let nextCaret = offsets.start;

      if (operation === "insert") {
        nextText =
          text.slice(0, offsets.start) + value + text.slice(offsets.end);
        nextCaret = offsets.start + value.length;
      } else if (operation === "backspace") {
        if (offsets.start !== offsets.end) {
          nextText = text.slice(0, offsets.start) + text.slice(offsets.end);
          nextCaret = offsets.start;
        } else if (offsets.start > 0) {
          nextText = text.slice(0, offsets.start - 1) + text.slice(offsets.end);
          nextCaret = offsets.start - 1;
        }
      } else if (operation === "delete") {
        if (offsets.start !== offsets.end) {
          nextText = text.slice(0, offsets.start) + text.slice(offsets.end);
          nextCaret = offsets.start;
        } else if (offsets.end < text.length) {
          nextText = text.slice(0, offsets.start) + text.slice(offsets.end + 1);
          nextCaret = offsets.start;
        }
      }

      if (nextText === text) {
        return;
      }

      element.textContent = nextText;

      const restored = this.rangeFromOffsets(element, nextCaret, nextCaret);
      selection.removeAllRanges();
      selection.addRange(restored);

      this.dispatchEditableEvents(element);
      this.tracker.contentEditableRange = restored.cloneRange();
    }

    dispatchEditableEvents(element) {
      element.dispatchEvent(new Event("input", { bubbles: true }));
      element.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }

  class KeypadUI {
    constructor(options) {
      this.onKeyPress = options.onKeyPress;
      this.onModeChanged = options.onModeChanged;
      this.onGoRequested = options.onGoRequested;
      this.language = normalizeLanguage(options.language || "en");

      this.mode = "browser";
      this.minimized = false;
      this.hiddenForPage = false;
      this.activeBrowserInput = "main";

      this.host = null;
      this.shadowRoot = null;
      this.panel = null;
      this.panelBody = null;
      this.minimizeBtn = null;
      this.hideBtn = null;
      this.numericTab = null;
      this.browserTab = null;
      this.browserTools = null;
      this.mainInput = null;
      this.tailInput = null;
      this.goBtn = null;
      this.clearBtn = null;
      this.titleNode = null;
      this.tabRow = null;
      this.numericHint = null;
      this.backBtn = null;
      this.deleteBtn = null;

      this.cleanupFns = [];
      this.dragState = null;
    }

    mount() {
      if (this.host && this.host.isConnected) {
        this.host.style.display = "block";
        this.hiddenForPage = false;
        return;
      }

      this.host = document.createElement("div");
      this.host.style.position = "fixed";
      this.host.style.left = "24px";
      this.host.style.top = "84px";
      this.host.style.zIndex = "2147483647";
      this.host.style.display = "block";
      this.host.setAttribute("data-floating-numeric-keypad", "host");

      this.shadowRoot = this.host.attachShadow({ mode: "open" });
      this.shadowRoot.innerHTML = this.buildTemplate();

      this.cacheElements();
      this.bindEvents();
      this.applyI18n();
      this.applyMode(this.mode);
      this.applyMinimizedState();

      document.documentElement.appendChild(this.host);
      this.restoreBrowserInput();
      this.constrainToViewport();
    }

    buildTemplate() {
      return `
        <style>
          :host {
            --kp-panel: #ffffff;
            --kp-text: #1b2b42;
            --kp-muted: #526483;
            --kp-border: #d3deef;
            --kp-button: #eef4ff;
            --kp-accent: #1b74ff;
            --kp-focus: #ff9a3e;
            --kp-shadow: rgba(15, 23, 42, 0.26);
          }

          @media (prefers-color-scheme: dark) {
            :host {
              --kp-panel: #111a2a;
              --kp-text: #e8f0ff;
              --kp-muted: #afbdd8;
              --kp-border: #30425e;
              --kp-button: #1d2b43;
              --kp-accent: #4f93ff;
              --kp-focus: #ffb067;
              --kp-shadow: rgba(0, 0, 0, 0.5);
            }
          }

          * {
            box-sizing: border-box;
            font-family: "Segoe UI", Inter, Arial, sans-serif;
          }

          .panel {
            width: 262px;
            border-radius: 14px;
            border: 1px solid var(--kp-border);
            color: var(--kp-text);
            background: var(--kp-panel);
            box-shadow: 0 12px 34px var(--kp-shadow);
            overflow: hidden;
          }

          .header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            padding: 10px 12px;
            border-bottom: 1px solid var(--kp-border);
            background: color-mix(in srgb, var(--kp-accent) 10%, var(--kp-panel));
            cursor: move;
            user-select: none;
          }

          .title {
            margin: 0;
            font-size: 13px;
            font-weight: 700;
          }

          .header-actions {
            display: flex;
            gap: 6px;
          }

          .small-btn,
          .action-btn,
          .key-btn,
          .tab {
            border: 1px solid var(--kp-border);
            background: var(--kp-button);
            color: var(--kp-text);
            border-radius: 10px;
            padding: 6px 9px;
            font-size: 12px;
            cursor: pointer;
          }

          .small-btn:hover,
          .action-btn:hover,
          .key-btn:hover,
          .tab:hover {
            filter: brightness(1.05);
          }

          .small-btn:active,
          .action-btn:active,
          .key-btn:active,
          .tab:active {
            transform: translateY(1px);
          }

          .small-btn:focus-visible,
          .action-btn:focus-visible,
          .key-btn:focus-visible,
          .tab:focus-visible,
          input:focus-visible {
            outline: 3px solid var(--kp-focus);
            outline-offset: 1px;
          }

          .panel-body {
            padding: 10px;
            display: block;
          }

          .panel.minimized .panel-body {
            display: none;
          }

          .tab-row {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 8px;
            margin-bottom: 8px;
          }

          .tab[aria-selected="true"] {
            background: color-mix(in srgb, var(--kp-accent) 22%, var(--kp-button));
            border-color: color-mix(in srgb, var(--kp-accent) 55%, var(--kp-border));
          }

          .numeric-hint {
            margin: 0 0 8px;
            color: var(--kp-muted);
            font-size: 11px;
          }

          .browser-tools {
            display: none;
            gap: 6px;
            margin-bottom: 8px;
          }

          .browser-tools.active {
            display: grid;
            grid-template-columns: 1fr;
          }

          .browser-tools input {
            width: 100%;
            border: 1px solid var(--kp-border);
            border-radius: 10px;
            background: transparent;
            color: var(--kp-text);
            font-size: 12px;
            padding: 8px;
          }

          .browser-actions {
            display: flex;
            gap: 6px;
          }

          .action-btn.primary {
            background: color-mix(in srgb, var(--kp-accent) 18%, var(--kp-button));
            border-color: color-mix(in srgb, var(--kp-accent) 50%, var(--kp-border));
          }

          .keypad-grid {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 8px;
          }

          .key-btn {
            min-height: 38px;
            font-size: 14px;
            font-weight: 700;
            border-radius: 12px;
          }

          @media (max-width: 760px) {
            .panel {
              width: 236px;
            }

            .key-btn {
              min-height: 34px;
            }
          }
        </style>
        <div class="panel" id="kpPanel" role="group" aria-label="Floating numeric keypad">
          <div class="header" id="kpHeader">
            <h2 class="title" id="kpTitle">Numeric Keypad</h2>
            <div class="header-actions">
              <button type="button" class="small-btn" id="kpMinBtn" aria-label="Minimize keypad">_</button>
              <button type="button" class="small-btn" id="kpHideBtn" aria-label="Hide keypad">Hide</button>
            </div>
          </div>
          <div class="panel-body" id="kpPanelBody">
            <div class="tab-row" id="kpTabRow" role="tablist" aria-label="Keypad mode">
              <button type="button" class="tab" id="kpTabNumeric" role="tab" aria-selected="false">Numeric</button>
              <button type="button" class="tab" id="kpTabBrowser" role="tab" aria-selected="true">Browser</button>
            </div>
            <p class="numeric-hint" id="kpNumericHint">Use keypad digits in fields or browser inputs.</p>
            <section class="browser-tools active" id="kpBrowserTools" aria-label="Browser tools">
              <input id="kpBrowserMain" type="text" placeholder="URL or search query" autocomplete="off" />
              <input id="kpBrowserTail" type="text" placeholder="Tail segment (optional)" autocomplete="off" />
              <div class="browser-actions">
                <button type="button" class="action-btn primary" id="kpGoBtn">Go</button>
                <button type="button" class="action-btn" id="kpClearBtn">Clear</button>
              </div>
            </section>
            <div class="keypad-grid" id="kpGrid">
              <button type="button" class="key-btn" data-key="digit" data-value="7">7</button>
              <button type="button" class="key-btn" data-key="digit" data-value="8">8</button>
              <button type="button" class="key-btn" data-key="digit" data-value="9">9</button>
              <button type="button" class="key-btn" data-key="digit" data-value="4">4</button>
              <button type="button" class="key-btn" data-key="digit" data-value="5">5</button>
              <button type="button" class="key-btn" data-key="digit" data-value="6">6</button>
              <button type="button" class="key-btn" data-key="digit" data-value="1">1</button>
              <button type="button" class="key-btn" data-key="digit" data-value="2">2</button>
              <button type="button" class="key-btn" data-key="digit" data-value="3">3</button>
              <button type="button" class="key-btn" id="kpBackBtn" data-key="backspace">Back</button>
              <button type="button" class="key-btn" data-key="digit" data-value="0">0</button>
              <button type="button" class="key-btn" id="kpDeleteBtn" data-key="delete">Del</button>
            </div>
          </div>
        </div>
      `;
    }

    cacheElements() {
      this.panel = this.shadowRoot.getElementById("kpPanel");
      this.panelBody = this.shadowRoot.getElementById("kpPanelBody");
      this.minimizeBtn = this.shadowRoot.getElementById("kpMinBtn");
      this.hideBtn = this.shadowRoot.getElementById("kpHideBtn");
      this.numericTab = this.shadowRoot.getElementById("kpTabNumeric");
      this.browserTab = this.shadowRoot.getElementById("kpTabBrowser");
      this.browserTools = this.shadowRoot.getElementById("kpBrowserTools");
      this.mainInput = this.shadowRoot.getElementById("kpBrowserMain");
      this.tailInput = this.shadowRoot.getElementById("kpBrowserTail");
      this.goBtn = this.shadowRoot.getElementById("kpGoBtn");
      this.clearBtn = this.shadowRoot.getElementById("kpClearBtn");
      this.grid = this.shadowRoot.getElementById("kpGrid");
      this.header = this.shadowRoot.getElementById("kpHeader");
      this.titleNode = this.shadowRoot.getElementById("kpTitle");
      this.tabRow = this.shadowRoot.getElementById("kpTabRow");
      this.numericHint = this.shadowRoot.getElementById("kpNumericHint");
      this.backBtn = this.shadowRoot.getElementById("kpBackBtn");
      this.deleteBtn = this.shadowRoot.getElementById("kpDeleteBtn");
    }

    addListener(target, event, handler, options) {
      target.addEventListener(event, handler, options);
      this.cleanupFns.push(() =>
        target.removeEventListener(event, handler, options),
      );
    }

    bindEvents() {
      this.addListener(this.numericTab, "click", () =>
        this.applyMode("numeric"),
      );
      this.addListener(this.browserTab, "click", () =>
        this.applyMode("browser"),
      );

      this.addListener(this.minimizeBtn, "click", () => {
        this.minimized = !this.minimized;
        this.applyMinimizedState();
      });

      this.addListener(this.hideBtn, "click", () => {
        this.hiddenForPage = true;
        if (this.host) {
          this.host.style.display = "none";
        }
      });

      this.addListener(this.grid, "click", (event) => {
        const button = event.target.closest("button[data-key]");
        if (!button) {
          return;
        }

        const action = button.getAttribute("data-key");
        const value = button.getAttribute("data-value") || "";

        if (this.mode === "browser") {
          this.applyKeyToBrowserInput(action, value);
          return;
        }

        this.onKeyPress(action, value);
      });

      this.addListener(this.mainInput, "focus", () => {
        this.activeBrowserInput = "main";
      });

      this.addListener(this.tailInput, "focus", () => {
        this.activeBrowserInput = "tail";
      });

      this.addListener(this.mainInput, "input", () => {
        this.syncTailFromMain();
        this.persistBrowserInput();
      });

      this.addListener(this.tailInput, "input", () => {
        this.applyTailToMain();
        this.persistBrowserInput();
      });

      this.addListener(this.mainInput, "keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          this.requestGo();
        }
      });

      this.addListener(this.tailInput, "keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          this.requestGo();
        }
      });

      this.addListener(this.goBtn, "click", () => this.requestGo());
      this.addListener(this.clearBtn, "click", () => {
        this.mainInput.value = "";
        this.tailInput.value = "";
        this.persistBrowserInput();
        this.mainInput.focus();
      });

      this.bindDragging();
    }

    bindDragging() {
      const onMouseMove = (event) => {
        if (!this.dragState || !this.host) {
          return;
        }

        const x = event.clientX - this.dragState.offsetX;
        const y = event.clientY - this.dragState.offsetY;

        this.host.style.left = `${x}px`;
        this.host.style.top = `${y}px`;
        this.constrainToViewport();
      };

      const stopDragging = () => {
        this.dragState = null;
      };

      this.addListener(this.header, "mousedown", (event) => {
        if (event.button !== 0) {
          return;
        }
        if (event.target.closest("button")) {
          return;
        }

        const rect = this.host.getBoundingClientRect();
        this.dragState = {
          offsetX: event.clientX - rect.left,
          offsetY: event.clientY - rect.top,
        };
      });

      this.addListener(window, "mousemove", onMouseMove);
      this.addListener(window, "mouseup", stopDragging);
      this.addListener(window, "blur", stopDragging);
      this.addListener(window, "resize", () => this.constrainToViewport());
    }

    setLanguage(language) {
      this.language = normalizeLanguage(language);
      this.applyI18n();
      this.applyMinimizedState();
    }

    applyI18n() {
      if (!this.shadowRoot) {
        return;
      }

      const text = I18N[this.language] || I18N.en;

      if (this.panel) {
        this.panel.setAttribute("aria-label", text.panelAria);
      }
      if (this.titleNode) {
        this.titleNode.textContent = text.title;
      }
      if (this.hideBtn) {
        this.hideBtn.textContent = text.hide;
        this.hideBtn.setAttribute("aria-label", text.hide);
      }
      if (this.tabRow) {
        this.tabRow.setAttribute("aria-label", text.modeAria);
      }
      if (this.numericTab) {
        this.numericTab.textContent = text.numeric;
      }
      if (this.browserTab) {
        this.browserTab.textContent = text.browser;
      }
      if (this.numericHint) {
        this.numericHint.textContent = text.hint;
      }
      if (this.browserTools) {
        this.browserTools.setAttribute("aria-label", text.browserToolsAria);
      }
      if (this.mainInput) {
        this.mainInput.placeholder = text.mainPlaceholder;
      }
      if (this.tailInput) {
        this.tailInput.placeholder = text.tailPlaceholder;
      }
      if (this.goBtn) {
        this.goBtn.textContent = text.go;
      }
      if (this.clearBtn) {
        this.clearBtn.textContent = text.clear;
      }
      if (this.backBtn) {
        this.backBtn.textContent = text.back;
      }
      if (this.deleteBtn) {
        this.deleteBtn.textContent = text.del;
      }
    }

    applyMode(mode) {
      this.mode = mode === "numeric" ? "numeric" : "browser";
      this.numericTab.setAttribute(
        "aria-selected",
        String(this.mode === "numeric"),
      );
      this.browserTab.setAttribute(
        "aria-selected",
        String(this.mode === "browser"),
      );
      this.browserTools.classList.toggle("active", this.mode === "browser");

      if (this.mode === "browser") {
        this.mainInput.focus();
      }

      if (typeof this.onModeChanged === "function") {
        this.onModeChanged(this.mode);
      }
    }

    applyMinimizedState() {
      if (!this.panel) {
        return;
      }

      const text = I18N[this.language] || I18N.en;

      this.panel.classList.toggle("minimized", this.minimized);
      if (this.minimized) {
        this.minimizeBtn.textContent = "+";
        this.minimizeBtn.setAttribute("aria-label", text.max);
      } else {
        this.minimizeBtn.textContent = "_";
        this.minimizeBtn.setAttribute("aria-label", text.min);
      }

      this.constrainToViewport();
    }

    constrainToViewport() {
      if (!this.host) {
        return;
      }

      const rect = this.host.getBoundingClientRect();
      const maxLeft = Math.max(0, window.innerWidth - rect.width);
      const maxTop = Math.max(0, window.innerHeight - rect.height);

      const currentLeft = parseFloat(this.host.style.left || "0");
      const currentTop = parseFloat(this.host.style.top || "0");

      const nextLeft = Math.min(Math.max(0, currentLeft), maxLeft);
      const nextTop = Math.min(Math.max(0, currentTop), maxTop);

      this.host.style.left = `${nextLeft}px`;
      this.host.style.top = `${nextTop}px`;
    }

    applyKeyToBrowserInput(action, value) {
      const input =
        this.activeBrowserInput === "tail" ? this.tailInput : this.mainInput;
      if (!input) {
        return;
      }

      const raw = input.value || "";
      const length = raw.length;
      let start =
        typeof input.selectionStart === "number"
          ? input.selectionStart
          : length;
      let end =
        typeof input.selectionEnd === "number" ? input.selectionEnd : start;

      start = Math.max(0, Math.min(start, length));
      end = Math.max(0, Math.min(end, length));

      let next = raw;
      let caret = start;

      if (action === "digit") {
        next = raw.slice(0, start) + value + raw.slice(end);
        caret = start + value.length;
      } else if (action === "backspace") {
        if (start !== end) {
          next = raw.slice(0, start) + raw.slice(end);
          caret = start;
        } else if (start > 0) {
          next = raw.slice(0, start - 1) + raw.slice(end);
          caret = start - 1;
        }
      } else if (action === "delete") {
        if (start !== end) {
          next = raw.slice(0, start) + raw.slice(end);
          caret = start;
        } else if (start < length) {
          next = raw.slice(0, start) + raw.slice(end + 1);
          caret = start;
        }
      }

      if (next === raw) {
        return;
      }

      input.value = next;
      input.setSelectionRange(caret, caret);

      if (input === this.mainInput) {
        this.syncTailFromMain();
      } else {
        this.applyTailToMain();
      }

      this.persistBrowserInput();
      input.focus();
    }

    syncTailFromMain() {
      if (!this.mainInput || !this.tailInput) {
        return;
      }

      const main = (this.mainInput.value || "").trim();
      if (!main) {
        this.tailInput.value = "";
        return;
      }

      const cleaned = main.endsWith("/") ? main.slice(0, -1) : main;
      const segment = cleaned.split("/").filter(Boolean).pop() || "";
      this.tailInput.value = segment;
    }

    applyTailToMain() {
      const main = this.mainInput.value || "";
      const tail = (this.tailInput.value || "").trim();

      if (!main || !tail) {
        return;
      }

      const hasProtocol = /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(main);
      const candidate = hasProtocol ? main : `https://${main}`;

      try {
        const url = new URL(candidate);
        const chunks = url.pathname.split("/").filter(Boolean);
        if (chunks.length === 0) {
          url.pathname = `/${tail}`;
        } else {
          chunks[chunks.length - 1] = tail;
          url.pathname = `/${chunks.join("/")}`;
        }
        this.mainInput.value = hasProtocol
          ? url.toString()
          : `${url.host}${url.pathname}${url.search}${url.hash}`;
      } catch (_error) {}
    }

    async requestGo() {
      const value = (this.mainInput.value || "").trim();
      if (!value) {
        return;
      }

      try {
        await this.onGoRequested(value);
      } catch (_error) {}
    }

    async restoreBrowserInput() {
      try {
        if (!this.mainInput) {
          return;
        }

        const currentUrl =
          typeof window.location?.href === "string" ? window.location.href : "";
        const isHttpPage =
          currentUrl.startsWith("http://") || currentUrl.startsWith("https://");

        if (isHttpPage) {
          this.mainInput.value = currentUrl;
          this.syncTailFromMain();
          this.persistBrowserInput();
          return;
        }

        const result = await storageGet({ [STORAGE_KEYS.lastBrowserUrl]: "" });
        const saved =
          typeof result.lastBrowserUrl === "string"
            ? result.lastBrowserUrl
            : "";
        if (saved) {
          this.mainInput.value = saved;
          this.syncTailFromMain();
        }
      } catch (_error) {}
    }

    persistBrowserInput() {
      if (!this.mainInput) {
        return;
      }
      storageSet({
        [STORAGE_KEYS.lastBrowserUrl]: this.mainInput.value || "",
      }).catch(() => {});
    }

    destroy() {
      for (const cleanup of this.cleanupFns.splice(0)) {
        cleanup();
      }

      if (this.host && this.host.parentNode) {
        this.host.parentNode.removeChild(this.host);
      }

      this.host = null;
      this.shadowRoot = null;
      this.panel = null;
      this.panelBody = null;
      this.minimizeBtn = null;
      this.hideBtn = null;
      this.numericTab = null;
      this.browserTab = null;
      this.browserTools = null;
      this.mainInput = null;
      this.tailInput = null;
      this.goBtn = null;
      this.clearBtn = null;
      this.grid = null;
      this.header = null;
      this.titleNode = null;
      this.tabRow = null;
      this.numericHint = null;
      this.backBtn = null;
      this.deleteBtn = null;
      this.dragState = null;
    }
  }

  class FloatingNumericKeypadApp {
    constructor() {
      this.enabled = false;
      this.language = "en";
      this.tracker = new EditableTargetTracker();
      this.operator = new EditableOperator(this.tracker);
      this.keypad = new KeypadUI({
        onKeyPress: (action, value) => this.handleKeyPress(action, value),
        onModeChanged: () => {},
        onGoRequested: (value) => this.handleGoRequested(value),
        language: this.language,
      });

      this.onRuntimeMessage = this.onRuntimeMessage.bind(this);
      chrome.runtime.onMessage.addListener(this.onRuntimeMessage);
    }

    async start() {
      try {
        const languageResponse = await sendRuntimeMessage({
          type: MESSAGE_TYPES.GET_LANGUAGE,
        });
        if (languageResponse?.ok) {
          this.setLanguage(languageResponse.language);
        }

        const response = await sendRuntimeMessage({
          type: MESSAGE_TYPES.GET_ENABLED,
        });
        const shouldEnable = Boolean(
          response && response.ok && response.enabled,
        );
        await this.setEnabled(shouldEnable);
      } catch (_error) {}
    }

    async setEnabled(nextEnabled) {
      if (nextEnabled === this.enabled) {
        if (nextEnabled && this.keypad && this.keypad.hiddenForPage) {
          this.keypad.hiddenForPage = false;
          this.keypad.mount();
        }
        return;
      }

      this.enabled = nextEnabled;

      if (this.enabled) {
        this.tracker.start();
        this.keypad.mount();
        this.keypad.setLanguage(this.language);
      } else {
        this.keypad.destroy();
        this.tracker.stop();
      }
    }

    setLanguage(language) {
      this.language = normalizeLanguage(language);
      this.keypad.setLanguage(this.language);
    }

    onRuntimeMessage(message, _sender, sendResponse) {
      if (!message || typeof message.type !== "string") {
        return;
      }

      if (message.type === MESSAGE_TYPES.STATE_CHANGED) {
        this.setEnabled(Boolean(message.enabled));
        sendResponse({ ok: true });
        return;
      }

      if (message.type === MESSAGE_TYPES.LANGUAGE_CHANGED) {
        this.setLanguage(message.language);
        sendResponse({ ok: true });
      }
    }

    handleKeyPress(action, value) {
      if (action === "digit") {
        this.operator.insertDigit(value);
        return;
      }

      if (action === "backspace") {
        this.operator.backspace();
        return;
      }

      if (action === "delete") {
        this.operator.deleteForward();
      }
    }

    async handleGoRequested(value) {
      const response = await sendRuntimeMessage({
        type: MESSAGE_TYPES.NAVIGATE_FROM_CONTENT,
        value,
      });

      if (!response || !response.ok) {
        throw new Error(response?.error || "Navigation failed");
      }
    }

    destroy() {
      try {
        chrome.runtime.onMessage.removeListener(this.onRuntimeMessage);
      } catch (_error) {}
      this.keypad.destroy();
      this.tracker.stop();
      this.enabled = false;
    }
  }

  const app = new FloatingNumericKeypadApp();
  window[APP_KEY] = app;
  app.start();
})();
