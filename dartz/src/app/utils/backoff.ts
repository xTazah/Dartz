import axios from "axios";

/** Together about a minute, which is what a sleeping server needs to wake up. */
export const RETRY_DELAYS_MS = [1000, 2000, 4000, 8000, 15000, 15000, 15000];

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** False if the API refused the request, because asking again would not change that. */
export function isTemporaryFailure(error: unknown): boolean {
  const status = axios.isAxiosError(error) ? error.response?.status : undefined;
  return status === undefined || status >= 500 || status === 408 || status === 429;
}
