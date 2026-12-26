import type { VisionClient } from "./types";

/** Everything of the client that is answered by the engine. */
export type Method = Exclude<keyof VisionClient, "dispose">;
export type Args<M extends Method> = Parameters<VisionClient[M]>;
export type Result<M extends Method> = Awaited<ReturnType<VisionClient[M]>>;

export interface Request {
  id: number;
  method: Method;
  args: unknown[];
}
/** The worker sends "ready" once it can take frames. */
export type Response = "ready" | { id: number; result: Result<Method> } | { id: number; error: string };
