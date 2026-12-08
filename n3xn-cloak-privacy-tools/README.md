# n3xn Cloak / Privacy Tools

This folder is the cross-browser capability and app-shell foundation for n3xn.

The name is retained for project continuity, but these modules provide honest
app-mode detection, privacy diagnostics, and robust VFS frame helpers. They do
not disguise n3xn as another site, interfere with browser/device-management
controls, or promise that a session is unobservable.

## Modules

- `device-support.js` — browser/platform hints and feature detection for OPFS,
  IndexedDB, service workers, File System Access, input modes, display modes,
  WebCrypto, WebGL2, and related APIs.
- `app-mode.js` — real display-mode detection via `matchMedia`, with the
  `navigator.standalone` compatibility fallback used by iOS Safari.
- `privacy-tools.js` — privacy signal reporting and URL redaction for logs.
- `shell-frame.js` — reusable iframe construction and same-origin metadata
  inspection for n3xn VFS previews.
- `cloak-shell.js` — PenguinProxy-style nested blob-top shell for installed app
  mode, with live title/favicon synchronization from the real HTTPS app frame.
- `index.js` — aggregate exports.

## Example

```js
import {
  getDeviceSupport,
  getAppMode,
  getPrivacyStatus,
  activatePenguinStyleCloakShell,
  cloakShellResult,
  createVfsFrame
} from "./n3xn-cloak-privacy-tools/index.js";

const [device, appMode] = await Promise.all([
  getDeviceSupport(),
  Promise.resolve(getAppMode())
]);

console.log({ device, appMode, privacy: getPrivacyStatus() });
// cloakShellResult is evaluated on import and activates the blob shell only in installed app mode.
console.log("Cloak shell:", cloakShellResult);
const frame = createVfsFrame({ src: URL.createObjectURL(new Blob(["<h1>Hello</h1>"], {
  type: "text/html"
})) });
document.querySelector("#preview").replaceChildren(frame);
```

## Compatibility policy

- Capability detection wins over OS-name assumptions.
- Platform identification is a hint, never a security boundary.
- Unsupported features remain false/unknown; no fake support flags.
- Browser-only and installed-app modes remain distinct. The blob shell activates\n  only when the browser reports an installed-like display mode and only from an\n  HTTPS top-level entry document.
- Cross-origin iframe metadata is not assumed to be readable. The cloak shell\n  mirrors metadata only from its same-origin n3xn application frame.
- Wisp remains outside this module and is not a general-purpose proxy.
