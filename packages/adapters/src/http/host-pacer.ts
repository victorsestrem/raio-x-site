import type { Timer } from "./timer.js";

/**
 * Spaces requests to the same host at least `intervalMs` apart, first come first served. Slots are
 * reserved synchronously, so concurrent callers queue up instead of racing. Different hosts do not
 * wait for each other.
 */
export class HostPacer {
  readonly #nextSlot = new Map<string, number>();

  constructor(
    private readonly timer: Timer,
    private readonly intervalMs: number,
  ) {}

  async wait(host: string): Promise<void> {
    const now = this.timer.nowMs();
    const slot = Math.max(now, this.#nextSlot.get(host) ?? Number.NEGATIVE_INFINITY);
    this.#nextSlot.set(host, slot + this.intervalMs);
    if (slot > now) {
      await this.timer.sleep(slot - now);
    }
  }
}
