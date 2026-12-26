import type { Method, Request, Response, Result } from "./messages";
import type { Frame, VisionClient } from "./types";

interface Call extends Request {
  /** Buffers that are handed over instead of copied. */
  transfer: Transferable[];
  resolve: (result: Result<Method>) => void;
  reject: (error: Error) => void;
}

/** Starts the vision engine in a Web Worker of its own. */
export function createVisionClient(): VisionClient {
  const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  const pending = new Map<number, Call>();
  let nextId = 0;
  /** Passes a call on; null until there is somebody to take it. */
  let deliver: ((call: Call) => void) | null = null;
  /** Set once the client is of no more use. */
  let closed: Error | null = null;

  const close = (error: Error) => {
    closed ??= error;
    worker.terminate();
    pending.forEach(({ reject }) => reject(error));
    pending.clear();
  };

  const start = (how: (call: Call) => void) => {
    deliver = how;
    pending.forEach(how);
  };

  worker.onmessage = ({ data }: MessageEvent<Response>) => {
    if (data === "ready") {
      start(({ id, method, args, transfer, reject }) => {
        try {
          worker.postMessage({ id, method, args } satisfies Request, transfer);
        } catch (error) {
          pending.delete(id);
          reject(error as Error);
        }
      });
      return;
    }
    const call = pending.get(data.id);
    pending.delete(data.id);
    if ("error" in data) call?.reject(new Error(data.error));
    else call?.resolve(data.result);
  };

  // Errors while handling a call are answered, so this is the script itself. Turbopack in
  // Next 14 does not compile workers; the engine then runs in the page.
  worker.onerror = (event) => {
    const error = new Error(event.message || "The vision engine crashed");
    if (deliver || closed) return close(error);
    worker.terminate();
    import("./engine").then(
      ({ createEngine, run }) => {
        if (closed) return;
        const engine = createEngine();
        let queue = Promise.resolve();
        start(({ id, method, args, resolve, reject }) => {
          queue = queue.then(async () => {
            // Lets the page paint and react between two calls.
            await new Promise((next) => setTimeout(next));
            if (!pending.delete(id)) return;
            try {
              resolve(run(engine, method, args));
            } catch (e) {
              reject(e as Error);
            }
          });
        });
      },
      () => close(error)
    );
  };

  function call<M extends Method>(method: M, args: unknown[], transfer: Transferable[] = []): Promise<Result<M>> {
    if (closed) return Promise.reject(closed);
    return new Promise<Result<M>>((resolve, reject) => {
      const entry: Call = { id: nextId++, method, args, transfer, resolve: resolve as Call["resolve"], reject };
      pending.set(entry.id, entry);
      deliver?.(entry);
    });
  }

  /** Hands the pixels over. An ImageData itself would be cloned. */
  function withFrame<M extends Method>(method: M, { data, width, height }: Frame, ...rest: unknown[]): Promise<Result<M>> {
    return call(method, [{ data, width, height }, ...rest], [data.buffer]);
  }

  return {
    detectBoard: (frame, previous) => withFrame("detectBoard", frame, previous),
    refineBoard: (frame, homography) => withFrame("refineBoard", frame, homography),
    rectify: (frame, homography) => withFrame("rectify", frame, homography),
    readDarts: (frame, homography, empty) => withFrame("readDarts", frame, homography, empty),
    startTracking: (homography, empty) => call("startTracking", [homography, empty]),
    track: (frame, timeMs) => withFrame("track", frame, timeMs),
    stopTracking: () => call("stopTracking", []),
    dispose: () => close(new Error("The vision engine was closed")),
  };
}
