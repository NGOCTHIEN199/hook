# SysVAD upstream reference

- Repository: https://github.com/microsoft/Windows-driver-samples
- Source directory: `audio/sysvad`
- Solution: `audio/sysvad/sysvad.sln`
- License: Microsoft Public License (MS-PL); retain required notices and include the complete license when distributing source portions.
- Required build dependencies documented upstream: Visual Studio, Windows SDK, WDK, VS 2019 v142 C++ build tools/ATL and Spectre-mitigated libraries, plus the repository's WIL submodule.

## Important functional limitation

SysVAD is a driver-development sample, not a ready-made HOOK MIC PRO driver. Microsoft's sample documentation says its virtual audio driver simulates capture/loopback with a generated tone and does not implement real audio mixing. Merely building or installing the sample will not route HOOK MIC PRO's processed PCM into a Windows microphone endpoint.

The sample must be adapted and validated to:
- expose only the intended capture endpoint with the friendly name `HOOK MIC PRO Virtual Microphone`;
- accept a safe, bounded PCM feed from a user-mode service/bridge;
- return submitted PCM on the capture pin rather than the sample's generated tone;
- handle stream clocking, buffer underrun/overrun, format negotiation, stop/reset and service failure;
- pass independent WASAPI capture tests before integration with Discord/OBS.

## Preparation script

Run from an elevated or ordinary PowerShell session on the Windows development machine:

```powershell
powershell -ExecutionPolicy Bypass -File .\hook-mic-pro\driver\tools\prepare-sysvad.ps1
```

Add `-Build` to invoke MSBuild for the upstream sample after the required toolchain is installed:

```powershell
powershell -ExecutionPolicy Bypass -File .\hook-mic-pro\driver\tools\prepare-sysvad.ps1 -Build
```

The script only prepares/builds the upstream reference. It does not install a driver, change boot configuration, enable test signing, disable Secure Boot/Memory Integrity, or claim to build the HOOK MIC PRO driver.

## Minimum target and compatibility gate

The intended first target remains Windows 10 x64 build 17763 (LTSC 2019), but the currently maintained upstream sample/toolchain may require newer SDK/WDK components. Confirm the selected WDK's minimum supported OS and build a driver package explicitly targeting the required OS before claiming support. A successful SysVAD sample build on a newer Windows host is not proof of compatibility with build 17763.
