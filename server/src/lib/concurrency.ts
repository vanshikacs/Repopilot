/** Run async work over items with a fixed concurrency limit, preserving result order. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      results[i] = await fn(items[i] as T, i);
    }
  });
  await Promise.all(workers);
  return results;
}

/** Minimal counting semaphore used to bound concurrent heavy operations. */
export class Semaphore {
  private active = 0;
  private readonly waiters: Array<() => void> = [];
  constructor(private readonly max: number, private readonly maxQueue = 10) {}

  /** Returns a release function, or null when the queue is already full. */
  async acquire(): Promise<(() => void) | null> {
    if (this.active < this.max) {
      this.active += 1;
      return () => this.release();
    }
    if (this.waiters.length >= this.maxQueue) return null;
    await new Promise<void>((resolve) => this.waiters.push(resolve));
    this.active += 1;
    return () => this.release();
  }

  private release(): void {
    this.active -= 1;
    this.waiters.shift()?.();
  }
}
