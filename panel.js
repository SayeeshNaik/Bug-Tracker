let selectedElementInfo = null;
let attachments = [];
var finalDocumentation = [];

// LocalStorage key for persisted reports
const STORAGE_KEY = 'bug-tracker-finalDocumentation';

// Load saved reports when panel loads
loadFinalDocumentationFromLocalStorage();

// Listen for storage changes from other tabs/windows and re-render
window.addEventListener('storage', (e) => {
  if (e.key === STORAGE_KEY) {
    loadFinalDocumentationFromLocalStorage();
  }
});

document.getElementById('captureScreenshot').addEventListener('click', captureScreenshot);
// document.getElementById('captureScreenRecord').addEventListener('click', captureScreenRecord);
document.getElementById('addNewBug').addEventListener('click', ()=>addNewBug(isGenerate=false));
document.getElementById('generateDocument').addEventListener('click', async function() {
  try {
    // 1. Validate your input data first
    // if (!Array.isArray(finalDocumentation) || finalDocumentation.length === 0) {
    //   throw new Error('No bug reports available to generate documentation');
    // }

    // 2. Optional: Show loading state
    this.disabled = true;
    this.textContent = 'Generating...';

    var mainTitle = "Bug Report Documantation"

    var userDefinedBugTitle = document.getElementById("report-name").value;
    if(userDefinedBugTitle) {
      if(userDefinedBugTitle.trim()) {
        mainTitle = userDefinedBugTitle
      }
    }

    var userDefinedTheme = document.getElementById("theme").value;

    // 3. Generate and download the document
    const report = await generateConsolidatedDocument({
      theme: userDefinedTheme, 
      title: mainTitle
    });

    try {
      await report.download();
      // After successful download, clear saved reports
      clearSavedReports();
    } catch { return }
    
    
  } catch (error) {
    console.error('Failed to generate document:', error);
    // alert(`Error: ${error.message}`);
    return
  } finally {
    // 4. Restore button state
    this.disabled = false;
    this.textContent = 'Generate Document';
  }
});

document.getElementById("isScreenFreezed").addEventListener('change', sendStatesToContentJS);


// Listen for messages from content script
window.addEventListener('message', (event) => {
  if (event.data.action === 'elementsSelected') {
    updateSelectedElementsInfo(event.data.elementsInfo);
  }
});

function updateSelectedElementsInfo(elementsInfo) {
  const description = document.getElementById('bugDescription');
  description.value += '\n\nSelected Elements:';
  
  elementsInfo.forEach((elementInfo, index) => {
    description.value += `\n\nElement #${index + 1}:\n` +
      `Tag: ${elementInfo.tagName}\n` +
      (elementInfo.id ? `ID: ${elementInfo.id}\n` : '') +
      (elementInfo.classes ? `Classes: ${elementInfo.classes}\n` : '') +
      `XPath: ${elementInfo.xpath}\n`;
  });
}

async function captureScreenshot() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    
    chrome.runtime.sendMessage({
      action: 'captureScreenshot',
      tabId: tab.id
    }, (response) => {
      if (response && response.screenshotUrl) {
        addAttachment('screenshot', response.screenshotUrl);
      }
    });
  } catch (error) {
    console.error('Error capturing screenshot:', error);
  }
}

async function captureScreenRecord() {
  try {
    // This would need more complex implementation with MediaRecorder API
    // For now, we'll simulate with a short recording
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    
    chrome.runtime.sendMessage({
      action: 'startScreenRecording',
      tabId: tab.id
    });
    
    // In a real implementation, you'd have a stop button
    setTimeout(() => {
      chrome.runtime.sendMessage({
        action: 'stopScreenRecording'
      }, (response) => {
        if (response && response.videoUrl) {
          addAttachment('video', response.videoUrl);
        }
      });
    }, 5000); // 5 second recording for demo
    
  } catch (error) {
    console.error('Error capturing screen recording:', error);
  }
}

function addAttachment(type, url) {
  const attachment = {
    id: Date.now(),
    type,
    url,
    timestamp: new Date().toISOString()
  };
  
  attachments.push(attachment);
  renderAttachment(attachment);
}

