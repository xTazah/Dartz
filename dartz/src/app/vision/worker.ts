import { createEngine, run } from "./engine";
import type { Method, Request, Response, Result } from "./messages";

const engine = createEngine();

/** The picture in a result, which is handed over instead of copied. */
function pictureOf(result: Result<Method>): Transferable[] {
  if (!result) return [];
  const view = "view" in result ? result.view : result;
  return view && "data" in view ? [view.data.buffer] : [];
}

const send = (response: Response, transfer: Transferable[] = []) => self.postMessage(response, { transfer });

self.onmessage = ({ data: { id, method, args } }: MessageEvent<Request>) => {
  try {
    const result = run(engine, method, args);
    send({ id, result }, pictureOf(result));
  } catch (error) {
    send({ id, error: error instanceof Error ? error.message : String(error) });
  }
};

send("ready");
