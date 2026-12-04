'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { runInNewContext } = require('node:vm');

const SOURCE = readFileSync(path.join(__dirname, '../preload.js'), 'utf8');

function loadPreload(responses = {}) {
  const exposed = {};
  const calls = [];
  const listeners = new Map();
  const ipcRenderer = {
    invoke: async (channel, ...args) => {
      calls.push({ channel, args });
      if (responses[channel] instanceof Error) throw responses[channel];
      return responses[channel] ?? { status: 'stopped', detail: 'Stopped', running: false };
    },
    on: (channel, listener) => listeners.set(channel, listener),
    removeListener: (channel, listener) => {
      if (listeners.get(channel) === listener) listeners.delete(channel);
    }
  };
  const electron = {
    contextBridge: { exposeInMainWorld: (name, value) => { exposed[name] = value; } },
    ipcRenderer
  };
  runInNewContext(SOURCE, {
    require: name => {
      if (name !== 'electron') throw new Error(`Unexpected preload import: ${name}`);
      return electron;
    },
    module: { exports: {} },
    exports: {},
    console: { error() {}, info() {} },
    Object,
    Set,
    Error,
    TypeError
  });
  return { api: exposed.hookMicDesktop, calls, listeners };
}

test('preload exposes only allowlisted methods and validates host responses', async () => {
  const token = 'B'.repeat(43);
  const { api, calls } = loadPreload({
    'hookmic:native-host:start': {
      status: 'running',
      detail: 'Host ready',
      running: true,
      pairingToken: token
    },
    'hookmic:native-host:stop': {
      status: 'stopped',
      detail: 'Host stopped',
      running: false
    },
    'hookmic:microphone:permission-status': 'granted',
    'hookmic:window:open-microphone-settings': true,
    'hookmic:window:panel-hotkeys': ['Ctrl+Alt+P']
  });

  assert.deepEqual(Object.keys(api).sort(), ['nativeHost', 'window']);
  assert.deepEqual(Object.keys(api.nativeHost).sort(), ['onStatus', 'start', 'status', 'stop']);
  assert.deepEqual(Object.keys(api.window).sort(), [
    'close',
    'getMicrophonePermission',
    'minimize',
    'openMicrophoneSettings',
    'setPanelHotkeys'
  ]);
  assert.equal((await api.nativeHost.start()).pairingToken, token);
  assert.equal((await api.nativeHost.stop()).status, 'stopped');
  await api.window.minimize();
  assert.equal(await api.window.getMicrophonePermission(), 'granted');
  assert.equal(await api.window.openMicrophoneSettings(), true);
  assert.deepEqual(
    Array.from(await api.window.setPanelHotkeys(['Ctrl+Alt+P'])),
    ['Ctrl+Alt+P']
  );
  assert.deepEqual(calls.map(call => call.channel), [
    'hookmic:native-host:start',
    'hookmic:native-host:stop',
    'hookmic:window:minimize',
    'hookmic:microphone:permission-status',
    'hookmic:window:open-microphone-settings',
    'hookmic:window:panel-hotkeys'
  ]);
});

test('preload rejects an unsuccessful Windows Microphone Settings request', async () => {
  const { api, calls } = loadPreload({
    'hookmic:window:open-microphone-settings': false
  });
  await assert.rejects(api.window.openMicrophoneSettings(), /could not be opened/);
  assert.equal(calls.length, 1);
});

test('preload rejects invalid microphone permission states from Main Process', async () => {
  const { api } = loadPreload({
    'hookmic:microphone:permission-status': 'allowed-without-consent'
  });
  await assert.rejects(api.window.getMicrophonePermission(), /invalid microphone permission status/);
});

test('preload rejects bad tokens and offers removable, validated status listeners', async () => {
  const { api, listeners, calls } = loadPreload({
    'hookmic:native-host:start': {
      status: 'running',
      detail: 'Host ready',
      pairingToken: 'invalid'
    }
  });
  await assert.rejects(api.nativeHost.start(), /valid pairing token/);
  assert.throws(() => api.nativeHost.onStatus('not a function'), /must be a function/);

  let received;
  const unsubscribe = api.nativeHost.onStatus(status => { received = status; });
  const listener = listeners.get('hookmic:native-host:status-changed');
  listener({}, { status: 'running', detail: 'Host ready', running: true });
  assert.equal(received.status, 'running');
  unsubscribe();
  assert.equal(listeners.size, 0);
  assert.equal(calls.length, 1);
});

test('preload validates panel accelerators and Main Process acknowledgements', async () => {
  const { api, calls } = loadPreload({
    'hookmic:window:panel-hotkeys': ['Ctrl+Alt+P']
  });
  await assert.rejects(api.window.setPanelHotkeys(['P']), /Unsupported panel hotkey/);
  await assert.rejects(api.window.setPanelHotkeys(['Ctrl+Ctrl+P']), /Unsupported panel hotkey/);
  assert.equal(calls.length, 0);
  assert.deepEqual(
    Array.from(await api.window.setPanelHotkeys(['Ctrl+Alt+P'])),
    ['Ctrl+Alt+P']
  );

  const invalid = loadPreload({ 'hookmic:window:panel-hotkeys': [] });
  await assert.rejects(
    invalid.api.window.setPanelHotkeys(['Ctrl+Alt+P']),
    /invalid panel hotkey status/
  );
});