function renderAttachment(attachment) {
  const list = document.getElementById('attachmentList');
  const item = document.createElement('div');
  item.className = 'attachment-item';
  item.dataset.timestamp = attachment.timestamp; // Store timestamp as data attribute

  if (attachment.type === 'screenshot') {
    item.innerHTML = `
      <div class="attachment-preview">
        <img src="${attachment.url}">
      </div>
      <div class="attachment-controls">
        <div class="attachment-name">
          <span class="name-display">${attachment.customName || `Screenshot - ${new Date(attachment.timestamp).toLocaleTimeString()}`}</span>
          <input 
            class="name-edit" 
            value="${attachment.customName || ''}"
            placeholder="Enter custom name"
            style="display: none;"
          >
        </div>
        <div style="display: space-between">
          <button class="rename-btn">Rename</button>
          <button class="save-btn" style="display: none;">Save</button>
        </div>
      </div>
    `;
  } else if (attachment.type === 'video') {
    item.innerHTML = `
      <video controls width="100" src="${attachment.url}"></video>
      <span>Recording - ${new Date(attachment.timestamp).toLocaleTimeString()}</span>
    `;
  }

  list.appendChild(item);

  // Add rename functionality for screenshots
  if (attachment.type === 'screenshot') {
    const renameBtn = item.querySelector('.rename-btn');
    const saveBtn = item.querySelector('.save-btn');
    const nameDisplay = item.querySelector('.name-display');
    const nameInput = item.querySelector('.name-edit');

    renameBtn.addEventListener('click', () => {
      nameDisplay.style.display = 'none';
      nameInput.style.display = 'inline-block';
      renameBtn.style.display = 'none';
      saveBtn.style.display = 'inline-block';
      nameInput.focus();
    });

    saveBtn.addEventListener('click', () => {
      const newName = nameInput.value.trim();
      
      // Update the attachment object
      const attachmentIndex = attachments.findIndex(
        att => att.timestamp === attachment.timestamp
      );
      
      if (attachmentIndex !== -1) {
        attachments[attachmentIndex].customName = newName || null;
        
        // Update display
        nameDisplay.textContent = newName || 
          `Screenshot - ${new Date(attachment.timestamp).toLocaleTimeString()}`;
      }

      // Reset UI
      nameDisplay.style.display = 'inline-block';
      nameInput.style.display = 'none';
      renameBtn.style.display = 'inline-block';
      saveBtn.style.display = 'none';
    });

    // Handle Enter key press
    nameInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        saveBtn.click();
      }
    });

  }
}

function resetAllStates() {
  // Reset form fields (use .value for input/textarea elements)
  document.getElementById('bugTitle').value = '';
  document.getElementById('bugDescription').value = '';
  
  // Reset selected elements
  if(selectedElementInfo) {
    selectedElementInfo.forEach(el => {
      el.element.style.outline = '';
      el.element.style.backgroundColor = '';
    });
  }
  selectedElementInfo = [];
  
  // Reset attachments
  attachments = [];
  
  // Clear attachments UI
  const attachmentList = document.getElementById('attachmentList');
  if (attachmentList) {
    attachmentList.innerHTML = '';
  }
  
  // Reset any other relevant UI elements
  const redElements = document.querySelectorAll('[style*="background-color: rgba(255, 0, 0, 0.2)"]');
  redElements.forEach(el => {
    el.style.outline = '';
    el.style.backgroundColor = '';
  });
}


function addNewBug(isGenerate){
  const bugTitle = document.getElementById('bugTitle').value;
  const bugDescription = document.getElementById('bugDescription').value;

  
  if(!bugTitle  && !isGenerate){
    window.alert('Bug title is required !!');
    return
  }

  const bugData = {
    title: bugTitle,
    description: bugDescription,
    timestamp: new Date().toISOString(),
    attachments: attachments
  }

  chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
    bugData.currentUrl = tabs[0]?.url;
    if(bugTitle){
      finalDocumentation.push(bugData);
      console.table(finalDocumentation);
      // Persist to localStorage so it survives tab switches
      saveFinalDocumentationToLocalStorage();
      renderSavedReports();
    }

    resetAllStates();
  });

  return true;
}


