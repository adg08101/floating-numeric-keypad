const STORAGE_KEYS = {
  enabled: "enabled",
  lastBrowserUrl: "lastBrowserUrl",
  language: "language",
};

const MESSAGE_TYPES = {
  GET_ENABLED: "GET_ENABLED",
  SET_ENABLED: "SET_ENABLED",
  GET_LANGUAGE: "GET_LANGUAGE",
  SET_LANGUAGE: "SET_LANGUAGE",
  STATE_CHANGED: "STATE_CHANGED",
  LANGUAGE_CHANGED: "LANGUAGE_CHANGED",
  NAVIGATE_FROM_CONTENT: "NAVIGATE_FROM_CONTENT",
};

const SUPPORTED_LANGUAGES = new Set(["en", "es"]);

function normalizeLanguage(value) {
  const language = typeof value === "string" ? value.toLowerCase() : "en";
  return SUPPORTED_LANGUAGES.has(language) ? language : "en";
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

function queryTabs(queryInfo) {
  return new Promise((resolve) => {
    chrome.tabs.query(queryInfo, (tabs) => resolve(tabs || []));
  });
}

function sendMessageToTab(tabId, message) {
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, message, () => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      resolve();
    });
  });
}

function executeScript(tabId, files) {
  return new Promise((resolve, reject) => {
    chrome.scripting.executeScript(
      {
        target: { tabId },
        files,
      },
      () => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve();
      },
    );
  });
}

function updateTabUrl(tabId, url) {
  return new Promise((resolve, reject) => {
    chrome.tabs.update(tabId, { url }, (tab) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      resolve(tab);
    });
  });
}

function canInjectIntoUrl(url) {
  return (
    typeof url === "string" &&
    (url.startsWith("http://") || url.startsWith("https://"))
  );
}

async function injectContentScriptIntoTab(tabId) {
  try {
    await executeScript(tabId, ["content.js"]);
  } catch (_error) {}
}

function isValidHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch (_error) {
    return false;
  }
}

function resolveNavigationTarget(value) {
  const trimmed = String(value || "").trim();
  if (!trimmed) {
    return null;
  }

  if (/^[a-zA-Z][a-zA-Z\d+.-]*:/.test(trimmed)) {
    return isValidHttpUrl(trimmed) ? trimmed : null;
  }

  const ipv4Pattern = /^(?:\d{1,3}\.){3}\d{1,3}(?::\d{1,5})?(?:\/.*)?$/;
  if (ipv4Pattern.test(trimmed)) {
    const candidate = `http://${trimmed}`;
    return isValidHttpUrl(candidate) ? candidate : null;
  }

  const localhostPattern = /^localhost(?::\d{1,5})?(?:\/.*)?$/i;
  if (localhostPattern.test(trimmed)) {
    const candidate = `http://${trimmed}`;
    return isValidHttpUrl(candidate) ? candidate : null;
  }

  const domainPattern = /^[^\s.]+\.[^\s]+$/;
  if (domainPattern.test(trimmed)) {
    const candidate = `https://${trimmed}`;
    return isValidHttpUrl(candidate) ? candidate : null;
  }

  return `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
}

async function broadcastStateChange(enabled) {
  const tabs = await queryTabs({});

  for (const tab of tabs) {
    if (!tab || typeof tab.id !== "number" || !canInjectIntoUrl(tab.url)) {
      continue;
    }

    try {
      if (enabled) {
        await injectContentScriptIntoTab(tab.id);
      }
      await sendMessageToTab(tab.id, {
        type: MESSAGE_TYPES.STATE_CHANGED,
        enabled,
      });
    } catch (_error) {}
  }
}

async function broadcastLanguageChange(language) {
  const tabs = await queryTabs({});

  for (const tab of tabs) {
    if (!tab || typeof tab.id !== "number" || !canInjectIntoUrl(tab.url)) {
      continue;
    }

    try {
      await sendMessageToTab(tab.id, {
        type: MESSAGE_TYPES.LANGUAGE_CHANGED,
        language,
      });
    } catch (_error) {}
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  try {
    const result = await storageGet({
      [STORAGE_KEYS.enabled]: true,
      [STORAGE_KEYS.language]: "en",
    });
    const enabled = typeof result.enabled === "boolean" ? result.enabled : true;
    const language = normalizeLanguage(result.language);

    if (typeof result.enabled !== "boolean") {
      await storageSet({ [STORAGE_KEYS.enabled]: true });
    }

    if (language !== result.language) {
      await storageSet({ [STORAGE_KEYS.language]: language });
    }

    if (enabled) {
      await broadcastStateChange(true);
    }

    await broadcastLanguageChange(language);
  } catch (_error) {}
});

chrome.runtime.onStartup.addListener(async () => {
  try {
    const result = await storageGet({
      [STORAGE_KEYS.enabled]: true,
      [STORAGE_KEYS.language]: "en",
    });
    if (result.enabled) {
      await broadcastStateChange(true);
    }
    await broadcastLanguageChange(normalizeLanguage(result.language));
  } catch (_error) {}
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    try {
      if (!message || typeof message.type !== "string") {
        sendResponse({ ok: false, error: "Invalid message" });
        return;
      }

      if (message.type === MESSAGE_TYPES.GET_ENABLED) {
        const result = await storageGet({ [STORAGE_KEYS.enabled]: true });
        sendResponse({ ok: true, enabled: Boolean(result.enabled) });
        return;
      }

      if (message.type === MESSAGE_TYPES.GET_LANGUAGE) {
        const result = await storageGet({ [STORAGE_KEYS.language]: "en" });
        sendResponse({
          ok: true,
          language: normalizeLanguage(result.language),
        });
        return;
      }

      if (message.type === MESSAGE_TYPES.SET_ENABLED) {
        const enabled = Boolean(message.enabled);
        await storageSet({ [STORAGE_KEYS.enabled]: enabled });
        await broadcastStateChange(enabled);
        sendResponse({ ok: true, enabled });
        return;
      }

      if (message.type === MESSAGE_TYPES.SET_LANGUAGE) {
        const language = normalizeLanguage(message.language);
        await storageSet({ [STORAGE_KEYS.language]: language });
        await broadcastLanguageChange(language);
        sendResponse({ ok: true, language });
        return;
      }

      if (message.type === MESSAGE_TYPES.NAVIGATE_FROM_CONTENT) {
        const input = typeof message.value === "string" ? message.value : "";
        const targetUrl = resolveNavigationTarget(input);

        if (!targetUrl) {
          sendResponse({ ok: false, error: "Invalid URL or query" });
          return;
        }

        const tabId = sender?.tab?.id;
        if (typeof tabId !== "number") {
          sendResponse({ ok: false, error: "No active tab context" });
          return;
        }

        await updateTabUrl(tabId, targetUrl);
        await storageSet({ [STORAGE_KEYS.lastBrowserUrl]: targetUrl });
        sendResponse({ ok: true, url: targetUrl });
        return;
      }

      sendResponse({ ok: false, error: "Unsupported message type" });
    } catch (error) {
      const messageText =
        error instanceof Error ? error.message : "Unknown error";
      sendResponse({ ok: false, error: messageText });
    }
  })();

  return true;
});
