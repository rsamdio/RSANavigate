import {
  DOMSnapshot,
  DemoDocument,
  StepDocument,
  APP_PRODUCTION_URL,
  STUDIO_BRIDGE_MESSAGES,
  EXTENSION_RUNTIME_MESSAGES,
  RECORDED_TOUR_PRUNE_GRACE_MS
} from '@serverless-tour/common';

interface RecordingSession {
  isRecording: boolean;
  demoId: string | null;
  demoTitle: string;
  stepCount: number;
  initialStepOffset?: number;
  isAppend?: boolean;
  steps: StepDocument[];
  snapshots: Record<string, DOMSnapshot>;
}

let session: RecordingSession = {
  isRecording: false,
  demoId: null,
  demoTitle: 'New Walkthrough',
  stepCount: 0,
  initialStepOffset: 0,
  isAppend: false,
  steps: [],
  snapshots: {}
};

/**
 * Timestamp (ms) of the last known write to a recorded tour; 0 if unknown.
 */
function getTourTimestamp(tour: any): number {
  return Math.max(
    Number(tour?.savedAt) || 0,
    Number(tour?.demo?.updatedAt) || 0,
    Number(tour?.demo?.createdAt) || 0
  );
}

/**
 * Conservative pruning of recordedTours. Only called when Studio SYNC provides an explicit,
 * non-empty allowlist of demo IDs. A tour is pruned only if ALL hold:
 *  - not in the allowlist
 *  - not the active recording session
 *  - has a known timestamp older than the grace window (15 min)
 *  - if it is a `demo_rec_` recording, it is also a confirmed ghost (zero steps)
 */
function pruneRecordedTours(
  recordedTours: Record<string, any>,
  allowlist: Set<string>,
  activeDemoIds: Set<string>,
  now: number = Date.now()
): Record<string, any> {
  const pruned: Record<string, any> = {};
  for (const [id, tour] of Object.entries(recordedTours)) {
    const keep = (): boolean => {
      if (allowlist.has(id)) return true;
      if (activeDemoIds.has(id)) return true;
      const ts = getTourTimestamp(tour);
      if (!ts || now - ts < RECORDED_TOUR_PRUNE_GRACE_MS) return true;
      if (id.startsWith('demo_rec_')) {
        const isConfirmedGhost = !Array.isArray(tour?.steps) || tour.steps.length === 0;
        if (!isConfirmedGhost) return true;
      }
      return false;
    };
    if (keep()) pruned[id] = tour;
  }
  return pruned;
}

