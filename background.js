let mediaRecorder;
let recordedChunks = [];

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "captureScreenshot") {
    // Accept tabId from request (popup) or sender.tab (content script)
    const tabId = request.tabId || (sender && sender.tab && sender.tab.id);
    if (typeof tabId === "undefined") {
      sendResponse({ error: "No active tab available" });
      return true;
    }
    captureScreenshot(tabId).then(sendResponse);
    return true; // Keep message channel open
  }

  if (request.action === "startScreenRecording") {
    startScreenRecording(request.tabId).then(sendResponse);
    return true;
  }

  if (request.action === "stopScreenRecording") {
    stopScreenRecording().then(sendResponse);
    return true;
  }

  if (request.action === "downloadFile") {
    chrome.downloads.download({
      url: request.url,
      filename: request.filename,
      saveAs: true,
    });
  }
});

async function captureScreenshot(tabId) {
  try {
    // Verify permissions
    if (!chrome.tabs || !chrome.tabs.captureVisibleTab) {
      throw new Error("Missing required permissions. Please check extension permissions.");
    }

    // Get window ID with retry mechanism
    let windowId;
    let retryCount = 0;
    const maxRetries = 3;

    while (retryCount < maxRetries) {
      try {
        const tab = await chrome.tabs.get(tabId);
        if (tab && tab.windowId) {
          windowId = tab.windowId;
          break;
        }
        throw new Error("Invalid tab data");
      } catch (err) {
        retryCount++;
        if (retryCount === maxRetries) {
          // Final fallback to current window
          const win = await chrome.windows.getCurrent();
          windowId = win.id;
          console.warn("Using fallback window:", windowId);
        }
        await new Promise(resolve => setTimeout(resolve, 100 * retryCount));
      }
    }

    // Ensure the tab is ready and visible
    await chrome.tabs.update(tabId, { active: true });
    await new Promise(resolve => setTimeout(resolve, 150)); // Small delay for tab activation

    // Capture with multiple format fallbacks
    let fullScreenshot;
    const formats = ['png', 'jpeg'];
    const qualities = [100, 90, 75];

    for (const format of formats) {
      for (const quality of qualities) {
        try {
          fullScreenshot = await chrome.tabs.captureVisibleTab(windowId, {
            format,
            quality,
          });
          if (fullScreenshot) break;
        } catch (err) {
          console.warn(`Capture failed with format ${format} quality ${quality}:`, err);
          continue;
        }
      }
      if (fullScreenshot) break;
    }

    if (!fullScreenshot) {
      throw new Error("Failed to capture screenshot with all formats and qualities");
    }

    // Crop with error handling
    let croppedScreenshot;
    try {
      croppedScreenshot = await cropRight20Percent(fullScreenshot);
    } catch (cropError) {
      console.warn("Cropping failed, returning full screenshot:", cropError);
      croppedScreenshot = fullScreenshot;
    }

    return { 
      screenshotUrl: croppedScreenshot,
      metadata: {
        timestamp: new Date().toISOString(),
        tabId: tabId,
        windowId: windowId
      }
    };
  } catch (error) {
    console.error("Screenshot capture failed:", error);
    return {
      error: "Failed to capture screenshot",
      details: error.message,
      errorCode: error.name || 'UNKNOWN_ERROR',
      recoverable: error.message.includes('permission') || error.message.includes('format')
    };
  }
}

async function startScreenRecording(tabId) {
  try {
    const streamId = await new Promise(async (resolve, reject) => {
      // If a tabId is provided, try to resolve its Tab object to use as the targetTab
      let targetTab = null;
      if (typeof tabId !== "undefined") {
        try {
          targetTab = await chrome.tabs.get(tabId);
        } catch (err) {
          targetTab = null;
        }
      }

      chrome.desktopCapture.chooseDesktopMedia(
        ["screen", "window", "tab"],
        targetTab,
        (streamId) => {
          if (!streamId) {
            reject(new Error("No stream selected"));
          } else {
            resolve(streamId);
          }
        }
      );
    });

    // In a real implementation, you would use the streamId with MediaRecorder API
    // This is a simplified version
    return { success: true };
  } catch (error) {
    console.error("Error starting screen recording:", error);
    return { error: "Failed to start recording" };
  }
}

async function stopScreenRecording() {
  // In a real implementation, this would stop the MediaRecorder
  // and return the recorded video URL
  return new Promise((resolve) => {
    setTimeout(() => {
      // Simulate a video URL (in real app, create blob URL)
      resolve({ videoUrl: "data:video/webm;base64,..." });
    }, 1000);
  });
}

async function cropRight20Percent(base64Image) {
  try {
    // Validate input
    if (!base64Image || typeof base64Image !== 'string') {
      throw new Error('Invalid image data provided');
    }

    // Create an offscreen canvas with error handling
    let canvas, ctx;
    try {
      canvas = new OffscreenCanvas(1, 1);
      ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) {
        throw new Error('Failed to get canvas context');
      }
    } catch (canvasError) {
      console.error('Canvas initialization failed:', canvasError);
      throw new Error('Failed to initialize canvas for image processing');
    }

    // Load and validate image
    let imageBitmap;
    try {
      const blob = await fetch(base64Image).then(r => {
        if (!r.ok) throw new Error('Failed to fetch image data');
        return r.blob();
      });
      
      imageBitmap = await createImageBitmap(blob).catch(e => {
        throw new Error('Failed to create image bitmap: ' + e.message);
      });

      if (!imageBitmap.width || !imageBitmap.height) {
        throw new Error('Invalid image dimensions');
      }
    } catch (loadError) {
      console.error('Image loading failed:', loadError);
      throw new Error('Failed to load image for cropping');
    }

    // Calculate dimensions with validation
    const newWidth = Math.floor(imageBitmap.width * 0.8);
    if (newWidth <= 0) {
      throw new Error('Invalid crop width calculated');
    }

    // Set canvas dimensions
    canvas.width = newWidth;
    canvas.height = imageBitmap.height;

    // Perform the crop
    try {
      ctx.drawImage(
        imageBitmap,
        0, 0,           // Source X, Y
        newWidth, imageBitmap.height,  // Source width/height
        0, 0,           // Destination X, Y
        newWidth, imageBitmap.height   // Destination width/height
      );
    } catch (drawError) {
      console.error('Drawing to canvas failed:', drawError);
      throw new Error('Failed to crop image');
    }

    // Convert to final format
    try {
      const croppedBlob = await canvas.convertToBlob({ 
        type: 'image/png',
        quality: 0.95
      });
      return await blobToBase64(croppedBlob);
    } catch (conversionError) {
      console.error('Image conversion failed:', conversionError);
      throw new Error('Failed to process cropped image');
    }
  } catch (error) {
    console.error("Image cropping failed:", error);
    throw new Error(`Cropping failed: ${error.message}`);
  } finally {
    // Clean up resources if needed
    try {
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    } catch (e) {
      console.warn('Canvas cleanup failed:', e);
    }
  }
}

// Helper function to convert Blob to base64
function blobToBase64(blob) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(blob);
  });
}
