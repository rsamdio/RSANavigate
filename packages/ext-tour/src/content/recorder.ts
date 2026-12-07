import {
  captureDOMSnapshot,
  DOMSnapshot,
  APP_PRODUCTION_URL,
  STUDIO_BRIDGE_MESSAGES,
  EXTENSION_RUNTIME_MESSAGES,
  EXTENSION_PROTOCOL_VERSION
} from '@serverless-tour/common';

let isRecordingActive = false;
let currentDemoId: string | null = null;
let recordedStepsCount = 0;
let floatingWidgetEl: HTMLDivElement | null = null;

function getProductionHostname(): string {
  try {
    return new URL(APP_PRODUCTION_URL).hostname;
  } catch {
    return '';
  }
}

function isAllowedStudioHostname(): boolean {
  const host = window.location.hostname.toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1') return true;
  if (host === 'rsamdio.org' || host.endsWith('.rsamdio.org')) return true;
  const prodHost = getProductionHostname();
  return !!prodHost && host === prodHost.toLowerCase();
}

function isStudioPage() {
  const path = window.location.pathname;
  return path.startsWith('/admin') || path.startsWith('/auth') || path.startsWith('/studio');
}

/**
 * True only on Studio admin/auth routes on allowed hosts. Public player/vanity URLs
 * must not activate the window.postMessage bridge (prevents same-origin spoofing).
 */
function isStudioBridgeHost(): boolean {
  return isAllowedStudioHostname() && isStudioPage();
}

const IS_STUDIO_BRIDGE_HOST = isStudioBridgeHost();

// Initialize and check storage
chrome.storage.local.get(['activeTourSession'], (res) => {
  if (res.activeTourSession && res.activeTourSession.isRecording === true) {
    if (!isStudioPage()) {
      startInPageRecording(res.activeTourSession.demoId, res.activeTourSession.stepCount || 0);
    }
  } else {
    stopInPageRecording();
  }
});

// Listen for status changes from background
chrome.runtime.onMessage.addListener((message) => {
  if (message.type === EXTENSION_RUNTIME_MESSAGES.RECORDING_STATUS_CHANGED) {
    if (message.session && message.session.isRecording === true) {
      if (!isStudioPage()) {
        startInPageRecording(message.session.demoId, message.session.stepCount);
      }
    } else {
      stopInPageRecording();
    }
  }
});

function startInPageRecording(demoId: string, initialCount = 0) {
  if (isStudioPage()) return;
  if (isRecordingActive && currentDemoId === demoId) {
    updateWidgetStepCount(initialCount);
    return;
  }
  isRecordingActive = true;
  currentDemoId = demoId;
  recordedStepsCount = initialCount;

  injectFloatingWidget();
  attachCaptureListeners();
}

function stopInPageRecording() {
  isRecordingActive = false;
  currentDemoId = null;
  removeFloatingWidget();
  detachCaptureListeners();
}

function injectFloatingWidget() {
  if (isStudioPage()) return;
  if (floatingWidgetEl || document.getElementById('navigate-tour-recorder-widget')) return;

  if (!document.body) {
    window.addEventListener('DOMContentLoaded', injectFloatingWidget, { once: true });
    return;
  }

  floatingWidgetEl = document.createElement('div');
  floatingWidgetEl.id = 'navigate-tour-recorder-widget';
  floatingWidgetEl.style.cssText = `
    position: fixed;
    bottom: 24px;
    right: 24px;
    z-index: 2147483647;
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 20px;
    padding: 10px 16px;
    box-shadow: 0 20px 30px -10px rgba(12, 60, 96, 0.25), 0 8px 12px -4px rgba(0, 0, 0, 0.1);
    display: flex;
    align-items: center;
    gap: 12px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    color: #0f172a;
    user-select: none;
  `;

  floatingWidgetEl.innerHTML = `
    <div style="display: flex; align-items: center; gap: 8px;">
      <div style="width: 10px; height: 10px; border-radius: 50%; background: #ef4444; box-shadow: 0 0 10px #ef4444;"></div>
      <span style="font-size: 12px; font-weight: 800; color: #0c3c60;">NAVIGATE</span>
      <span id="navigate-step-badge" style="font-size: 11px; font-weight: 700; font-family: monospace; background: #eff6ff; color: #1d4ed8; padding: 2px 8px; border-radius: 9999px; border: 1px solid #bfdbfe;">
        ${recordedStepsCount} Steps
      </span>
    </div>

    <div style="width: 1px; height: 18px; background: #e2e8f0;"></div>

    <button id="navigate-capture-now-btn" style="background: #eff6ff; color: #0c3c60; border: 1px solid #bfdbfe; border-radius: 10px; padding: 5px 10px; font-size: 11px; font-weight: 700; cursor: pointer;">
      Capture View
    </button>

    <button id="navigate-finish-btn" style="background: #0c3c60; color: white; border: none; border-radius: 10px; padding: 6px 14px; font-size: 11px; font-weight: 700; cursor: pointer; box-shadow: 0 4px 6px -1px rgba(12, 60, 96, 0.3);">
      Finish Recording
    </button>

    <button id="navigate-close-widget-btn" title="Stop & Close Widget" style="background: transparent; color: #94a3b8; border: none; border-radius: 6px; padding: 4px 6px; font-size: 13px; font-weight: 700; cursor: pointer;">
      ✕
    </button>
  `;

  document.body.appendChild(floatingWidgetEl);

  document.getElementById('navigate-capture-now-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    handleManualCapture();
  });

  document.getElementById('navigate-finish-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    chrome.runtime.sendMessage({ type: EXTENSION_RUNTIME_MESSAGES.STOP_RECORDING });
    stopInPageRecording();
  });

  document.getElementById('navigate-close-widget-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    chrome.runtime.sendMessage({ type: EXTENSION_RUNTIME_MESSAGES.STOP_RECORDING });
    stopInPageRecording();
  });
}

