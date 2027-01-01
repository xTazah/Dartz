import type { CameraEvent } from "@/app/utils/types";
import { randomId } from "./cameraId";

/** The id lets the server recognise an event that is sent twice. */
export type Report = Omit<CameraEvent, "seq"> & { id: string };

/**
 * Sends the events of a camera in order, one after the other. What can't be sent
 * because the connection is down waits, as long as its turn is still going on.
 */
export class Outbox {
  private waiting: Report[] = [];
  private sending = false;

  constructor(private readonly send: (event: Report) => Promise<void>) {}

  add(event: Omit<Report, "id">): void {
    this.waiting.push({ ...event, id: randomId() });
    void this.flush();
  }

  /** Forgets what belongs to a turn that is over. */
  keepOnly(turn: string | null): void {
    this.waiting = this.waiting.filter((e) => e.turn === turn);
  }

  /** Called again once the camera is back in the lobby. */
  async flush(): Promise<void> {
    if (this.sending) return;
    this.sending = true;
    try {
      while (this.waiting.length > 0) {
        const event = this.waiting[0];
        await this.send(event);
        this.waiting = this.waiting.filter((e) => e !== event);
      }
    } catch {
      // Stays in line for the next flush.
    } finally {
      this.sending = false;
    }
  }
}
