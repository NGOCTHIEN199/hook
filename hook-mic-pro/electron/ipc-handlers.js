'use strict';

const { pathToFileURL } = require('node:url');
const { validateAccelerators } = require('./panel-hotkey-manager');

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
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const HOST_STATUSES = new Set(['starting', 'running', 'stopping', 'stopped', 'error']);

function registerIpcHandlers({
  ipcMain,
  shell,
  getWindow,
  nativeHostManager,
  microphonePermissionManager,
  panelHotkeyManager,
  panelPath
} = {}) {
  if (!ipcMain || !shell || typeof shell.openExternal !== 'function' ||
      typeof getWindow !== 'function' || !nativeHostManager ||
      !microphonePermissionManager ||
      !panelHotkeyManager || !panelPath) {
    throw new TypeError('IPC registration requires ipcMain, shell, getWindow, NativeHostManager, MicrophonePermissionManager, PanelHotkeyManager, and panelPath.');
  }

  const expectedPanelUrl = pathToFileURL(panelPath).href;
  const assertTrustedSender = event => {
    const window = getWindow();
    if (!window || event.sender !== window.webContents ||
        event.senderFrame?.url !== expectedPanelUrl) {
      throw new Error('Rejected IPC request from an untrusted renderer.');
    }
    return window;
  };
  const assertNoArguments = args => {
    if (args.length) throw new Error('This IPC action does not accept arguments.');
  };

  ipcMain.handle(CHANNELS.hostStart, async (event, ...args) => {
    assertTrustedSender(event);
    assertNoArguments(args);
    const result = await nativeHostManager.start();
    if (result.status !== 'running' || !TOKEN_PATTERN.test(result.pairingToken || '')) {
      throw new Error('Native Host started without a valid authenticated pairing token.');
    }
    return {
      status: 'running',
      detail: String(result.detail || 'Native Host is running.').slice(0, 1000),
      pairingToken: result.pairingToken
    };
  });

  ipcMain.handle(CHANNELS.hostStop, async (event, ...args) => {
    assertTrustedSender(event);
    assertNoArguments(args);
    return nativeHostManager.stop();
  });

  ipcMain.handle(CHANNELS.hostStatus, (event, ...args) => {
    assertTrustedSender(event);
    assertNoArguments(args);
    return nativeHostManager.getStatus();
  });

  ipcMain.handle(CHANNELS.microphonePermissionStatus, (event, ...args) => {
    assertTrustedSender(event);
    assertNoArguments(args);
    const status = microphonePermissionManager.getStatus();
    if (!['prompt', 'granted', 'denied'].includes(status)) {
      throw new Error('Microphone Permission Manager returned an invalid status.');
    }
    return status;
  });

  ipcMain.handle(CHANNELS.windowMinimize, (event, ...args) => {
    const window = assertTrustedSender(event);
    assertNoArguments(args);
    window.minimize();
    return true;
  });

  ipcMain.handle(CHANNELS.windowClose, (event, ...args) => {
    const window = assertTrustedSender(event);
    assertNoArguments(args);
    window.close();
    return true;
  });

  ipcMain.handle(CHANNELS.windowOpenMicrophoneSettings, async (event, ...args) => {
    assertTrustedSender(event);
    assertNoArguments(args);
    await shell.openExternal('ms-settings:privacy-microphone');
    return true;
  });

  ipcMain.handle(CHANNELS.windowPanelHotkeys, (event, accelerators, ...args) => {
    assertTrustedSender(event);
    assertNoArguments(args);
    return panelHotkeyManager.setAccelerators(validateAccelerators(accelerators));
  });

  const onHostStatus = status => {
    const window = getWindow();
    if (!window || window.isDestroyed() || !HOST_STATUSES.has(status?.status)) return;
    window.webContents.send(CHANNELS.hostStatusChanged, {
      status: status.status,
      detail: String(status.detail || '').slice(0, 1000),
      running: status.status === 'running'
    });
  };
  nativeHostManager.on('status', onHostStatus);

  return () => {
    nativeHostManager.removeListener('status', onHostStatus);
    for (const channel of Object.values(CHANNELS)) {
      if (channel !== CHANNELS.hostStatusChanged) ipcMain.removeHandler(channel);
    }
  };
}

module.exports = { CHANNELS, registerIpcHandlers };
