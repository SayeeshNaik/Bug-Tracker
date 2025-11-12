// Prevent double-initialization if content script is injected multiple times
if (window.__bugTrackerContentScriptLoaded) {
  console.log('[bug-tracker] content script already initialized on this page');
} else {
  window.__bugTrackerContentScriptLoaded = true;

  let extensionEnabled = false;
let selectedElements = [];
let panelFrame = null;

let statesData = {
  isScreenFreezed: true,
};

// Check initial state (accept either boolean true or string "true")
chrome.storage.local.get("extension-enabled", (result) => {
  const val = result["extension-enabled"];
  if (val === true || val === "true") {
    enableExtension();
  }
});

// Debug: indicate content script loaded
try {
  console.log('[bug-tracker] content script loaded on', location.href);
} catch (e) {}

// Message listener remains the same
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  try { console.log('[bug-tracker] runtime.onMessage received:', request && request.action, 'from', sender && sender.tab && sender.tab.id); } catch(e) {}
  if (request.action === "enableExtension") {
    enableExtension();
  } else if (request.action === "disableExtension") {
    disableExtension();
  }

  if (request.action === "PanelJS") {
    statesData.isScreenFreezed = request.states.isScreenFreezed;
  }
});

function enableExtension() {
  if (extensionEnabled) {
    console.log('[bug-tracker] enableExtension called but already enabled');
    return;
  }

  extensionEnabled = true;

  // Create partition (defensive)
  try {
    partitionWindow();
  } catch (err) {
    console.error('[bug-tracker] partitionWindow failed:', err);
  }

  // Add event listeners for element selection
  document.addEventListener("mouseover", handleMouseOver);
  document.addEventListener("mouseout", handleMouseOut);
  document.addEventListener("click", handleElementClick, true);
}

function disableExtension() {
  extensionEnabled = false;


  // Clear all selected elements
  selectedElements.forEach((sel) => {
    sel.element.style.outline = "";
    sel.element.style.backgroundColor = "";
  });
  selectedElements = [];

  // Remove partition
  const partitionContainer = document.getElementById(
    "bugTrackerPartitionContainer"
  );
  if (partitionContainer) {
    // Move all content back to body
    const mainContainer = document.getElementById("bugTrackerMainContainer");
    while (mainContainer && mainContainer.firstChild) {
      document.body.appendChild(mainContainer.firstChild);
    }

    partitionContainer.remove();
    panelFrame = null;
  }

  // Reset any selected elements
  if (selectedElements.length) {
    selectedElements.style.outline = "";
    selectedElements.style.backgroundColor = ""; // Clear background color too
    selectedElements = null;
  }

  // Remove event listeners
  document.removeEventListener("mouseover", handleMouseOver);
  document.removeEventListener("mouseout", handleMouseOut);
  document.removeEventListener("click", handleElementClick, true);
}