async function generateConsolidatedDocument({
  includeTimestamps = true,
  theme = 'dark',
  title = 'Bug Report'
} = {}) {

  // For Add recently added record
  let isValidReport = addNewBug(isGenerate=true);
  if(!isValidReport){
    return
  }

  const bugTitle = document.getElementById('bugTitle').value;
  if(!bugTitle && finalDocumentation.length == 0){
    window.alert('Bug title is required !!');
    return
  }

  const reports = finalDocumentation;
  
  if (!Array.isArray(reports) || reports.length === 0) {
    // throw new Error('At least one report is required !!');
    return
  }


  const styles = {
    light: `
      body { background-color: #fff; color: #333; }
      .report { background-color: #f9f9f9; }
    `,
    dark: `
      body { background-color: #222; color: #eee; }
      .report { background-color: #333; }
    `
  };

  const formatContent = (content) => 
    content?.replace(/\n/g, '<br>').replace(/\t/g, '&nbsp;&nbsp;&nbsp;&nbsp;') || '';

  const formatDate = (timestamp) => 
    includeTimestamps && timestamp ? new Date(timestamp).toLocaleString() : '';

  // Document header
  let htmlContent = `
    <!DOCTYPE html>
    <html>
    <head>
      <title>${title}</title>
      <meta charset="UTF-8">
      <style>
        body {
          font-family: Arial, sans-serif;
          line-height: 1.6;
          max-width: 1000px;
          margin: 0 auto;
          padding: 20px;
        }
        h1 { color: #d9534f; text-align: center; }
        h2 { color: ${theme === 'dark' ? '#ff6b6b' : '#d9534f'}; }
        .report {
          margin-bottom: 40px;
          padding: 20px;
          border-radius: 5px;
          page-break-inside: avoid;
        }
        .report-header {
          border-bottom: 1px solid ${theme === 'dark' ? '#555' : '#ddd'};
          padding-bottom: 10px;
          margin-bottom: 15px;
        }
        .attachment {
          margin: 15px 0;
          padding: 10px;
          border: 1px solid ${theme === 'dark' ? '#555' : '#ddd'};
          border-radius: 4px;
        }
        img, video {
          max-width: 100%;
          max-height: 400px;
          border: 1px solid ${theme === 'dark' ? '#555' : '#ddd'};
        }
        .element-info {
          font-family: monospace;
          background-color: ${theme === 'dark' ? '#444' : '#f0f0f0'};
          padding: 8px;
          border-radius: 3px;
          margin: 5px 0;
        }
        ${styles[theme]}
        @media print {
          body { padding: 0; }
          .report { page-break-inside: avoid; }
        }
      </style>
    </head>
    <body>
      <h1>${title}</h1>
      <p>Total Reports: ${reports.length}</p>
  `;

  // Add each report
  reports.forEach((report, index) => {
    htmlContent += `
      <div class="report" id="report-${index}">
        <div class="report-header">
          <h2>Report #${index + 1}: ${formatContent(report.title)}</h2>
          ${report.timestamp ? `<p>Reported: ${formatDate(report.timestamp)}</p>` : ''}
        </div>
    `;

    // Description
    if (report.description) {
      htmlContent += `
        <div class="section">
          <h3>Description</h3>
          <p>${formatContent(report.description)}</p>
        </div>
      `;
    }

    // CurrentURL
    if (report.currentUrl) {
      htmlContent += `
        <div class="section" style="display:flex; align-items:center; gap: 10px;">
          <h3>URL: </h3>
          <p class="smart-url" onclick="window.open('${report.currentUrl}', '_blank')">
            ${report.currentUrl}
          </p>        
        </div>
      `;
    }

    // Selected Elements
    if (report.elements?.length > 0) {
      htmlContent += `
        <div class="section">
          <h3>Selected Elements (${report.elements.length})</h3>
          <div class="element-list">
      `;

      report.elements.forEach(element => {
        htmlContent += `
          <div class="element-info">
            <strong>${element.tagName}</strong>
            ${element.id ? `<br>ID: ${element.id}` : ''}
            ${element.classes ? `<br>Classes: ${element.classes}` : ''}
            <br>XPath: ${element.xpath}
          </div>
        `;
      });

      htmlContent += `
          </div>
        </div>
      `;
    }

    // Attachments
    if (report.attachments?.length > 0) {
      htmlContent += `
        <div class="section">
          <h3>Attachments (${report.attachments.length})</h3>
      `;

      report.attachments.forEach(attachment => {
        htmlContent += `
          <div class="attachment">
            <h4>${attachment.type === 'screenshot' ? 'Screenshot : ' : 'Recording: '} 
                <span style="font-weight:normal; margin-left:5px"> ${attachment?.customName || formatDate(attachment.timestamp)} </span>
            </h4>
            ${attachment.type === 'screenshot' ? 
              `<img src="${attachment.url}" alt="Screenshot">` : 
              `<video controls src="${attachment.url}"></video>`}
          </div>
        `;
      });

      htmlContent += `</div>`;
    }

    htmlContent += `</div>`; // Close report div
  });

  // Document footer
  htmlContent += `
      <footer style="margin-top: 40px; text-align: center; font-size: 0.8em; display:flex; justify-content:space-between;">
        <span>Generated on ${formatDate(new Date().toISOString())}</span>
        <span>&copy; Dev: Sayeesh-Naik<span>
      </footer>
    </body>
    </html>
  `;

  const blob = new Blob([htmlContent], { type: 'text/html' });
  const url = URL.createObjectURL(blob);
  const filename = `Bug-Reports - ${formatDate(new Date().toISOString()).replace(/[/:, ]/g, '-')}.html`;
  

  return {
    url,
    filename,
    htmlContent,
    async download() {
      await chrome.runtime.sendMessage({
        action: 'downloadFile',
        url,
        filename
      });
    }
  };
}


