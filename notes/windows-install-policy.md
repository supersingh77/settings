---
refs: data/devices/desktop/device.json, data/devices/desktop/tasks.json, data/devices/desktop/state/winget.jsonl, data/devices/windows-laptop/device.json
---

# Windows software install policy

> Devices: desktop, windows-laptop

- Install in this order: machine-wide winget, then a machine-wide vendor installer (`.exe` or `.msi`), then scoop, then a per-user install.
- Prefer machine-wide. A per-user install is the last resort, for apps whose only usable installer is per-user (MSIX/AppX or a per-user-only manifest).
- Winget exits with `0x8A150001` inside sandboxed agent sessions; run it from an elevated shell outside the sandbox.
- Never store secrets such as OBS stream keys in this repository or its state files.

## Desktop image

- `--scope machine` fails with `0x80070005`; default-scope winget installs still land in Program Files. `winget source update` fails with "Failed to open the predefined source".
- An MSI package installs from the agent shell once its elevation prompt is approved, and the install folder can carry the major version, as `Program Files\Audacity 4` does.
- Excluded by request: Razer Synapse, MCHOSE Hub, vJoy.