function removeFloatingWidget() {
  const el = document.getElementById('navigate-tour-recorder-widget');
  if (el) el.remove();
  if (floatingWidgetEl) {
    floatingWidgetEl.remove();
    floatingWidgetEl = null;
  }
}

function updateWidgetStepCount(count: number) {
  recordedStepsCount = count;
  const badge = document.getElementById('navigate-step-badge');
  if (badge) {
    badge.innerText = `${count} Steps`;
  }
}

function handleManualCapture() {
  if (floatingWidgetEl) {
    floatingWidgetEl.style.display = 'none';
  }
  const snapshot = captureDOMSnapshot(null, undefined, { inlineStyles: true });
  if (floatingWidgetEl) {
    floatingWidgetEl.style.display = 'flex';
  }
  recordStepSnapshot(snapshot);
}

function handleUserClick(e: MouseEvent) {
  if (!isRecordingActive) return;

  let target = e.target as Element;
  
  if (target === document.body || target === document.documentElement) {
    const deepEl = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
    if (deepEl && deepEl !== document.body && deepEl !== document.documentElement) {
      target = deepEl;
    }
  }

  // Ignore clicks inside the recorder widget
  if (floatingWidgetEl && floatingWidgetEl.contains(target)) return;

  // Momentarily hide recorder widget during snapshot creation so it is 100% absent from DOM
  if (floatingWidgetEl) {
    floatingWidgetEl.style.display = 'none';
  }

  // Capture snapshot FIRST — DOM is pristine, no mutations
  const coords = { x: e.pageX, y: e.pageY };
  const snapshot = captureDOMSnapshot(target, coords, { inlineStyles: true });

  if (floatingWidgetEl) {
    floatingWidgetEl.style.display = 'flex';
  }

  // Flash clicked element with subtle visual indicator via external overlay (never mutates target.style)
  if (target && target instanceof HTMLElement) {
    showClickPulseOverlay(target);
  }

  recordStepSnapshot(snapshot);
}

function showClickPulseOverlay(element: HTMLElement) {
  try {
    const existing = document.getElementById('navigate-click-pulse');
    if (existing) existing.remove();

    const rect = element.getBoundingClientRect();
    const overlay = document.createElement('div');
    overlay.id = 'navigate-click-pulse';
    overlay.style.cssText = `
      position: fixed;
      top: ${rect.top - 2}px;
      left: ${rect.left - 2}px;
      width: ${rect.width + 4}px;
      height: ${rect.height + 4}px;
      border: 2px solid #3b82f6;
      border-radius: 4px;
      pointer-events: none;
      z-index: 2147483646;
      box-shadow: 0 0 0 4px rgba(59, 130, 246, 0.2);
      transition: opacity 0.3s ease-out;
    `;
    document.body.appendChild(overlay);
    setTimeout(() => {
      overlay.style.opacity = '0';
      setTimeout(() => overlay.remove(), 300);
    }, 400);
  } catch {}
}

