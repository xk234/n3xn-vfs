# N3XN WorkSpaces

WorkSpaces are VFS-backed application projects. Each workspace owns a folder under `/Workspaces/<id>/`, a `n3xn.app.json` manifest, application files, a storage namespace, runtime policy, and a capability-gated N3XN API.

## Current architecture

- Project files stay in the encrypted N3XN VFS / OPFS storage.
- The N3XN service worker maps `/__n3xn__/workspace/<id>/<path>` to the workspace VFS. App-origin requests are bridged to the host and decrypted only after workspace authorization.
- The service worker does not decrypt OPFS. It asks the active N3XN shell page to read or write the encrypted VFS through a MessageChannel bridge.
- HTTPS, blob, about:blank, and srcdoc launch documents get a small bootstrap bridge. It relays VFS requests to the N3XN shell host.
- The same-origin HTTPS virtual path is the multi-file URL space. Relative HTML, CSS, JS, image, worker and WASM URLs can resolve beneath the workspace base URL.
- The workspace bootstrap exposes `window.n3xn` APIs. Pyodide runs inside the isolated workspace frame; Wisp/proxy operations are mediated by the N3XN shell.

The bridge requires the N3XN shell window/account session to remain open. The secure default uses a sandboxed opaque-origin frame; trusted same-origin launch modes remain explicitly less isolated. Pyodide executes in the app frame rather than in the privileged shell so Python's `js` module cannot reach the N3XN shell DOM or storage.

## VFS security invariants

VFS encryption is a platform invariant and cannot be disabled by a workspace manifest. File payloads remain AES-GCM-256 encrypted at rest in OPFS/IndexedDB; the IndexedDB metadata store (including the VFS directory tree and workspace key-value records) is also encrypted and legacy plaintext metadata is migrated on unlock. Account credentials derive the encryption keys. Workspace APIs never return the account password or encryption keys. An app receives plaintext only for files in its own workspace after the host authorizes the request and decrypts the file. The IndexedDB file-record index and OPFS path segments still contain path/size/MIME routing metadata; hiding those requires a separate indexed-storage migration and is not claimed as complete metadata confidentiality.

The manifest cannot be overwritten or deleted by the app runtime. Internal `.n3xn` paths are protected, filesystem operations are confined to `/Workspaces/<id>/`, and attempts to escape with `..` are rejected. The host rechecks API permissions for each privileged bridge call instead of trusting the JavaScript facade.

New workspaces default to `runtime.document: "srcdoc"` with `security.isolation.level: "sandboxed-opaque"`. The iframe sandbox omits `allow-same-origin`, so app scripts do not share the N3XN shell origin or directly access its IndexedDB/OPFS namespace. The bridge authorizes the specific launched frame and workspace ID. Workspace asset responses use anonymous CORS so module scripts and fetch requests can load from the opaque app origin; credentials are omitted in this mode.

`same-origin-path` is a trusted compatibility mode, **not a security boundary**. A page sharing N3XN's origin can potentially import same-origin modules and access origin-scoped storage. Use it only for applications you trust. Browser storage is scoped by origin, not URL path. See <https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Same-origin_policy>.

Encryption at rest does not protect plaintext while an authorized application is actively using its own files. Browser profile access, XSS in the N3XN shell, compromised same-origin scripts, and malicious extensions remain outside what a web app can fully defend against. OPFS is private to the origin but is not encryption itself. See <https://developer.mozilla.org/en-US/docs/Web/API/File_System_API/Origin_private_file_system>.

## Document / origin modes