// Startup: Restore active session (recorded tours are never pruned on startup)
chrome.storage.local.get(['activeTourSession'], (res) => {
  if (res.activeTourSession && res.activeTourSession.isRecording) {
    session = {
      ...session,
      ...res.activeTourSession,
      steps: res.activeTourSession.steps || [],
      snapshots: res.activeTourSession.snapshots || {}
    };
  } else {
    session = {
      isRecording: false,
      demoId: null,
      demoTitle: 'New Walkthrough',
      stepCount: 0,
      initialStepOffset: 0,
      isAppend: false,
      steps: [],
      snapshots: {}
    };
    chrome.storage.local.set({ activeTourSession: null });
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === EXTENSION_RUNTIME_MESSAGES.GET_RECORDING_STATE) {
    chrome.storage.local.get(['activeTourSession'], (res) => {
      sendResponse({ session: res.activeTourSession || session });
    });
    return true;
  }

  if (message.type === EXTENSION_RUNTIME_MESSAGES.SYNC_STUDIO_DEMOS) {
    const demos = Array.isArray(message.demos) ? message.demos : [];
    const validDemoIds = new Set<string>(
      demos.map((d: any) => d?.id).filter((id: unknown): id is string => typeof id === 'string' && id.length > 0)
    );

    chrome.storage.local.get(['recordedTours', 'activeTourSession'], (res) => {
      const recordedTours = res.recordedTours || {};
      const activeDemoIds = new Set<string>();
      if (res.activeTourSession?.demoId) activeDemoIds.add(res.activeTourSession.demoId);
      if (session.isRecording && session.demoId) activeDemoIds.add(session.demoId);

      // Only prune when Studio supplied an explicit, non-empty allowlist.
      const nextTours = validDemoIds.size > 0
        ? pruneRecordedTours(recordedTours, validDemoIds, activeDemoIds)
        : recordedTours;

      chrome.storage.local.set({
        studioDemos: demos,
        recordedTours: nextTours
      });
      sendResponse({ success: true, count: demos.length });
    });
    return true;
  }

  if (message.type === EXTENSION_RUNTIME_MESSAGES.CLEAR_GHOST_RECORDINGS) {
    chrome.storage.local.get(['studioDemos', 'recordedTours', 'activeTourSession'], (res) => {
      const studioDemos = Array.isArray(res.studioDemos) ? res.studioDemos : [];
      const cleanStudioDemos = studioDemos.filter(
        (t: any) =>
          t.title &&
          !t.title.startsWith('New Web Recording') &&
          !t.title.startsWith('New Walkthrough')
      );
      // Only drop confirmed ghosts (no steps), never active or recently saved tours.
      const activeDemoId = res.activeTourSession?.demoId || (session.isRecording ? session.demoId : null);
      const now = Date.now();
      const cleanTours: Record<string, any> = {};
      for (const [id, tour] of Object.entries<any>(res.recordedTours || {})) {
        const ts = getTourTimestamp(tour);
        const hasSteps = Array.isArray(tour?.steps) && tour.steps.length > 0;
        const isProtected = id === activeDemoId || hasSteps || !ts || now - ts < RECORDED_TOUR_PRUNE_GRACE_MS;
        if (isProtected) cleanTours[id] = tour;
      }
      chrome.storage.local.set({
        recordedTours: cleanTours,
        studioDemos: cleanStudioDemos
      });
      sendResponse({ success: true, count: cleanStudioDemos.length });
    });
    return true;
  }

  if (message.type === EXTENSION_RUNTIME_MESSAGES.SYNC_ACTIVE_STUDIO_DEMO) {
    if (message.activeDemo) {
      chrome.storage.local.set({ activeStudioDemo: message.activeDemo });
    }
    sendResponse({ success: true });
    return true;
  }

  if (message.type === EXTENSION_RUNTIME_MESSAGES.LIST_RECORDED_DEMOS) {
    chrome.storage.local.get(['studioDemos', 'recordedTours', 'activeStudioDemo'], (res) => {
      const studioDemos = Array.isArray(res.studioDemos) ? res.studioDemos : [];
      const recordedTours = res.recordedTours || {};
      const activeStudioDemo = res.activeStudioDemo || null;

      let tours: any[] = [];
      if (studioDemos.length > 0) {
        // Authoritative source: Dashboard & Live Studio Demos
        tours = studioDemos.filter(
          (t: any) =>
            t.title &&
            !t.title.startsWith('New Web Recording') &&
            !t.title.startsWith('New Walkthrough')
        );
      } else {
        // Filter out dummy/ghost recordings from legacy test runs
        tours = Object.entries(recordedTours)
          .filter(([_, data]: [string, any]) => {
            const title = data?.demo?.title || '';
            return title && !title.startsWith('New Web Recording') && !title.startsWith('New Walkthrough');
          })
          .map(([id, data]: [string, any]) => ({
            id,
            title: data?.demo?.title || 'Walkthrough',
            stepCount: data?.steps?.length || 0,
            isPublished: false,
            updatedAt: data?.demo?.updatedAt || Date.now()
          }));
      }

      sendResponse({
        success: true,
        tours,
        activeDemoId: activeStudioDemo?.id || (tours.length > 0 ? tours[0].id : null)
      });
    });
    return true;
  }

  if (message.type === EXTENSION_RUNTIME_MESSAGES.START_RECORDING) {
    const demoId = message.demoId || `demo_rec_${Date.now().toString(36)}`;
    const title = message.demoTitle || 'My Rotary Walkthrough';
    const isAppend = message.isAppend || false;

    chrome.storage.local.get(['recordedTours', 'studioDemos'], (res) => {
      const recordedTours = res.recordedTours || {};
      const studioDemos = res.studioDemos || [];
      const existingRecorded = isAppend && demoId ? recordedTours[demoId] : null;
      const matchedStudioDemo = isAppend && demoId ? studioDemos.find((d: any) => d.id === demoId) : null;

      const existingSteps = existingRecorded?.steps || [];
      const initialStepCount = existingSteps.length > 0
        ? existingSteps.length
        : (matchedStudioDemo?.stepCount || 0);

      session = {
        isRecording: true,
        demoId,
        demoTitle: existingRecorded?.demo?.title || matchedStudioDemo?.title || title,
        stepCount: initialStepCount,
        initialStepOffset: initialStepCount,
        isAppend,
        steps: [...existingSteps],
        snapshots: existingRecorded?.snapshots ? { ...existingRecorded.snapshots } : {}
      };

      chrome.storage.local.set({ activeTourSession: session });

      // Notify all tabs, and actively inject content script into the current active tab if not already present
      chrome.tabs.query({ active: true, currentWindow: true }, (activeTabs) => {
        const activeTab = activeTabs && activeTabs[0];
        if (activeTab && activeTab.id && activeTab.url && !activeTab.url.startsWith('chrome://') && !activeTab.url.startsWith('chrome-extension://')) {
          chrome.tabs.sendMessage(activeTab.id, { type: EXTENSION_RUNTIME_MESSAGES.RECORDING_STATUS_CHANGED, session }).catch(() => {
            // Content script was not initialized on this tab; inject it dynamically
            if (activeTab.id) {
              chrome.scripting.executeScript({
                target: { tabId: activeTab.id },
                files: ['contentScript.js']
              }).then(() => {
                if (activeTab.id) {
                  chrome.tabs.sendMessage(activeTab.id, { type: EXTENSION_RUNTIME_MESSAGES.RECORDING_STATUS_CHANGED, session }).catch(() => {});
                }
              }).catch(() => {});
            }
          });
        }
      });

      // Broadcast to any other open tabs
      chrome.tabs.query({}, (tabs) => {
        tabs.forEach((tab) => {
          if (tab.id && tab.url && !tab.url.startsWith('chrome://') && !tab.url.startsWith('chrome-extension://')) {
            chrome.tabs.sendMessage(tab.id, { type: EXTENSION_RUNTIME_MESSAGES.RECORDING_STATUS_CHANGED, session }).catch(() => {});
          }
        });
      });

      sendResponse({ success: true, session });
    });
    return true;
  }

  if (message.type === EXTENSION_RUNTIME_MESSAGES.STEP_RECORDED) {
    const { snapshot } = message.payload as { snapshot: DOMSnapshot };
    if (!snapshot) {
      sendResponse({ success: false });
      return true;
    }

    chrome.storage.local.get(['activeTourSession'], (res) => {
      const currentSession = res.activeTourSession || session;
      if (!currentSession || !currentSession.isRecording || !currentSession.demoId) {
        sendResponse({ success: false });
        return;
      }

      const stepIndex = (currentSession.steps?.length || 0) + 1;
      const displayStepNumber = (currentSession.initialStepOffset || 0) + (currentSession.isAppend && currentSession.steps?.length === 0 ? 1 : stepIndex);
      const stepId = `step_${currentSession.demoId}_${Date.now()}_${stepIndex}`;
      const snapshotUrl = `snap_${currentSession.demoId}_${Date.now()}_${stepIndex}`;

      let stepTitle = `Step ${displayStepNumber}`;
      let stepDesc = 'Click on this element to proceed.';
      if (snapshot.clickedElement) {
        const textSnippet = (snapshot.clickedElement.text || '').trim();
        const tag = snapshot.clickedElement.tagName.toLowerCase();
        if (textSnippet && textSnippet.length < 50) {
          stepTitle = `Click "${textSnippet}"`;
        } else if (tag === 'input') {
          stepTitle = 'Enter Input Value';
          stepDesc = 'Click on the input field and fill in details.';
        } else if (tag === 'button' || tag === 'a') {
          stepTitle = `Select ${tag.toUpperCase()} Option`;
        }
      }

      const newStep: StepDocument = {
        id: stepId,
        stepNumber: displayStepNumber,
        title: stepTitle,
        description: stepDesc,
        targetSelector: snapshot.clickedElement?.selector || snapshot.clickedElement?.tagName || 'body',
        targetCoordinates: snapshot.clickedElement?.rect || {
          x: snapshot.clickCoordinates?.x || 100,
          y: snapshot.clickCoordinates?.y || 100,
          width: 200,
          height: 60
        },
        placement: 'bottom',
        triggerType: 'click',
        stepType: 'tooltip',
        showBeacon: true,
        buttonText: 'Next Step',
        showBackButton: displayStepNumber > 1,
        snapshotUrl: snapshotUrl,
        createdAt: Date.now()
      };

      if (!currentSession.steps) currentSession.steps = [];
      if (!currentSession.snapshots) currentSession.snapshots = {};

      currentSession.steps.push(newStep);
      currentSession.snapshots[snapshotUrl] = snapshot;
      currentSession.stepCount = displayStepNumber;
      session = currentSession;

      chrome.storage.local.set({ activeTourSession: currentSession });

      // Notify tabs
      chrome.tabs.query({}, (tabs) => {
        tabs.forEach((tab) => {
          if (tab.id) {
            chrome.tabs.sendMessage(tab.id, { type: EXTENSION_RUNTIME_MESSAGES.RECORDING_STATUS_CHANGED, session: currentSession }).catch(() => {});
          }
        });
      });

      sendResponse({ success: true, stepCount: displayStepNumber });
    });
    return true;
  }

  if (message.type === EXTENSION_RUNTIME_MESSAGES.STOP_RECORDING) {
    chrome.storage.local.get(['activeTourSession', 'recordedTours'], (res) => {
      const activeSession = res.activeTourSession || session;
      const recordedTours = res.recordedTours || {};
      let stopArgs: {
        demoId: string;
        demo: DemoDocument;
        steps: StepDocument[];
        snapshots: Record<string, DOMSnapshot>;
        isAppend: boolean;
      } | null = null;

      if (activeSession && activeSession.demoId && activeSession.steps?.length > 0) {
        const isAppend = !!activeSession.isAppend;
        const existingTour = recordedTours[activeSession.demoId];
        
        let mergedSteps = activeSession.steps;
        let mergedSnapshots = activeSession.snapshots || {};

        if (isAppend && existingTour?.steps) {
          const existingIds = new Set(existingTour.steps.map((s: any) => s.id));
          const newSteps = activeSession.steps.filter((s: any) => !existingIds.has(s.id));
          mergedSteps = [...existingTour.steps, ...newSteps];
          mergedSnapshots = { ...(existingTour.snapshots || {}), ...activeSession.snapshots };
        }

        const finishedDemo: DemoDocument = {
          id: activeSession.demoId,
          title: activeSession.demoTitle,
          description: `Captured walkthrough containing ${mergedSteps.length} interactive steps.`,
          authorId: 'local_creator',
          authorEmail: 'creator@demo-platform.local',
          createdAt: existingTour?.demo?.createdAt || Date.now(),
          updatedAt: Date.now(),
          stepOrder: mergedSteps.map((s: any) => s.id),
          isPublished: existingTour?.demo?.isPublished || false,
          tags: existingTour?.demo?.tags || []
        };

        recordedTours[activeSession.demoId] = {
          demo: finishedDemo,
          steps: mergedSteps,
          snapshots: mergedSnapshots,
          isAppend,
          savedAt: Date.now()
        };

        stopArgs = {
          demoId: activeSession.demoId,
          demo: finishedDemo,
          steps: activeSession.steps,
          snapshots: activeSession.snapshots,
          isAppend
        };
      }

      // Reset in-memory session and explicitly clear activeTourSession in storage
      session = {
        isRecording: false,
        demoId: null,
        demoTitle: 'New Walkthrough',
        stepCount: 0,
        initialStepOffset: 0,
        isAppend: false,
        steps: [],
        snapshots: {}
      };
      const finalSession = session;

      // Persist first so the Studio tab's content script can read the recorded tour immediately.
      chrome.storage.local.set({ recordedTours, activeTourSession: null }, () => {
        // Notify all tabs that recording has completely stopped
        chrome.tabs.query({}, (tabs) => {
          tabs.forEach((tab) => {
            if (tab.id) {
              chrome.tabs.sendMessage(tab.id, { type: EXTENSION_RUNTIME_MESSAGES.RECORDING_STATUS_CHANGED, session: finalSession }).catch(() => {});
            }
          });
        });

        if (!stopArgs) {
          sendResponse({ success: true, session: finalSession, openedStudio: false });
          return;
        }

        // Open Studio and report the tab id so the popup does not open a second one.
        openStudioWithRecordedData(
          stopArgs.demoId,
          stopArgs.demo,
          stopArgs.steps,
          stopArgs.snapshots,
          stopArgs.isAppend
        ).then((studioTabId) => {
          sendResponse({
            success: true,
            session: finalSession,
            openedStudio: studioTabId !== null,
            studioTabId
          });
        });
      });
    });
    return true;
  }
});