function recordStepSnapshot(snapshot: DOMSnapshot) {
  chrome.runtime.sendMessage(
    {
      type: EXTENSION_RUNTIME_MESSAGES.STEP_RECORDED,
      payload: {
        snapshot,
        demoId: currentDemoId
      }
    },
    (res) => {
      if (res && res.stepCount) {
        updateWidgetStepCount(res.stepCount);
      }
    }
  );
}

let widgetObserver: MutationObserver | null = null;

function attachCaptureListeners() {
  document.addEventListener('click', handleUserClick, true);
  window.addEventListener('popstate', handleSPAUpdate);
  window.addEventListener('hashchange', handleSPAUpdate);

  // Observer to ensure the widget isn't removed by aggressive SPA frameworks
  widgetObserver = new MutationObserver(() => {
    if (isRecordingActive && !isStudioPage() && !document.getElementById('navigate-tour-recorder-widget')) {
      floatingWidgetEl = null;
      injectFloatingWidget();
    }
  });
  if (document.body) {
    widgetObserver.observe(document.body, { childList: true });
  }
}

function detachCaptureListeners() {
  document.removeEventListener('click', handleUserClick, true);
  window.removeEventListener('popstate', handleSPAUpdate);
  window.removeEventListener('hashchange', handleSPAUpdate);
  if (widgetObserver) {
    widgetObserver.disconnect();
    widgetObserver = null;
  }
}

function handleSPAUpdate() {
  if (isRecordingActive && currentDemoId) {
    chrome.storage.local.get(['activeTourSession'], (res) => {
      if (!res.activeTourSession || res.activeTourSession.isRecording !== true) {
        stopInPageRecording();
      } else if (!isStudioPage()) {
        if (!document.getElementById('navigate-tour-recorder-widget')) {
          floatingWidgetEl = null;
          injectFloatingWidget();
        }
      }
    });
  }
}

// ==============================================================================
// Studio Web App Bridge: Allow NAVIGATE Studio to request recorded tour data
// ==============================================================================
if (IS_STUDIO_BRIDGE_HOST) {
  window.addEventListener('message', (event) => {
    // Only accept messages posted by the page itself (not iframes / other windows), same-origin.
    if (event.source !== window) return;
    if (event.origin !== window.location.origin) return;

    const data = event.data;
    if (!data || typeof data.type !== 'string') return;
    const replyOrigin = window.location.origin;

    if (data.type === STUDIO_BRIDGE_MESSAGES.REQUEST_RECORDED_TOUR) {
      const targetDemoId = data.demoId;
      if (typeof targetDemoId !== 'string' || !targetDemoId) return;
      chrome.storage.local.get(['recordedTours'], (res) => {
        const recordedTours = res.recordedTours || {};
        if (recordedTours[targetDemoId]) {
          window.postMessage({
            type: STUDIO_BRIDGE_MESSAGES.RECORDED_TOUR_RESPONSE,
            demoId: targetDemoId,
            isAppend: !!recordedTours[targetDemoId].isAppend,
            tourData: recordedTours[targetDemoId]
          }, replyOrigin);
        }
      });
    }

    if (data.type === STUDIO_BRIDGE_MESSAGES.CHECK_EXTENSION) {
      window.postMessage({
        type: STUDIO_BRIDGE_MESSAGES.EXTENSION_INSTALLED,
        version: EXTENSION_PROTOCOL_VERSION
      }, replyOrigin);
    }

    if (data.type === STUDIO_BRIDGE_MESSAGES.SYNC_DEMOS && Array.isArray(data.demos)) {
      chrome.runtime.sendMessage({
        type: EXTENSION_RUNTIME_MESSAGES.SYNC_STUDIO_DEMOS,
        demos: data.demos
      }).catch(() => {});
    }

    if (data.type === STUDIO_BRIDGE_MESSAGES.ACTIVE_DEMO && data.activeDemo) {
      chrome.runtime.sendMessage({
        type: EXTENSION_RUNTIME_MESSAGES.SYNC_ACTIVE_STUDIO_DEMO,
        activeDemo: data.activeDemo
      }).catch(() => {});
    }

    if (
      data.type === STUDIO_BRIDGE_MESSAGES.START_RECORDING ||
      data.type === STUDIO_BRIDGE_MESSAGES.LEGACY_START_RECORDING
    ) {
      chrome.runtime.sendMessage({
        type: EXTENSION_RUNTIME_MESSAGES.START_RECORDING,
        demoId: data.demoId,
        demoTitle: data.demoTitle,
        isAppend: !!data.isAppend
      }).catch(() => {});
    }
  });
}