| `runtime.document` | Behavior | Important limits |
|---|---|---|
| `https` | Opens the app at N3XN's same-origin virtual HTTPS path. | Recommended multi-file mode. Browser origin is N3XN's origin; path namespaces are not origin isolation. |
| `http` | Opens `runtime.origin.url` as a remote HTTP application. | Requires a real HTTP URL. Not a secure context; native service workers and secure-context APIs are unavailable. It does not serve encrypted VFS files from a fake HTTP origin. |
| `blob` | Creates a top-level HTML Blob document and supplies a workspace `<base>`. | Blob inherits the creator's origin. It is a document wrapper, not a real multi-file server; SW registration is not supported as a native blob scope. |
| `about:blank` | Writes the app document into a new about:blank window and supplies a workspace `<base>`. | Inherits its creator's origin. Its behavior depends on the opener/context. |
| `srcdoc` | Creates an iframe with the app HTML in `srcdoc`. | Inherits parent origin unless sandboxed without `allow-same-origin`; sandbox flags can disable scripts, storage, or bridge access. |
| `external` | Opens the configured external HTTP(S) URL. | External origin rules remain in force; N3XN cannot rewrite the remote server's origin. Remote windows do not receive the privileged workspace bridge. |

All modes are configurable. They are not interchangeable browser security contexts, and N3XN will not label an emulation as a native browser capability.

## Network, CORS, and headers

- `network.cors.mode=native`: use the browser's normal CORS/SOP behavior.
- `same-origin`: restrict app requests to the same origin in N3XN-managed APIs.
- `n3xn-proxy`: request that a future/selected N3XN proxy route mediate a request. It is not a universal CORS bypass.
- `opaque`: accept opaque/no-cors-style responses where the browser permits them; JavaScript cannot read their bodies.
- `disabled`: disable the workspace network API.

Request header overrides apply only to headers the browser lets N3XN set. Forbidden headers such as Host, Content-Length, Cookie, Origin, Sec-*, and Proxy-* cannot be forged by page JavaScript. Response header overrides are applied to VFS responses served by N3XN's service worker. They cannot retroactively alter arbitrary third-party server responses. A true remote response-header proxy requires N3XN to fetch and re-serve the response, subject to upstream CORS, credentials, CSP, CORP, and other browser/network rules.

## Service workers

- `managed`: N3XN's root service worker owns the virtual workspace route and exposes named N3XN actions.
- `native`: explicit opt-in for a real app service worker. It requires a secure context, same-origin script URL, and valid scope. A nested worker can take control of workspace paths, so it can conflict with N3XN's VFS router; use only for trusted compatibility tests.
- `disabled`: no workspace SW actions.
- `compatibility`: reserved for mediated compatibility behavior; it does not grant arbitrary worker control.

Managed actions currently include `cache.clear` and `cache.keys`. VFS-aware offline prefetch is intentionally withheld until it can populate the cache through the encrypted host bridge without bypassing workspace authorization.

## APIs exposed to app documents

```js
await n3xn.fs.readText("config.json");
await n3xn.fs.write("save.json", JSON.stringify({ level: 3 }), "application/json");
await n3xn.fs.list("");
await n3xn.fs.remove("old-save.json");

n3xn.storage.set("save", { level: 3 });
const save = n3xn.storage.get("save");

await n3xn.python.run("print('hello from Pyodide')");
await n3xn.python.loadPackage(["numpy"]);
await n3xn.python.runFile("scripts/main.py");

const response = await n3xn.network.fetch("https://example.com/data.json");
const data = await response.json();

await n3xn.proxy.setWisp("wss://your-wisp.example/");
const proxyStatus = await n3xn.proxy.status();

await n3xn.serviceWorker.action("cache.clear");
```

The host-side manager API is available inside the N3XN shell as `window.n3xn.workspaces`:

```js
const ws = await n3xn.workspaces.create(
  { id: "my-app", name: "My App" },
  { entryContent: "<!doctype html><title>My App</title>" }
);
const app = await n3xn.workspaces.open("my-app");
await app.launch();
await app.fs.readText("n3xn.app.json");
```

## Configuration

See [the JSON Schema](../schemas/n3xn-workspace-v1.schema.json) and [the example manifest](../examples/workspaces/basic-web-app/n3xn.app.json). Unknown keys are retained so the format can grow without breaking older workspaces. Invalid core values and browser-forbidden header overrides are reported by `validateWorkspaceConfig`.

## Workspace security configuration

