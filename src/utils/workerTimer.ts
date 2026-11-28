/**
 * Creates a backpressure-safe ticker backed by an inline Blob Web Worker.
 * Unlike `requestAnimationFrame` or main-thread `setInterval`, Web Worker timers
 * are not suspended when a browser tab goes into the background, and self-scheduling
 * prevents tick pile-up when rendering takes longer than a frame interval.
 */
export function createWorkerTicker(fps: number, onTick: () => void): () => void {
  const safeFps = Math.max(1, Math.min(120, Math.round(fps)));
  const intervalMs = Math.max(8, Math.round(1000 / safeFps));

  let stopped = false;

  if (typeof Worker !== 'undefined' && typeof URL.createObjectURL === 'function') {
    try {
      const workerCode = `
        let timerId = null;
        self.onmessage = function(e) {
          if (!e.data) return;
          if (e.data.type === 'start' || e.data.type === 'next') {
            if (timerId !== null) clearTimeout(timerId);
            var delay = Math.max(4, Number(e.data.delayMs) || 16);
            timerId = setTimeout(function() {
              timerId = null;
              self.postMessage(0);
            }, delay);
          } else if (e.data.type === 'stop') {
            if (timerId !== null) clearTimeout(timerId);
            timerId = null;
          }
        };
      `;
      const blob = new Blob([workerCode], { type: 'application/javascript' });
      const workerUrl = URL.createObjectURL(blob);
      const worker = new Worker(workerUrl);

      worker.onmessage = () => {
        if (stopped) return;
        const t0 = performance.now();
        onTick();
        if (stopped) return;
        const elapsed = performance.now() - t0;
        const nextDelay = Math.max(4, Math.round(intervalMs - elapsed));
        try {
          worker.postMessage({ type: 'next', delayMs: nextDelay });
        } catch {
          // Ignore postMessage errors if worker already closed
        }
      };

      worker.postMessage({ type: 'start', delayMs: intervalMs });

      return () => {
        if (stopped) return;
        stopped = true;
        try {
          worker.postMessage({ type: 'stop' });
        } catch {
          // Ignore postMessage errors if worker already closed
        }
        worker.terminate();
        URL.revokeObjectURL(workerUrl);
      };
    } catch {
      // Fall back to window.setTimeout below
    }
  }

  let fallbackId = 0;
  const scheduleNext = (delayMs: number) => {
    if (stopped) return;
    fallbackId = window.setTimeout(() => {
      if (stopped) return;
      const t0 = performance.now();
      onTick();
      if (stopped) return;
      const elapsed = performance.now() - t0;
      const nextDelay = Math.max(4, Math.round(intervalMs - elapsed));
      scheduleNext(nextDelay);
    }, delayMs);
  };

  scheduleNext(intervalMs);

  return () => {
    if (stopped) return;
    stopped = true;
    window.clearTimeout(fallbackId);
  };
}
