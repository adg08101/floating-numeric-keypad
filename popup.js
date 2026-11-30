const STORAGE_KEYS = {
  enabled: "enabled",
  language: "language",
};

const MESSAGE_TYPES = {
  SET_ENABLED: "SET_ENABLED",
  SET_LANGUAGE: "SET_LANGUAGE",
};

const SUPPORTED_LANGUAGES = new Set(["en", "es"]);

const I18N = {
  en: {
    subtitle: "Quick numeric input and browser navigation.",
    statusLabel: "Status",
    statusEnabled: "Enabled",
    statusDisabled: "Disabled",
    statusError: "Error",
    language: "Language",
    version: "Version",
  },
  es: {
    subtitle: "Entrada numérica rápida y navegación URL/búsqueda.",
    statusLabel: "Estado",
    statusEnabled: "Activo",
    statusDisabled: "Inactivo",
    statusError: "Error",
    language: "Idioma",
    version: "Versión",
  },
};

function normalizeLanguage(value) {
  const language = typeof value === "string" ? value.toLowerCase() : "en";
  return SUPPORTED_LANGUAGES.has(language) ? language : "en";
}

const enabledToggle = document.getElementById("enabledToggle");
const languageToggle = document.getElementById("languageToggle");
const statusText = document.getElementById("statusText");
const versionText = document.getElementById("versionText");
const subtitleText = document.getElementById("subtitleText");
const stateLabelText = document.getElementById("stateLabelText");
const languageLabelText = document.getElementById("languageLabelText");
const versionLabelText = document.getElementById("versionLabelText");

let currentLanguage = "en";

function getText() {
  return I18N[currentLanguage] || I18N.en;
}

function setStatus(status) {
  if (!statusText) {
    return;
  }

  const text = getText();

  statusText.classList.remove("enabled", "disabled", "error");

  if (status === "enabled") {
    statusText.textContent = text.statusEnabled;
    statusText.classList.add("enabled");
    return;
  }

  if (status === "disabled") {
    statusText.textContent = text.statusDisabled;
    statusText.classList.add("disabled");
    return;
  }

  statusText.textContent = text.statusError;
  statusText.classList.add("error");
}

function setLanguage(language) {
  currentLanguage = normalizeLanguage(language);
  const text = getText();

  if (subtitleText) {
    subtitleText.textContent = text.subtitle;
  }
  if (stateLabelText) {
    stateLabelText.textContent = text.statusLabel;
  }
  if (languageLabelText) {
    languageLabelText.textContent = text.language;
  }
  if (versionLabelText) {
    versionLabelText.textContent = text.version;
  }

  if (languageToggle) {
    const isSpanish = currentLanguage === "es";
    languageToggle.checked = isSpanish;
    languageToggle.setAttribute("aria-checked", String(isSpanish));
  }

  if (enabledToggle) {
    setStatus(enabledToggle.checked ? "enabled" : "disabled");
  }
}

function setToggleState(enabled) {
  if (!enabledToggle) {
    return;
  }
  enabledToggle.checked = enabled;
  enabledToggle.setAttribute("aria-checked", String(enabled));
  setStatus(enabled ? "enabled" : "disabled");
}

function storageGet(defaults) {
  return new Promise((resolve) => {
    chrome.storage.local.get(defaults, (result) => resolve(result));
  });
}

function sendMessage(message) {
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

async function initialize() {
  try {
    const manifest = chrome.runtime.getManifest();
    if (versionText) {
      versionText.textContent = manifest?.version || "-";
    }

    const result = await storageGet({
      [STORAGE_KEYS.enabled]: true,
      [STORAGE_KEYS.language]: "en",
    });

    setLanguage(result.language);
    const enabled = typeof result.enabled === "boolean" ? result.enabled : true;
    setToggleState(enabled);
  } catch (_error) {
    setStatus("error");
  }
}

if (enabledToggle) {
  enabledToggle.addEventListener("change", async () => {
    const requested = enabledToggle.checked;
    try {
      const response = await sendMessage({
        type: MESSAGE_TYPES.SET_ENABLED,
        enabled: requested,
      });

      if (!response || !response.ok) {
        throw new Error(response?.error || "Failed to update state");
      }

      setToggleState(Boolean(response.enabled));
    } catch (_error) {
      setToggleState(!requested);
      setStatus("error");
    }
  });
}

if (languageToggle) {
  languageToggle.addEventListener("change", async () => {
    const requestedLanguage = languageToggle.checked ? "es" : "en";
    const previousLanguage = currentLanguage;

    try {
      const response = await sendMessage({
        type: MESSAGE_TYPES.SET_LANGUAGE,
        language: requestedLanguage,
      });

      if (!response || !response.ok) {
        throw new Error(response?.error || "Failed to update language");
      }

      setLanguage(response.language);
    } catch (_error) {
      setLanguage(previousLanguage);
      setStatus("error");
    }
  });
}

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local") {
    return;
  }

  if (changes[STORAGE_KEYS.language]) {
    setLanguage(changes[STORAGE_KEYS.language].newValue);
  }

  if (changes[STORAGE_KEYS.enabled]) {
    const next = changes[STORAGE_KEYS.enabled].newValue;
    setToggleState(Boolean(next));
  }
});

initialize();