function partitionWindow() {
  console.log('[bug-tracker] partitionWindow called');
  // Avoid creating multiple partitions
  if (document.getElementById('bugTrackerPartitionContainer')) {
    console.log('[bug-tracker] partition already exists, skipping creation');
    return;
  }
  // Create a container for the partitioned layout
  const partitionContainer = document.createElement("div");
  partitionContainer.id = "bugTrackerPartitionContainer";
  partitionContainer.style.display = "flex";
  partitionContainer.style.width = "100%";
  partitionContainer.style.height = "100vh";
  partitionContainer.style.position = "fixed";
  partitionContainer.style.top = "0";
  partitionContainer.style.left = "0";
  partitionContainer.style.zIndex = "999998";

  // Create main content container (80%)
  const mainContainer = document.createElement("div");
  mainContainer.id = "bugTrackerMainContainer";
  mainContainer.style.width = "80%";
  mainContainer.style.height = "100vh";
  mainContainer.style.overflow = "auto";

  // Move all body content into the main container
  while (document.body.firstChild) {
    mainContainer.appendChild(document.body.firstChild);
  }

  // Create panel container (20%)
  const panelContainer = document.createElement("div");
  panelContainer.id = "bugTrackerPanelContainer";
  panelContainer.style.width = "20%";
  panelContainer.style.height = "100vh";
  panelContainer.style.backgroundColor = "white";
  panelContainer.style.borderLeft = "1px solid #ddd";
  panelContainer.style.boxSizing = "border-box";
  panelContainer.style.overflow = "auto";

  // Create panel iframe
  panelFrame = document.createElement("iframe");
  panelFrame.id = "bugTrackerPanel";
  const panelUrl = chrome.runtime.getURL("panel.html");
  panelFrame.src = panelUrl;
  // Add load / error handlers so we can detect CSP/frame-ancestors blocking
  panelFrame.onload = () => {
    console.log('[bug-tracker] panel iframe loaded');
  };
  panelFrame.onerror = (err) => {
    console.warn('[bug-tracker] panel iframe failed to load, falling back to open-in-new-tab', err);
    // Remove iframe and show a simple fallback panel with an "Open Panel" button
    try {
      panelFrame.remove();
    } catch (e) {}

    const fallback = document.createElement('div');
    fallback.id = 'bugTrackerPanelFallback';
    fallback.style.padding = '12px';
    fallback.style.boxSizing = 'border-box';
    fallback.innerHTML = `<div style="font-family: sans-serif;">
      <h3 style="margin-top:0;">Bug Tracker Panel</h3>
      <p>The embedded panel was blocked on this site. Open the full panel in a new tab.</p>
      <button id="openBugTrackerFullPanel">Open Panel</button>
    </div>`;

    panelContainer.replaceChild(fallback, panelContainer.querySelector('#bugTrackerPanelContainer')?.firstChild || panelFrame);

    const btn = fallback.querySelector('#openBugTrackerFullPanel');
    btn.addEventListener('click', () => {
      window.open(panelUrl, '_blank');
    });
  };
  panelFrame.style.width = "100%";
  panelFrame.style.height = "100%";
  panelFrame.style.border = "none";

  // Append elements
  panelContainer.appendChild(panelFrame);
  partitionContainer.appendChild(mainContainer);
  partitionContainer.appendChild(panelContainer);
  document.body.appendChild(partitionContainer);
}

function handleMouseOver(e) {
  if (!extensionEnabled) return;
  if (!statesData.isScreenFreezed) {
    return;
  }
  const element = e.target;
  element.style.outline = "2px solid green";
}

function handleMouseOut(e) {
  if (!extensionEnabled) return;

  const element = e.target;
  // Only remove outline if it's the green hover outline (not red selection)
  if (!selectedElements.some((sel) => sel.element === element)) {
    element.style.outline = "";
  }
}

// Update the handleElementClick function
function handleElementClick(e) {
  if (!extensionEnabled) return;

  if (statesData.isScreenFreezed) {
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
  } else {
    return;
  }

  const clickedElement = e.target;

  // Check if element is already selected
  const existingIndex = selectedElements.findIndex(
    (el) => el.element === clickedElement
  );

  if (existingIndex >= 0) {
    // If already selected, remove it
    selectedElements[existingIndex].element.style.outline = "";
    selectedElements[existingIndex].element.style.backgroundColor = "";
    selectedElements.splice(existingIndex, 1);
  } else {
    // If new selection, add it
    clickedElement.style.outline = "2px solid red";
    clickedElement.style.backgroundColor = "rgba(255, 0, 0, 0.2)";
    selectedElements.push({
      element: clickedElement,
      info: getElementInfo(clickedElement),
    });
  }
}

function getElementInfo(element) {
  return {
    tagName: element.tagName,
    id: element.id,
    classes: element.className,
    text: element.innerText,
    xpath: getXPath(element),
  };
}

function getXPath(element) {
  if (element.id) return `//*[@id="${element.id}"]`;
  if (element === document.body) return "/html/body";

  let ix = 0;
  const siblings = element.parentNode.childNodes;

  for (let i = 0; i < siblings.length; i++) {
    const sibling = siblings[i];
    if (sibling === element) {
      return `${getXPath(element.parentNode)}/${element.tagName}[${ix + 1}]`;
    }
    if (sibling.nodeType === 1 && sibling.tagName === element.tagName) {
      ix++;
    }
  }
}

} // end guard for __bugTrackerContentScriptLoaded