// Support direct query from the Studio Web App via externally_connectable
chrome.runtime.onMessageExternal?.addListener((message, sender, sendResponse) => {
  if (message.type === EXTENSION_RUNTIME_MESSAGES.GET_RECORDED_DEMO) {
    const requestedId = message.demoId;
    chrome.storage.local.get(['recordedTours'], (res) => {
      const recordedTours = res.recordedTours || {};
      if (requestedId && recordedTours[requestedId]) {
        sendResponse({ success: true, tourData: recordedTours[requestedId] });
      } else if (!requestedId && session.demoId && recordedTours[session.demoId]) {
        sendResponse({ success: true, tourData: recordedTours[session.demoId] });
      } else {
        sendResponse({ success: false, error: 'Tour not found in extension storage.' });
      }
    });
    return true; // Async sendResponse
  }

  if (message.type === EXTENSION_RUNTIME_MESSAGES.LIST_RECORDED_DEMOS) {
    chrome.storage.local.get(['recordedTours'], (res) => {
      const recordedTours = res.recordedTours || {};
      sendResponse({ success: true, tours: Object.keys(recordedTours) });
    });
    return true;
  }
});

// Helper: Open Studio and inject recorded tour into high-capacity IndexedDB
function openStudioWithRecordedData(
  demoId: string,
  demo: DemoDocument,
  steps: StepDocument[],
  snapshots: Record<string, DOMSnapshot>,
  isAppend: boolean = false
): Promise<number | null> {
  return new Promise<number | null>((resolveTabId) => {
  chrome.tabs.query({
    url: [
      '*://localhost:*/admin*',
      '*://127.0.0.1:*/admin*',
      '*://navigate.rsamdio.org/admin*',
      '*://*.rsamdio.org/admin*'
    ]
  }, (tabs) => {
    let baseUrl = (import.meta.env.VITE_STUDIO_URL as string) || APP_PRODUCTION_URL;
    // Only reuse a real Studio /admin tab — never a public player or unrelated localhost page
    const activeStudioTab = tabs.find((t) => {
      if (!t.url) return false;
      try {
        const u = new URL(t.url);
        return u.pathname.startsWith('/admin');
      } catch {
        return false;
      }
    });
    if (activeStudioTab && activeStudioTab.url) {
      try {
        const u = new URL(activeStudioTab.url);
        baseUrl = u.origin;
      } catch {}
    }
    const targetUrl = `${baseUrl}/admin/editor/${demoId}?source=extension`;

    chrome.tabs.create({ url: targetUrl }, (tab) => {
      if (!tab || !tab.id) {
        resolveTabId(null);
        return;
      }
      resolveTabId(tab.id);

      const listener = (tabId: number, info: chrome.tabs.TabChangeInfo) => {
        if (tabId === tab.id && info.status === 'complete') {
          chrome.tabs.onUpdated.removeListener(listener);

          chrome.scripting.executeScript({
            target: { tabId: tab.id },
            func: (dId: string, dDoc: any, sList: any, sMap: any, appendMode: boolean, responseType: string) => {
            // 1. Merge into localStorage without wiping existing steps
            try {
              const DEMOS_KEY = 'serverless_tour_demos_db';
              const STEPS_KEY = 'serverless_tour_steps_db';
              const demos: Record<string, any> = JSON.parse(localStorage.getItem(DEMOS_KEY) || '{}');
              const stepsObj: Record<string, any> = JSON.parse(localStorage.getItem(STEPS_KEY) || '{}');

              let finalSteps = sList;
              if (appendMode && stepsObj[dId] && Array.isArray(stepsObj[dId]) && stepsObj[dId].length > 0) {
                const isJustPlaceholder = stepsObj[dId].length === 1 && (stepsObj[dId][0]?.targetSelector === '#starter-canvas-target' || stepsObj[dId][0]?.title === 'Welcome to the Interactive Guide');
                if (!isJustPlaceholder) {
                  const existingIds = new Set(stepsObj[dId].map((s: any) => s.id));
                  const newUnique = sList.filter((s: any) => !existingIds.has(s.id));
                  finalSteps = [...stepsObj[dId], ...newUnique].map((s: any, idx: number) => ({ ...s, stepNumber: idx + 1 }));
                }
              }

              const existingDemo = demos[dId];
              const existingAuthor = existingDemo?.authorId;
              const canClaim =
                !existingAuthor ||
                existingAuthor === 'local_creator' ||
                existingAuthor === 'creator';
              const finalDemo = {
                ...(existingDemo || dDoc),
                id: dId,
                title: existingDemo?.title || dDoc?.title || 'Interactive Walkthrough',
                description: existingDemo?.description || dDoc?.description,
                // Preserve real ownership; only claim placeholder authors
                authorId: canClaim
                  ? existingAuthor || dDoc?.authorId || 'local_creator'
                  : existingAuthor,
                authorEmail: canClaim
                  ? existingDemo?.authorEmail || dDoc?.authorEmail || ''
                  : existingDemo?.authorEmail || '',
                stepOrder: finalSteps.map((s: any) => s.id),
                updatedAt: Date.now()
              };

              demos[dId] = finalDemo;
              stepsObj[dId] = finalSteps;

              localStorage.setItem(DEMOS_KEY, JSON.stringify(demos));
              localStorage.setItem(STEPS_KEY, JSON.stringify(stepsObj));
            } catch (e) {
              console.warn('localStorage sync note:', e);
            }

            // 2. Merge into IndexedDB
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

                const getReq = draftStore.get(dId);
                getReq.onsuccess = () => {
                  const existingDraft = getReq.result;
                  let finalSteps = sList;
                  if (appendMode && existingDraft && existingDraft.steps && Array.isArray(existingDraft.steps)) {
                    const isJustPlaceholder = existingDraft.steps.length === 1 && (existingDraft.steps[0]?.targetSelector === '#starter-canvas-target' || existingDraft.steps[0]?.title === 'Welcome to the Interactive Guide');
                    if (!isJustPlaceholder) {
                      const existingIds = new Set(existingDraft.steps.map((s: any) => s.id));
                      const newUniqueSteps = sList.filter((s: any) => !existingIds.has(s.id));
                      finalSteps = [...existingDraft.steps, ...newUniqueSteps].map((s: any, idx: number) => ({ ...s, stepNumber: idx + 1 }));
                    }
                  }

                  const finalDemo = {
                    ...(existingDraft?.demo || dDoc),
                    id: dId,
                    stepOrder: finalSteps.map((s: any) => s.id),
                    totalSteps: finalSteps.length
                  };

                  draftStore.put({ demo: finalDemo, steps: finalSteps }, dId);
                  for (const [key, snap] of Object.entries(sMap)) {
                    snapStore.put(snap, key);
                  }

                  tx.oncomplete = () => {
                    window.postMessage({
                      type: responseType,
                      demoId: dId,
                      isAppend: appendMode,
                      tourData: { demo: finalDemo, steps: sList, snapshots: sMap }
                    }, window.location.origin);
                    window.dispatchEvent(new CustomEvent('navigate-tour-ready', { detail: { demoId: dId } }));
                  };
                };
              } catch (err) {
                console.warn('IndexedDB injection note:', err);
              }
            };
          },
          args: [demoId, demo, steps, snapshots, isAppend, STUDIO_BRIDGE_MESSAGES.RECORDED_TOUR_RESPONSE]
        }).catch((err) => console.warn('Script injection notice:', err));
      }
    };

    chrome.tabs.onUpdated.addListener(listener);
    });
  });
  });
}
