import type { Facet } from "../core/facet"
import type { Platform } from "../core/types"
import { build, type Def } from "./define"
import { android } from "./android/android"
import { app } from "./linux/app"
import { configFile } from "./linux/config-file"
import { copr } from "./linux/copr"
import { flatpak } from "./linux/flatpak"
import { hardware as linuxHardware } from "./linux/hardware"
import { toolbox } from "./linux/toolbox"
import { rpmOstree } from "./linux/rpm-ostree"
import { appx } from "./windows/appx"
import { association } from "./windows/association"
import { display } from "./windows/display"
import { hardware } from "./windows/hardware"
import { obs } from "./windows/obs"
import { os } from "./windows/os"
import { pathApp } from "./windows/path-app"
import { problemDevice } from "./windows/problem-device"
import { registryApp } from "./windows/registry-app"
import { steam } from "./windows/steam"
import { taskbar } from "./windows/taskbar"
import { volume } from "./windows/volume"
import { winget } from "./windows/winget"

const registry: Record<Platform, Record<string, Def>> = {
  android: { android },
  linux: { app, "config-file": configFile, copr, flatpak, toolbox, "rpm-ostree": rpmOstree, hardware: linuxHardware },
  windows: {
    winget,
    steam,
    "registry-app": registryApp,
    appx,
    "path-app": pathApp,
    os,
    volume,
    hardware,
    display,
    "problem-device": problemDevice,
    association,
    obs,
    taskbar,
  },
}

export const facets: Facet[] = (Object.keys(registry) as Platform[]).flatMap((platform) =>
  Object.entries(registry[platform]).map(([name, def]) => build(platform, name, def)),
)
