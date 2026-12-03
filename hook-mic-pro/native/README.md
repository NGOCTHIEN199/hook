# Hook Mic Pro — Native Audio Host

Chrome Extensions cannot create OS-level virtual microphone devices by themselves.
This native component bridges the processed audio stream to a virtual audio device.

## Requirements

- VB-Audio Virtual Cable (Windows) OR BlackHole (macOS) — both free
- Node.js 18+ for the native host relay

## Install (Windows)

1. Install VB-Audio Virtual Cable: https://vb-audio.com/Cable/
2. Run: `npm install` in this folder
3. Run: `node host.js`
4. In Discord → Settings → Voice → Input Device → select **CABLE Input**
5. Hook Mic Pro engine output will route through the virtual cable.

## Install (macOS)

1. Install BlackHole: https://existential.audio/blackhole/
2. Run: `npm install` && `node host.js`
3. In Discord → Input Device → select **BlackHole 2ch**

## How it works

The native host creates a local WebSocket server.
Hook Mic Pro's panel connects to it and streams processed PCM audio.
The host pipes that PCM into the virtual audio device using `node-portaudio`.