// Listen for direct queries from popup (Studio hosts only: the response is read from page localStorage)
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === EXTENSION_RUNTIME_MESSAGES.GET_IN_PAGE_STUDIO_DEMOS) {
    if (!IS_STUDIO_BRIDGE_HOST) {
      sendResponse({ success: false });
      return true;
    }
    try {
      const cachedDemos = localStorage.getItem('navigate_studio_demos_cache');
      const cachedActive = localStorage.getItem('navigate_studio_active_demo_cache');
      const demos = cachedDemos ? JSON.parse(cachedDemos) : null;
      const activeDemo = cachedActive ? JSON.parse(cachedActive) : null;
      sendResponse({ success: true, demos, activeDemo });
    } catch (e) {
      sendResponse({ success: false });
    }
    return true;
  }
});

// Auto-check local storage on load if on studio domain
if (IS_STUDIO_BRIDGE_HOST) {
  try {
    const cachedDemos = localStorage.getItem('navigate_studio_demos_cache');
    if (cachedDemos) {
      const parsed = JSON.parse(cachedDemos);
      if (Array.isArray(parsed) && parsed.length > 0) {
        chrome.runtime.sendMessage({
          type: EXTENSION_RUNTIME_MESSAGES.SYNC_STUDIO_DEMOS,
          demos: parsed
        }).catch(() => {});
      }
    }
    const cachedActive = localStorage.getItem('navigate_studio_active_demo_cache');
    if (cachedActive) {
      const parsed = JSON.parse(cachedActive);
      if (parsed && parsed.id) {
        chrome.runtime.sendMessage({
          type: EXTENSION_RUNTIME_MESSAGES.SYNC_ACTIVE_STUDIO_DEMO,
          activeDemo: parsed
        }).catch(() => {});
      }
    }
  } catch (e) {}
}

// If current tab is NAVIGATE Studio with a recorded demo, auto-sync IndexedDB
if (
  IS_STUDIO_BRIDGE_HOST &&
  (window.location.pathname.includes('/admin/editor/') || window.location.search.includes('source=extension'))
) {
  const match = window.location.pathname.match(/\/admin\/editor\/([^/?#]+)/);
  const demoIdFromUrl = match ? match[1] : null;
  if (demoIdFromUrl) {
    chrome.storage.local.get(['recordedTours'], (res) => {
      const recordedTours = res.recordedTours || {};
      const tour = recordedTours[demoIdFromUrl];
      if (tour) {
        const req = indexedDB.open('NavigateStudioDB', 1);
        req.onupgradeneeded = (e: any) => {
          const idb = e.target.result;
          if (!idb.objectStoreNames.contains('snapshots')) idb.createObjectStore('snapshots');
          if (!idb.objectStoreNames.contains('drafts')) idb.createObjectStore('drafts');
        };
        req.onsuccess = (e: any) => {
          try {
            const idb = e.target.result;
            const tx = idb.transaction(['snapshots', 'drafts'], 'readwrite');
            const snapStore = tx.objectStore('snapshots');
            const draftStore = tx.objectStore('drafts');

            const getReq = draftStore.get(demoIdFromUrl);
            getReq.onsuccess = () => {
              const existingDraft = getReq.result;
              let finalSteps = tour.steps || [];
              if (existingDraft && existingDraft.steps && Array.isArray(existingDraft.steps)) {
                const existingIds = new Set(existingDraft.steps.map((s: any) => s.id));
                const newUniqueSteps = (tour.steps || []).filter((s: any) => !existingIds.has(s.id));
                finalSteps = [...existingDraft.steps, ...newUniqueSteps];
              }

              const finalDemo = {
                ...tour.demo,
                stepOrder: finalSteps.map((s: any) => s.id),
                totalSteps: finalSteps.length
              };

              draftStore.put({ demo: finalDemo, steps: finalSteps }, demoIdFromUrl);
              for (const [key, snap] of Object.entries(tour.snapshots || {})) {
                snapStore.put(snap, key);
              }

              tx.oncomplete = () => {
                window.postMessage({
                  type: STUDIO_BRIDGE_MESSAGES.RECORDED_TOUR_RESPONSE,
                  demoId: demoIdFromUrl,
                  isAppend: !!tour.isAppend,
                  tourData: { demo: finalDemo, steps: finalSteps, snapshots: tour.snapshots }
                }, window.location.origin);
                window.dispatchEvent(new CustomEvent('navigate-tour-ready', { detail: { demoId: demoIdFromUrl } }));
              };
            };
          } catch (err) {
            console.warn('Auto-sync IndexedDB note:', err);
          }
        };
      }
    });
  }
}
