'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const CHANNELS = Object.freeze({
  hostStart: 'hookmic:native-host:start',
  hostStop: 'hookmic:native-host:stop',
  hostStatus: 'hookmic:native-host:status',
  hostStatusChanged: 'hookmic:native-host:status-changed',
  microphonePermissionStatus: 'hookmic:microphone:permission-status',
  windowMinimize: 'hookmic:window:minimize',
  windowClose: 'hookmic:window:close',
  windowOpenMicrophoneSettings: 'hookmic:window:open-microphone-settings',
  windowPanelHotkeys: 'hookmic:window:panel-hotkeys'
});
const HOST_STATUSES = new Set(['starting', 'running', 'stopping', 'stopped', 'error']);
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const PANEL_HOTKEY_KEYS = /^(?:[A-Z0-9]|F(?:[1-9]|1[0-2])|Space|Tab|Escape|Enter|Backspace|Delete|Insert|Home|End|PageUp|PageDown|ArrowUp|ArrowDown|ArrowLeft|ArrowRight)$/;
const PANEL_HOTKEY_MODIFIERS = new Set(['Ctrl', 'Alt', 'Shift']);

function validatePanelHotkeys(value) {
  if (!Array.isArray(value) || value.length > 8) {
    throw new TypeError('Panel hotkeys must be an array of at most 8 accelerators.');
  }
  const unique = new Set();
  for (const accelerator of value) {
    if (typeof accelerator !== 'string' || accelerator.length > 64) {
      throw new TypeError('Panel hotkeys must contain valid accelerator strings.');
    }
    const parts = accelerator.split('+');
    const key = parts.pop();
    const modifiers = parts;
    if (!modifiers.length ||
        modifiers.some(modifier => !PANEL_HOTKEY_MODIFIERS.has(modifier)) ||
        new Set(modifiers).size !== modifiers.length ||
        !PANEL_HOTKEY_KEYS.test(key)) {
      throw new TypeError(`Unsupported panel hotkey: ${accelerator}`);
    }
    unique.add(accelerator);
  }
  return [...unique];
}

function validateStatus(value) {
  if (!value || !HOST_STATUSES.has(value.status) || typeof value.detail !== 'string') {
    throw new Error('Received an invalid Native Host status.');
  }
  return Object.freeze({
    status: value.status,
    detail: value.detail.slice(0, 1000),
    running: value.status === 'running'
  });
}

const api = Object.freeze({
  nativeHost: Object.freeze({
    async start() {
      const result = await ipcRenderer.invoke(CHANNELS.hostStart);
      const status = validateStatus(result);
      if (status.status !== 'running' || !TOKEN_PATTERN.test(result.pairingToken || '')) {
        throw new Error('Native Host did not return a valid pairing token.');
      }
      return Object.freeze({ ...status, pairingToken: result.pairingToken });
    },
    async stop() {
      return validateStatus(await ipcRenderer.invoke(CHANNELS.hostStop));
    },
    async status() {
      return validateStatus(await ipcRenderer.invoke(CHANNELS.hostStatus));
    },
    onStatus(callback) {
      if (typeof callback !== 'function') {
        throw new TypeError('Native Host status listener must be a function.');
      }
      const listener = (_event, value) => {
        try {
          callback(validateStatus(value));
        } catch (error) {
          console.error('[Preload] Invalid Native Host status event:', error.message);
        }
      };
      ipcRenderer.on(CHANNELS.hostStatusChanged, listener);
      return () => ipcRenderer.removeListener(CHANNELS.hostStatusChanged, listener);
    }
  }),
  window: Object.freeze({
    minimize: () => ipcRenderer.invoke(CHANNELS.windowMinimize),
    close: () => ipcRenderer.invoke(CHANNELS.windowClose),
    async getMicrophonePermission() {
      const status = await ipcRenderer.invoke(CHANNELS.microphonePermissionStatus);
      if (!['prompt', 'granted', 'denied'].includes(status)) {
        throw new Error('Main Process returned an invalid microphone permission status.');
      }
      return status;
    },
    async openMicrophoneSettings() {
      const opened = await ipcRenderer.invoke(CHANNELS.windowOpenMicrophoneSettings);
      if (opened !== true) throw new Error('Windows Microphone Settings could not be opened.');
      return true;
    },
    async setPanelHotkeys(accelerators) {
      const requested = validatePanelHotkeys(accelerators);
      const result = await ipcRenderer.invoke(CHANNELS.windowPanelHotkeys, requested);
      if (!Array.isArray(result) ||
          result.length !== requested.length ||
          result.some((accelerator, index) => accelerator !== requested[index])) {
        throw new Error('Main Process returned an invalid panel hotkey status.');
      }
      return Object.freeze([...result]);
    }
  })
});

contextBridge.exposeInMainWorld('hookMicDesktop', api);
console.info('[HOOK MIC PRO] Preload bridge initialized');
