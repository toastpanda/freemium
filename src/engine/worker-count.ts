function hardwareThreads(): number {
  const n = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : 0;
  return n && n > 0 ? n : 8;
}

/** Workers a review starts with by default: more on machines with threads to spare. */
export function defaultWorkerCount(threads = hardwareThreads()): 4 | 6 {
  return threads >= 12 ? 6 : 4;
}

/**
 * Workers actually started for a requested count. Never more than the machine has threads, and
 * fewer for the full network, which needs far more memory per worker.
 * The count only affects speed: results are the same with any number of workers.
 */
export function effectiveWorkerCount(
  requested: number,
  variant: string,
  threads = hardwareThreads(),
): number {
  const cap = variant === 'full' ? (threads >= 12 ? 4 : 3) : Math.min(8, threads);
  return Math.min(cap, Math.max(1, requested));
}
