// ============================================================
// HOOK MIC PRO — Native Audio Host (Node.js WebSocket relay)
// Routes processed PCM from browser → virtual audio device
// ============================================================

const { WebSocketServer } = require('ws');
const portAudio           = require('naudiodon');

const SAMPLE_RATE  = 48000;
const CHANNELS     = 1;
const BIT_DEPTH    = 16;
const WS_PORT      = 9876;

let outputStream = null;
let device       = null;

// Find virtual audio cable device
function findVirtualDevice() {
  const devices = portAudio.getDevices();
  const names   = ['CABLE Input', 'BlackHole', 'VB-Audio'];
  for (const name of names) {
    const d = devices.find(d => d.name.includes(name) && d.maxOutputChannels > 0);
    if (d) return d.id;
  }
  console.warn('[Host] No virtual audio device found. Using default output.');
  return -1; // default
}

function startOutput(deviceId) {
  outputStream = new portAudio.AudioIO({
    outOptions: {
      channelCount:  CHANNELS,
      sampleFormat:  portAudio.SampleFormat16Bit,
      sampleRate:    SAMPLE_RATE,
      deviceId:      deviceId,
      closeOnError:  false
    }
  });
  outputStream.start();
  console.log(`[Host] Audio output started → device ${deviceId}`);
}

const wss = new WebSocketServer({ port: WS_PORT });
console.log(`[Host] WebSocket server listening on ws://localhost:${WS_PORT}`);

wss.on('connection', (ws) => {
  console.log('[Host] Browser connected');
  const devId = findVirtualDevice();
  startOutput(devId);

  ws.on('message', (data) => {
    // data is a Buffer of Float32 samples; convert to Int16 PCM
    const floats = new Float32Array(data.buffer, data.byteOffset, data.byteLength / 4);
    const pcm    = Buffer.alloc(floats.length * 2);
    for (let i = 0; i < floats.length; i++) {
      const s = Math.max(-1, Math.min(1, floats[i]));
      pcm.writeInt16LE(Math.round(s * 32767), i * 2);
    }
    if (outputStream && !outputStream.destroyed) {
      outputStream.write(pcm);
    }
  });

  ws.on('close', () => {
    console.log('[Host] Browser disconnected');
    outputStream?.quit();
    outputStream = null;
  });

  ws.on('error', (err) => console.error('[Host] WS error:', err.message));
});

process.on('SIGINT', () => {
  outputStream?.quit();
  wss.close();
  process.exit();
});