The `security` block documents fixed platform invariants. These values cannot be weakened: `vfs.encryption: "required"`, `algorithm: "AES-GCM-256"`, `exposeKeys: false`, `plaintextExport: false`, `directOpfsAccess: false`, `filesystem.scope: "workspace-only"`, `allowConfigWrite: false`, and `allowWorkspaceDelete: false`. Manifests that try to change these values fail validation. Applications cannot write `n3xn.app.json` or `.n3xn/**`, delete the workspace root, or escape their workspace folder.

Workspace key-value storage (`n3xn.storage`) is written to the encrypted `.n3xn/storage.json` VFS file, not plaintext localStorage. Direct localStorage, sessionStorage, IndexedDB, CacheStorage, and OPFS access are disabled in opaque-sandbox mode; trusted compatibility mode can opt into browser-native storage explicitly. Workspace APIs are separately gated by `apis.*`, storage flags, `python.enabled`, `network.proxy.enabled`, `network.wisp.enabled`, and the allowlisted `serviceWorker.actions`. Host-side checks are authoritative; hiding an API in JavaScript is not treated as authorization.

## Not implemented yet

This first foundation does not claim complete support for every possible browser override. Remaining runtime work includes a polished workspace manager/editor UI, robust navigation and history routing, full service-worker registration virtualization, request/response rule engine, true proxy-mediated CORS for supported upstreams, persistent offline bridge independent of the shell page, range requests, streaming large files, dedicated per-workspace HTTPS origins, comprehensive permissions UI, and comprehensive browser runtime tests.


## N3XN Security Review

Before a WorkSpace launches, and before an editor file is executed, N3XN runs a read-only static scan of available VFS text. A WorkSpace scan recursively checks text-based project files; a single-file scan checks the selected file and local text assets referenced by HTML tags, JavaScript imports, and CSS imports. The scanner does not rewrite, format, repair, or otherwise modify project files.

The review looks for indicators including explicit IP/geolocation lookup services, network requests and remote resources, WebRTC, remote script loading, dynamic code execution, HTML injection sinks, cookie/token/storage references, clipboard and device-permission APIs, command/process execution, Python execution and network/process imports, service-worker registration, wildcard postMessage, possible obfuscation, browser/device fingerprinting, WebAssembly, destructive shell commands, and forms/resources that can send data remotely. Findings include a file path, line number, severity, and explanation. Remote URLs are listed as context.

**Any code that can make a network request may expose the user's public IP address and connection metadata.** This is not unique to HTTP/HTTPS WorkSpaces: HTML resources, JavaScript, Python, WebAssembly, remote modules, and other runtimes can all cause network activity. A proxy only changes the network path when traffic is actually routed through it; N3XN does not promise anonymity.

The same review is used for the central editor/terminal runner, inline terminal code, custom terminal commands, canvas/game execution, Pyodide Python execution, and local plugins before their dynamic import. Bundled first-party plugins are treated as trusted application code. The general warning can be dismissed using **Continue & don't show again**. This preference is stored by the N3XN shell, not by the WorkSpace. It suppresses only the general reminder when a later scan has no findings. Detected indicators continue to be shown on later launches, and the scanner still runs. Users can clear the site's local storage preference to restore the general warning.

The scanner is heuristic, not a sandbox or antivirus. It can produce false positives and miss obfuscated, generated, encrypted, binary, remotely downloaded, or runtime-dependent behavior. It cannot inspect code that changes after scanning, prove the absence of IP collection, or reliably detect malicious browser extensions. **“No known indicators found” never means “safe.”** Browser extensions with permission to access a page may inspect or modify it even when the page uses HTTPS. External HTTP(S) WorkSpaces cannot be fully inspected before the remote site loads.


## Runtime Monitor and workspace bridge

N3XN's Runtime panel in Eruda collects host and connected-runtime telemetry without replacing the inspected page's `fetch`, `XMLHttpRequest`, `console`, DOM methods, or other application globals. It records Resource Timing entries (URL, initiator, duration, available transfer sizes and response status), JavaScript errors, unhandled rejections, CSP violations, long tasks, long animation frames, slow events, frame-rate samples, and JavaScript heap measurements where the browser exposes them. WorkSpace and generated standalone HTML/blob runtimes send bounded metric batches to the shell. The Eruda panel can request snapshots, pause/resume sampling, and add performance marks through a narrow MessageChannel command bridge.

