// Web USI transport: a dedicated worker hosting an injected WASM engine.
import type { UsiEngineHandle } from "./usi";

type WorkerOut =
  | { type: "ready" }
  | { type: "line"; line: string }
  | { type: "error"; message: string };

// Build a USI handle from a wasm-bindgen --target web JS URL.
// The host supplies the URL so this package stays engine-independent.
export function createWebUsiWorker(glueUrl: string): UsiEngineHandle {
  const worker = new Worker(new URL("../web/usi-worker.ts", import.meta.url), { type: "module" });
  const listeners = new Set<(line: string) => void>();
  let disposed = false;
  let ready = false;
  const pending: string[] = [];

  worker.onmessage = (event: MessageEvent<WorkerOut>) => {
    const msg = event.data;
    if (msg.type === "ready") {
      ready = true;
      for (const line of pending.splice(0)) worker.postMessage({ type: "command", line });
    } else if (msg.type === "line") {
      for (const listener of listeners) listener(msg.line);
    } else if (msg.type === "error") {
      for (const listener of listeners) listener(`info string ${msg.message}`);
    }
  };

  worker.postMessage({ type: "init", url: glueUrl });

  return {
    send(command: string): void {
      if (disposed) return;
      if (ready) worker.postMessage({ type: "command", line: command });
      else pending.push(command);
    },
    onLine(listener: (line: string) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      listeners.clear();
      worker.postMessage({ type: "dispose" });
      worker.terminate();
    },
  };
}