// Freeze Screen Status
function sendStatesToContentJS() {
  const states = {
    isScreenFreezed: document.getElementById("isScreenFreezed").checked
  };

  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    chrome.tabs.sendMessage(tabs[0].id, {
      action: 'PanelJS',
      states: states
    });
  });
}

// Toggle Manager
document.getElementById('toggleExtension').addEventListener('change', function() {
  
  const isEnabled = document.getElementById("toggleExtension").checked;
  
  // Save state to localStorage
  chrome.storage.local.set({ 'extension-enabled': isEnabled }, () => {
  });
  
  // Ensure content script is injected in the active tab then send message
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs && tabs[0];
    if (!tab) return;

    if (isEnabled && chrome.scripting && chrome.scripting.executeScript) {
      // Inject content.js into the page if not already present. content.js has a guard so re-injection is safe.
      chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content.js']
      }, () => {
        // After injection (or if already present), send enable message
        chrome.tabs.sendMessage(tab.id, { action: 'enableExtension' });
      });
    } else {
      // Just send the disable message
      chrome.tabs.sendMessage(tab.id, { action: isEnabled ? 'enableExtension' : 'disableExtension' });
    }
  });
})

// Initialize toggle state
chrome.storage.local.get('extension-enabled', (result) => {
  // Normalize stored value to boolean (accept boolean true or string "true")
  const val = result && result['extension-enabled'];
  const isEnabled = val === true || val === 'true' ? true : false;
  document.getElementById('toggleExtension').checked = isEnabled;
});


  // ------------------ persistence helpers ------------------
  function saveFinalDocumentationToLocalStorage() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(finalDocumentation));
    } catch (e) {
      console.error('[bug-tracker] failed to save finalDocumentation to localStorage', e);
    }
  }

  function loadFinalDocumentationFromLocalStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        finalDocumentation = JSON.parse(raw) || [];
      } else {
        finalDocumentation = [];
      }
    } catch (e) {
      console.error('[bug-tracker] failed to load finalDocumentation from localStorage', e);
      finalDocumentation = [];
    }
    renderSavedReports();
  }

  function clearSavedReports() {
    finalDocumentation = [];
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (e) {
      console.error('[bug-tracker] failed to clear localStorage', e);
    }
    renderSavedReports();
  }

  function renderSavedReports() {
    const container = document.getElementById('savedReports');
    if (!container) return;
    container.innerHTML = '';

    if (!Array.isArray(finalDocumentation) || finalDocumentation.length === 0) {
      container.innerHTML = '<p>No saved reports</p>';
      return;
    }

    finalDocumentation.forEach((report, idx) => {
      const el = document.createElement('div');
      el.className = 'saved-report-item';
      el.style.border = '1px solid #ddd';
      el.style.padding = '8px';
      el.style.marginBottom = '8px';

      const title = document.createElement('div');
      title.textContent = `${idx + 1}. ${report.title || 'Untitled'} `;
      title.style.fontWeight = 'bold';

      const meta = document.createElement('div');
      meta.style.fontSize = '0.9em';
      meta.style.color = '#666';
      meta.textContent = `${report.currentUrl || ''} — ${new Date(report.timestamp).toLocaleString()}`;

      const actions = document.createElement('div');
      actions.style.marginTop = '6px';

      const deleteBtn = document.createElement('button');
      deleteBtn.textContent = 'Delete';
      deleteBtn.addEventListener('click', () => {
        finalDocumentation.splice(idx, 1);
        saveFinalDocumentationToLocalStorage();
        renderSavedReports();
      });

      actions.appendChild(deleteBtn);

      el.appendChild(title);
      el.appendChild(meta);
      el.appendChild(actions);

      container.appendChild(el);
    });
  }


