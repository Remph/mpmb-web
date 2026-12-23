// Sleeping on shared memory (link.ts, channel.ts): one side sleeps until the other changes a number there and wakes it.

/**
 * Sleeps while `header[at]` is still `value`. False when it still is after `timeout` milliseconds.
 *
 * Being woken doesn't mean that the number changed. The other side writes it and then wakes, two steps; between them
 * this side can see the new number without sleeping, go on, and fall asleep on the next one. The first wake-up reaches
 * it there. Taken for an answer, it handed MPMB the answer to the question before, and every later one was off by one.
 */
export function sleepWhile(header: Int32Array, at: number, value: number, timeout = Infinity): boolean {
  const end = performance.now() + timeout;
  while (Atomics.load(header, at) === value) {
    const left = end - performance.now();
    if (left <= 0) return false;
    Atomics.wait(header, at, value, left);
  }
  return true;
}
