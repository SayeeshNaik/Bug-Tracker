document
  .getElementById("toggleExtension")
  .addEventListener("change", function () {
    const isEnabled = document.getElementById("toggleExtension").checked;

    // Save state to localStorage
    chrome.storage.local.set({ "extension-enabled": isEnabled }, () => {
      console.log("Extension state saved:", isEnabled);
    });

    // Ensure content script is injected in the active tab then send message
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs && tabs[0];
      if (!tab) return;

      if (isEnabled && chrome.scripting && chrome.scripting.executeScript) {
        chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['content.js']
        }, () => {
          chrome.tabs.sendMessage(tab.id, { action: 'enableExtension' });
        });
      } else {
        chrome.tabs.sendMessage(tab.id, { action: isEnabled ? 'enableExtension' : 'disableExtension' });
      }
    });

    // Update UI
    document.getElementById("toggleLabel").textContent = isEnabled
      ? "Extension Enabled"
      : "Extension Disabled";
  });

// Initialize toggle state
chrome.storage.local.get("extension-enabled", (result) => {
  // Normalize stored value to boolean (accepts boolean true or string "true")
  const val = result && result["extension-enabled"];
  const isEnabled = val === true || val === "true" ? true : false;
  document.getElementById("toggleExtension").checked = isEnabled;
  document.getElementById("toggleLabel").textContent = isEnabled
    ? "Extension Enabled"
    : "Extension Disabled";
});
