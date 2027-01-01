// Browser worker hosting a wasm-bindgen USI engine from an injected URL.
type WorkerIn =
  | { type: "init"; url: string }
  | { type: "command"; line: string }
  | { type: "dispose" };
type WorkerOut =
  | { type: "ready" }
  | { type: "line"; line: string }
  | { type: "error"; message: string };

interface WasmEngineLike {
  command(line: string): string;
}

interface WasmModuleLike {
  default?: () => Promise<unknown>;
  WasmEngine?: new () => WasmEngineLike;
}

interface WorkerScope {
  postMessage(message: unknown): void;
  onmessage: ((event: MessageEvent<WorkerIn>) => void) | null;
  close(): void;
}

const ctx = self as unknown as WorkerScope;
let engine: WasmEngineLike | null = null;
let ready = false;
const queue: string[] = [];

// Report a failure on the USI channel without throwing in the worker.
function reportError(error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  ctx.postMessage({ type: "error", message } satisfies WorkerOut);
}

// Run one USI command and forward each response line.
function run(line: string): void {
  if (!engine) return;
  try {
    const output = engine.command(line);
    for (const response of output.split("\n")) {
      if (response) ctx.postMessage({ type: "line", line: response } satisfies WorkerOut);
    }
  } catch (error) {
    reportError(error);
  }
}

// Dynamic import of the host-supplied wasm-bindgen --target web glue.
async function init(url: string): Promise<void> {
  try {
    const mod: WasmModuleLike = await import(/* @vite-ignore */ url);
    if (!mod.default) throw new Error("missing wasm-bindgen init");
    await mod.default();
    if (!mod.WasmEngine) throw new Error("missing WasmEngine export");
    engine = new mod.WasmEngine();
    ready = true;
    ctx.postMessage({ type: "ready" } satisfies WorkerOut);
    for (const line of queue.splice(0)) run(line);
  } catch (error) {
    reportError(error);
  }
}

ctx.onmessage = (event: MessageEvent<WorkerIn>) => {
  const msg = event.data;
  if (msg.type === "init") void init(msg.url);
  else if (msg.type === "command") {
    if (ready) run(msg.line);
    else queue.push(msg.line);
  } else if (msg.type === "dispose") {
    engine = null;
    ready = false;
    queue.length = 0;
    ctx.close();
  }
};
