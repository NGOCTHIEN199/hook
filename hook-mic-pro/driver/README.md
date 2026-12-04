# HOOK MIC PRO Virtual Microphone Driver

## Status

Planning and integration contract only. This folder does not yet contain a functional Windows audio driver, INF, catalog, SYS binary, or installer. Do not show the virtual device as available until a signed driver is installed and the capture endpoint is enumerated by Windows.

## Target

Expose one Windows **capture** endpoint named `HOOK MIC PRO Virtual Microphone`. The endpoint must be selectable as an input in Windows sound settings, Discord, OBS, Zoom, and other applications.

Initial support target: Windows 10 x64, including build 17763 (Windows 10 Enterprise LTSC 2019), subject to WDK build and runtime validation. Do not claim compatibility until tested on that OS build.

## Driver architecture

Use Microsoft's Windows Driver Kit **SysVAD** virtual audio driver sample as the starting point for the KS/PortCls audio miniport and endpoint topology. Do not attempt to create a recording endpoint with Electron, a MediaStreamDestination, a WebSocket server, or a user-mode-only audio loopback.

The intended data path is:

1. The existing Panel captures the physical microphone only after explicit user consent.
2. Existing AudioWorklet performs the selected DSP chain and produces interleaved Float32 PCM.
3. Native Host validates/authenticates the local stream and forwards processed PCM to a dedicated user-mode bridge/service.
4. The bridge converts/resamples to the driver's negotiated PCM format and writes bounded frames to a narrowly ACL-protected driver streaming interface.
5. The driver's capture pin supplies those frames to the Windows audio engine as the virtual microphone's capture stream.
6. Windows applications open the capture endpoint through normal WASAPI/KS capture APIs.

The driver must never capture the physical microphone itself. It receives only the already-processed samples from HOOK MIC PRO.

## Required engineering constraints

- Keep the existing Electron, AudioWorklet, DSP, presets, soundboard, and Diagnostics behavior intact.
- Keep the current localhost bridge bound to loopback; never expose a network listener to the LAN.
- Authenticate the Panel-to-Host connection and validate packet sizes, sample format, sample rate, sequence, and finite sample values.
- Use a bounded ring buffer. Define underrun behavior as silence; define overflow behavior as dropping the oldest or newest complete frames and report counters. Never block the audio capture callback on user-mode I/O.
- Support at least the negotiated formats actually advertised by the driver. Resample/channel-convert in user mode where necessary; do not lie about formats.
- Restrict the driver's control device ACL to the intended service/application identity. Validate every IOCTL length, version, state transition, and caller access.
- Do not expose arbitrary kernel memory, pointers, or unrestricted read/write IOCTLs.
- Provide clean start/stop, device removal, service crash, suspend/resume, and app-exit behavior.
- Diagnostics must distinguish: driver package installed, endpoint present, stream opened, PCM frames submitted, driver underruns/overruns, and external client capture. Do not equate Host authentication with driver availability.
- Do not install unsigned or test-signed drivers on a user's everyday machine. Do not instruct users to disable Secure Boot, Memory Integrity, or Windows driver-signature enforcement.
- Package a signed driver catalog and INF only after the package passes the applicable Microsoft signing requirements. A successful source build is not proof of installability.

## Milestones

1. **WDK feasibility/build** — pin the Windows SDK/WDK version, obtain the matching SysVAD sample and license notices, build x64 for the minimum supported OS, and record all compiler/linker warnings.
2. **Capture endpoint prototype** — implement one capture endpoint and verify that Windows enumerates it with the intended friendly name. At this stage a generated test tone may be used; no physical mic is required.
3. **User-mode PCM bridge** — define a versioned, bounded streaming ABI between the Native Host/service and the driver; implement resampling and robust lifecycle handling.
4. **End-to-end validation** — inject a known signal, capture it through WASAPI from a separate process, compare sample counts/levels, then test Discord/OBS/Zoom.
5. **Packaging/signing** — produce a driver package and installer/uninstaller with correct elevation, rollback, upgrade, and removal behavior. Signing and distribution requirements must be verified for the target Windows versions.

## Current repository integration facts

- `native/host.js` currently receives and meters authenticated PCM only.
- `electron/native-host-manager.js` starts/stops that Host; it does not install or communicate with a driver.
- The current Panel stream is not a Windows recording endpoint.
- Existing NSIS/portable packaging does not include a virtual audio driver.
- Existing automated tests do not prove Windows endpoint enumeration or third-party application capture.

## Definition of done

The feature is not complete until all of the following are demonstrated on a clean Windows 10 x64 test machine:

- Device Manager and Windows Sound settings show the capture endpoint.
- The endpoint can be selected as the default or per-app input.
- A known PCM test signal submitted through the bridge is captured by an independent WASAPI client with correct format and bounded latency.
- Start/stop/reconnect and underrun/overrun behavior are stable.
- Discord and OBS can select the endpoint and receive processed audio.
- Installer, upgrade, uninstall, and rollback work with the correctly signed driver package.
- No third-party virtual cable or mixer is required.

## Build environment

A Windows machine with Visual Studio and the matching Windows SDK/WDK is required to build and test the driver. This repository integration can be reviewed remotely, but a GitHub source edit or CI compile alone cannot certify kernel-driver installation, signing, or runtime behavior.