The workspace agent exposes `n3xn.runtimeMonitor.capabilities()`, `n3xn.runtimeMonitor.snapshot()`, and `n3xn.runtimeMonitor.mark(name)`. Capability reporting detects browser-native support such as IndexedDB, OPFS, CacheStorage, service workers, Web Workers, WebRTC, WebAssembly, and secure-context status. This is detection, not a permission bypass: a blob URL inherits its creator's origin, an opaque sandbox may lack origin-scoped storage, and the bridge does not turn an unavailable native API into a native one. Existing `n3xn.fs` and `n3xn.storage` remain the encrypted VFS-backed compatibility paths. A limited `n3xn.storage.compat` adapter is also exposed: `indexedDB.open(database, store)` provides asynchronous key/value operations (`get`, `set`, `delete`, `keys`, `values`, `clear`); `localStorage` and `sessionStorage` provide the same asynchronous key/value surface; and `opfs` provides `readFile`, `readText`, `writeFile`, `removeEntry`, and `list`. These are encrypted-VFS-backed compatibility adapters, not full native IndexedDB transactions/cursors or native OPFS FileSystemHandle objects. Native browser APIs remain subject to the WorkSpace's origin/security context and browser policy.

Generated HTML is normalized to well-formed Unicode, receives an early UTF-8 charset declaration, and is served with an explicit `text/html;charset=UTF-8` Blob MIME type. This prevents malformed UTF-16 and late/missing charset declarations from corrupting injected scripts or non-ASCII source text; it does not rewrite the user's saved source file.

**Monitoring limits:** Resource Timing is not a packet sniffer. Cross-origin timing and transfer sizes may be hidden unless the remote server grants Timing-Allow-Origin; response status may be unavailable. The monitor does not see all WebSocket frames, browser-extension traffic, other tabs, service-worker internals, or requests made by workers it cannot observe. FPS is sampled from requestAnimationFrame and may be throttled in background tabs. Browser heap metrics are Chromium-specific and may be absent. A remote HTTP(S) page is not instrumented unless N3XN controls its document.


## Multi-window Eruda bridge

Every N3XN-launched WorkSpace and standalone HTML runner receives the shared runtime agent and local Eruda bootstrap. The runtime agent forwards bounded Eruda Console events and Network request records, along with passive Resource Timing entries, errors, CSP violations, FPS, memory, and performance spikes. Connection records are classified by URL scheme (HTTP, HTTPS, WS/WSS, blob, file, and other); configured Wisp endpoints are also reported. The host Eruda Runtime tool can filter by runtime, request snapshots, pause/resume telemetry, add performance marks, and show or hide the remote Eruda panel.

The bridge identifies individual runtime instances, so two windows running the same workspace or HTML file do not overwrite each other's telemetry. Runtime metrics use a separate window-message listener and continue to work even when Service Workers are unavailable; VFS-backed workspace APIs still depend on the service-worker transport where configured. The WorkSpaces picker is rendered in the pre-opened window rather than relying on prompt dialogs; errors remain visible in that window instead of silently closing it. External remote HTTP/HTTPS workspaces deliberately do not receive the agent, because N3XN cannot safely inject or control code in an unrelated origin.

Network coverage combines browser Resource Timing with Eruda's Network tool records. Resource Timing can identify fetch/XHR, stylesheets, scripts, images, and other resources when the browser exposes entries. The Eruda Network tool may expose richer request metadata, including WebSocket activity where supported by its underlying browser instrumentation. It does not provide a packet capture or a guarantee of seeing extension traffic, cross-origin worker internals, or browser-internal connections. Console forwarding uses Eruda's own console events. Eruda's Console tool uses its normal console-capture integration inside instrumented runtimes; this is the only intentional console instrumentation. Request and response bodies are not forwarded; request/response headers are included with authorization, cookie, token, API-key, secret, password, and credential values redacted.
