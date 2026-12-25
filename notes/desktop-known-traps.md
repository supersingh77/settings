---
refs: data/devices/desktop/tasks.json, volume:Z:, steam-lib:V:\Games\SteamLibrary, steam-lib:Z:\Games\SteamLibrary, reg:PXN SimRacing
---

# Desktop known traps

> Device: desktop

## Folders that look like installs but are not

- `C:\Program Files\DroidCam` — empty; left over from the retired phone-as-webcam route (the webcam is now the Kreo Owl Lite).
- `C:\tools\php84` — a config/log stub with no PHP install behind it.
- `C:\AMD\Chipset_Software` — AMD installer staging (config/log only); the real package is the "AMD Chipset Software" app entry.

Do not infer an install from a folder name. The old audit measured folder contents to tell an empty leftover from a stub; that check is gone, so this list is the human replacement.

## Recordings belong on Z:

Recordings, VODs and archives go to `Z:\Recordings`. Files under `%USERPROFILE%\Videos` are out of policy; the cleanup task reports them so they can be moved, and never deletes them.

## Version fields disagree

PXN SimRacing's app reports a newer version than its uninstall entry; trust the app, not the registry entry. Its bundled vJoy driver is not installed (vJoy is excluded by request).

## Steam library on Z: is not registered

`Z:\Games\SteamLibrary` holds manifests but is not registered in Steam's library folders, so Steam does not list those games until the folder is added. `V:` is the registered library.

## A failed winget upgrade can take the shell with it

The `powershell-upgrade` task upgrades PowerShell through winget. When that upgrade fails after the old build has already been removed — the installer reports that the account already exists and then aborts with a fatal MSI status — no `pwsh` is left on the machine, and agent commands fail with a shell-unavailable error even though the desktop itself is fine.

The Store build of PowerShell 7 restores it: it lands under WindowsApps and puts `pwsh` on PATH. The winget diagnostic log under the DesktopAppInstaller `DiagOutputDir` shows the installer status that failed.
