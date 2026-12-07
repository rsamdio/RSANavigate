/**
 * Shared message type constants for the NAVIGATE Studio <-> Chrome extension bridge.
 *
 * Two transport layers exist:
 *  1. `window.postMessage` between Studio page code and the extension content script.
 *  2. `chrome.runtime` messages between popup / content script / service worker.
 */

/** Studio page -> extension content script, and content script -> Studio page (window.postMessage). */
export const STUDIO_BRIDGE_MESSAGES = {
  /** Studio asks whether the extension is installed. */
  CHECK_EXTENSION: 'NAVIGATE_STUDIO_CHECK_EXTENSION',
  /** Extension answers a CHECK_EXTENSION ping. */
  EXTENSION_INSTALLED: 'NAVIGATE_EXTENSION_INSTALLED',
  /** Studio requests recorded tour data for a demoId. */
  REQUEST_RECORDED_TOUR: 'NAVIGATE_STUDIO_REQUEST_RECORDED_TOUR',
  /** Extension delivers recorded tour data to Studio. */
  RECORDED_TOUR_RESPONSE: 'NAVIGATE_STUDIO_RECORDED_TOUR_RESPONSE',
  /** Studio shares its demo summary list with the extension. */
  SYNC_DEMOS: 'NAVIGATE_STUDIO_SYNC_DEMOS',
  /** Studio shares the currently open demo summary with the extension. */
  ACTIVE_DEMO: 'NAVIGATE_STUDIO_ACTIVE_DEMO',
  /** Studio asks the extension to start recording. */
  START_RECORDING: 'NAVIGATE_START_RECORDING',
  /** Legacy alias for START_RECORDING still accepted from Studio hosts. */
  LEGACY_START_RECORDING: 'START_RECORDING'
} as const;

export type StudioBridgeMessageType =
  (typeof STUDIO_BRIDGE_MESSAGES)[keyof typeof STUDIO_BRIDGE_MESSAGES];

/** chrome.runtime / chrome.tabs messages (popup, content script, service worker). */
export const EXTENSION_RUNTIME_MESSAGES = {
  GET_RECORDING_STATE: 'GET_RECORDING_STATE',
  START_RECORDING: 'START_RECORDING',
  STOP_RECORDING: 'STOP_RECORDING',
  STEP_RECORDED: 'STEP_RECORDED',
  RECORDING_STATUS_CHANGED: 'RECORDING_STATUS_CHANGED',
  SYNC_STUDIO_DEMOS: 'SYNC_STUDIO_DEMOS',
  SYNC_ACTIVE_STUDIO_DEMO: 'SYNC_ACTIVE_STUDIO_DEMO',
  CLEAR_GHOST_RECORDINGS: 'CLEAR_GHOST_RECORDINGS',
  LIST_RECORDED_DEMOS: 'LIST_RECORDED_DEMOS',
  GET_IN_PAGE_STUDIO_DEMOS: 'GET_IN_PAGE_STUDIO_DEMOS',
  /** onMessageExternal (externally_connectable) */
  GET_RECORDED_DEMO: 'GET_RECORDED_DEMO'
} as const;

export type ExtensionRuntimeMessageType =
  (typeof EXTENSION_RUNTIME_MESSAGES)[keyof typeof EXTENSION_RUNTIME_MESSAGES];

/** Extension protocol version reported to Studio. */
export const EXTENSION_PROTOCOL_VERSION = '1.0.0';

/** Minimum age (ms) before a recorded tour is eligible for pruning. */
export const RECORDED_TOUR_PRUNE_GRACE_MS = 15 * 60 * 1000;
