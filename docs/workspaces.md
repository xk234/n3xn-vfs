# N3XN WorkSpaces

WorkSpaces are VFS-backed application projects. Each workspace owns a folder under `/Workspaces/<id>/`, a `n3xn.app.json` manifest, application files, a storage namespace, runtime policy, and a capability-gated N3XN API.

## Current architecture

- Project files stay in the encrypted N3XN VFS / OPFS storage.
- The N3XN service worker maps `/__n3xn__/workspace/<id>/<path>` to the workspace VFS.
- The service worker does not decrypt OPFS. It asks the active N3XN shell page to read or write the encrypted VFS through a MessageChannel bridge.
- HTTPS, blob, about:blank, and srcdoc launch documents get a small bootstrap bridge. It relays VFS requests to the N3XN shell host.
- The same-origin HTTPS virtual path is the multi-file URL space. Relative HTML, CSS, JS, image, worker and WASM URLs can resolve beneath the workspace base URL.
- The workspace bootstrap exposes `window.n3xn` APIs. Pyodide and Wisp/proxy operations are hosted by the N3XN shell.

The bridge requires the N3XN shell window/account session to remain open. This is an initial secure-storage design; a standalone encrypted service-worker key/session bridge is a later step. Workspace pages using the virtual origin are same-origin with the N3XN shell and therefore are **not a hard security boundary** against untrusted app code. Do not run untrusted apps with a privileged workspace account.

## Document / origin modes

| `runtime.document` | Behavior | Important limits |
|---|---|---|
| `https` | Opens the app at N3XN's same-origin virtual HTTPS path. | Recommended multi-file mode. Browser origin is N3XN's origin; path namespaces are not origin isolation. |
| `http` | Opens `runtime.origin.url` as a remote HTTP application. | Requires a real HTTP URL. Not a secure context; native service workers and secure-context APIs are unavailable. It does not serve encrypted VFS files from a fake HTTP origin. |
| `blob` | Creates a top-level HTML Blob document and supplies a workspace `<base>`. | Blob inherits the creator's origin. It is a document wrapper, not a real multi-file server; SW registration is not supported as a native blob scope. |
| `about:blank` | Writes the app document into a new about:blank window and supplies a workspace `<base>`. | Inherits its creator's origin. Its behavior depends on the opener/context. |
| `srcdoc` | Creates an iframe with the app HTML in `srcdoc`. | Inherits parent origin unless sandboxed without `allow-same-origin`; sandbox flags can disable scripts, storage, or bridge access. |
| `external` | Opens the configured external HTTP(S) URL. | External origin rules remain in force; N3XN cannot rewrite the remote server's origin. |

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

Managed actions currently include `cache.clear`, `cache.keys`, and `cache.prefetch` for same-origin URLs. Cache prefetch does not yet make decrypted VFS files independent of the live shell bridge.

## APIs exposed to app documents

```js
await n3xn.fs.readText("config.json");
await n3xn.fs.write("save.json", JSON.stringify({ level: 3 }), "application/json");
await n3xn.fs.list("");
await n3xn.fs.remove("old-save.json");

n3xn.storage.set("save", { level: 3 });
const save = n3xn.storage.get("save");

await n3xn.python.run("print('hello from Pyodide')");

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

## Not implemented yet

This first foundation does not claim complete support for every possible browser override. Remaining runtime work includes a polished workspace manager/editor UI, robust navigation and history routing, full service-worker registration virtualization, request/response rule engine, true proxy-mediated CORS for supported upstreams, persistent offline bridge independent of the shell page, range requests, streaming large files, per-workspace origin isolation, permissions UI, and comprehensive browser runtime tests.
