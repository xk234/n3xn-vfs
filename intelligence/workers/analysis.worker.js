const jobs = new Map();
self.addEventListener("message", async event => {
  const message = event.data || {};
  if (message.type === "ping") {
    self.postMessage({ type: "pong", requestId: message.requestId || null, runtime: "n3xn-intelligence-worker", wasmAvailable: typeof WebAssembly === "object" });
    return;
  }
  if (message.type === "cancel") {
    jobs.get(message.requestId)?.abort();
    jobs.delete(message.requestId);
    return;
  }
  if (message.type === "analyze" || message.type === "format") {
    self.postMessage({
      type: "unavailable",
      requestId: message.requestId || null,
      tool: message.tool || null,
      error: "No analysis tool is installed yet. This foundation worker does not run heuristic checks."
    });
  }
});
