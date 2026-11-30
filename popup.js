const STORAGE_KEYS = {
  enabled: "enabled",
};

const MESSAGE_TYPES = {
  SET_ENABLED: "SET_ENABLED",
};

const enabledToggle = document.getElementById("enabledToggle");
const statusText = document.getElementById("statusText");
const versionText = document.getElementById("versionText");

function setStatus(status) {
  if (!statusText) {
    return;
  }

  statusText.classList.remove("enabled", "disabled", "error");

  if (status === "enabled") {
    statusText.textContent = "Enabled";
    statusText.classList.add("enabled");
    return;
  }

  if (status === "disabled") {
    statusText.textContent = "Disabled";
    statusText.classList.add("disabled");
    return;
  }

  statusText.textContent = "Error";
  statusText.classList.add("error");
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

    const result = await storageGet({ [STORAGE_KEYS.enabled]: true });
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

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local") {
    return;
  }
  if (!changes[STORAGE_KEYS.enabled]) {
    return;
  }

  const next = changes[STORAGE_KEYS.enabled].newValue;
  setToggleState(Boolean(next));
});

initialize();
